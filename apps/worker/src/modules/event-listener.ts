import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ensureMediaBucket,
  isCloudinaryConfigured,
  MEDIA_BUCKET,
  uploadToCloudinary,
  writeAuditLog,
} from '@numa/database';
import type { WhatsAppProvider } from '@numa/transport';
import { dispatchWebhookEvent } from './webhook-fanout.js';

function extFromMime(mimeType: string): string {
  const base = mimeType.split(';')[0].trim().toLowerCase();
  const map: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'video/mp4': 'mp4',
    'audio/ogg': 'ogg',
    'audio/mpeg': 'mp3',
    'audio/mp4': 'm4a',
    'application/pdf': 'pdf',
  };
  return map[base] ?? 'bin';
}

/** Connection changes worth keeping in the event log. The steps of pairing are left out. */
const LOGGED_STATUSES = ['connected', 'reconnecting', 'disconnected', 'logged_out', 'error'];

export class EventListener {
  /** Last logged status per number, so repeated reconnect attempts are logged once. */
  private readonly lastLoggedStatus = new Map<string, string>();

  constructor(
    private readonly db: SupabaseClient,
    private readonly provider: WhatsAppProvider,
  ) {}

  register(): void {
    this.provider.onConnectionUpdate(async (ev) => {
      const now = new Date().toISOString();
      const updateFields: Record<string, unknown> = {
        connection_status: ev.status,
        updated_at: now,
      };
      if (ev.phoneNumber) updateFields.phone_number = ev.phoneNumber;
      if (ev.status === 'connected') updateFields.last_connected_at = now;
      if (ev.status === 'disconnected' || ev.status === 'logged_out') {
        updateFields.last_disconnected_at = now;
      }

      await this.db.from('senders').update(updateFields).eq('id', ev.senderId);

      await this.db.from('wa_session_metadata').upsert(
        {
          sender_id: ev.senderId,
          session_state: { status: ev.status, qr: ev.qr ?? null },
          last_error: ev.error ?? null,
          updated_at: now,
        },
        { onConflict: 'sender_id' },
      );

      if (LOGGED_STATUSES.includes(ev.status) && this.lastLoggedStatus.get(ev.senderId) !== ev.status) {
        this.lastLoggedStatus.set(ev.senderId, ev.status);
        await writeAuditLog(this.db, {
          action: `connection.${ev.status}`,
          resourceType: 'sender',
          resourceId: ev.senderId,
          metadata: ev.error ? { error: ev.error } : {},
        });
      }

      if (ev.status === 'connected') {
        await dispatchWebhookEvent(this.db, null, 'sender.connected', {
          sender_id: ev.senderId,
          phone_number: ev.phoneNumber ?? null,
        });
      } else if (ev.status === 'disconnected' || ev.status === 'logged_out') {
        await dispatchWebhookEvent(this.db, null, 'sender.disconnected', {
          sender_id: ev.senderId,
          reason: ev.error ?? ev.status,
        });
      }
    });

    this.provider.onIncomingMessage(async (msg) => {
      const isFromMe = Boolean(msg.fromMe);

      // If this is an echo of a message already sent via Numa API/dashboard, skip inserting a duplicate
      if (isFromMe && msg.externalMessageId) {
        const { data: existing } = await this.db
          .from('messages')
          .select('id')
          .eq('sender_id', msg.senderId)
          .eq('external_message_id', msg.externalMessageId)
          .maybeSingle();
        if (existing) return;
      }

      let mediaMeta: Record<string, unknown> | null = null;

      if (msg.media?.buffer) {
        try {
          if (isCloudinaryConfigured()) {
            const uploaded = await uploadToCloudinary(msg.media.buffer, {
              mimeType: msg.media.mimeType,
              fileName: msg.media.fileName,
              folder: `numa-media/inbound/${msg.senderId}`,
              mediaType: msg.media.type,
            });
            mediaMeta = {
              provider: 'cloudinary',
              type: msg.media.type,
              path: uploaded.publicId,
              url: uploaded.url,
              mimeType: msg.media.type === 'audio' ? 'audio/mpeg' : msg.media.mimeType,
              fileName: msg.media.fileName ?? null,
              caption: msg.media.caption ?? null,
              fileSize: msg.media.fileSize ?? uploaded.bytes,
            };
          } else {
            await ensureMediaBucket(this.db);
            const ext = extFromMime(msg.media.mimeType);
            const storagePath = `inbound/${msg.senderId}/${randomUUID()}.${ext}`;
            const { error: uploadErr } = await this.db.storage
              .from(MEDIA_BUCKET)
              .upload(storagePath, msg.media.buffer, {
                contentType: msg.media.mimeType.split(';')[0],
                upsert: false,
              });

            if (!uploadErr) {
              const { data: signed } = await this.db.storage
                .from(MEDIA_BUCKET)
                .createSignedUrl(storagePath, 60 * 60 * 24 * 7);
              mediaMeta = {
                provider: 'supabase',
                type: msg.media.type,
                path: storagePath,
                url: signed?.signedUrl ?? null,
                mimeType: msg.media.mimeType,
                fileName: msg.media.fileName ?? null,
                caption: msg.media.caption ?? null,
                fileSize: msg.media.fileSize ?? null,
              };
            } else {
              console.error('[EventListener] Media upload failed:', uploadErr.message);
            }
          }
        } catch (err) {
          console.error('[EventListener] Media storage error:', err);
        }
      }

      // Same shape as locations and contacts sent through the API
      const contacts = msg.contacts?.map((c) => ({
        name: c.name,
        phone_number: c.phoneNumber ?? null,
      }));
      const shared = {
        ...(msg.location ? { location: msg.location } : {}),
        ...(contacts?.length ? { contact: contacts[0] } : {}),
        ...(contacts && contacts.length > 1 ? { contacts } : {}),
      };

      const direction = isFromMe ? 'outbound' : 'inbound';
      const status = isFromMe ? 'sent' : 'delivered';

      const { data: inserted, error } = await this.db
        .from('messages')
        .insert({
          sender_id: msg.senderId,
          recipient: msg.from,
          direction,
          message_type: msg.messageType,
          content: {
            text: msg.text ?? null,
            chatName: msg.chatName ?? null,
            phoneNumber: msg.phoneNumber ?? null,
            lid: msg.lid ?? null,
            participantName: msg.participantName ?? null,
            ...(msg.participantJid ? { participantJid: msg.participantJid } : {}),
            ...(mediaMeta ? { media: mediaMeta } : {}),
            ...shared,
          },
          status,
          external_message_id: msg.externalMessageId || null,
          created_at: msg.receivedAt,
        })
        .select('id')
        .maybeSingle();

      if (error) {
        if (error.code !== '23505') {
          console.error('[EventListener] Message insert failed:', error);
        }
        return;
      }
      if (!inserted) return;

      const eventType = isFromMe ? 'message.sent' : 'message.received';
      const phoneNumber = msg.phoneNumber ?? null;

      // `from` is a phone number or null, never a privacy ID. On message.sent it has always held
      // the recipient, so a group message sent from the phone keeps the group ID there.
      const identity = {
        from: isFromMe && msg.isGroup ? msg.from : phoneNumber,
        ...(isFromMe ? { to: phoneNumber ?? msg.from } : {}),
        phone_number: phoneNumber,
        lid: msg.lid ?? null,
        chat_id: msg.from,
        is_group: msg.isGroup,
      };

      await this.db.from('message_events').insert({
        message_id: inserted.id,
        event_type: eventType,
        event_payload: {
          ...identity,
          from_me: isFromMe,
          chat_name: msg.chatName ?? null,
          external_message_id: msg.externalMessageId,
          ...(mediaMeta ? { media: mediaMeta } : {}),
        },
      });

      await dispatchWebhookEvent(this.db, null, eventType, {
        message_id: inserted.id,
        sender_id: msg.senderId,
        ...identity,
        from_me: isFromMe,
        chat_name: msg.chatName ?? null,
        participant_name: msg.participantName ?? null,
        message_type: msg.messageType,
        text: msg.text ?? null,
        ...(mediaMeta ? { media: mediaMeta } : {}),
        ...shared,
      });
    });
  }
}
