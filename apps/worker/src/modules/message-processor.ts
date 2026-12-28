import type { SupabaseClient } from '@supabase/supabase-js';
import { deleteQueueMessage, MAX_MEDIA_BYTES, readQueue, safeRequest } from '@numa/database';
import type { LocationPayload, QuotedMessage, WhatsAppProvider } from '@numa/transport';
import { authorOf, type StoredMessage } from './message-updates.js';
import { dispatchWebhookEvent } from './webhook-fanout.js';

interface OutboundQueueJob {
  message_id: string;
  sender_id: string;
  application_id: string | null;
}

/** Downloads media here, so the WhatsApp library never opens a URL or file path it is given. */
async function downloadMedia(url: string): Promise<{ buffer: Buffer; contentType?: string }> {
  const res = await safeRequest(url, {
    maxBytes: MAX_MEDIA_BYTES,
    timeoutMs: 60_000,
    maxRedirects: 3,
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Could not download media_url (HTTP ${res.status}).`);
  }
  return { buffer: res.body, contentType: res.headers['content-type']?.split(';')[0].trim() };
}

export class MessageProcessor {
  constructor(
    private readonly db: SupabaseClient,
    private readonly provider: WhatsAppProvider,
  ) {}

  async processNextBatch(batchSize = 5): Promise<number> {
    const jobs = await readQueue<OutboundQueueJob>(this.db, 'outbound_messages', 30, batchSize);
    for (const job of jobs) {
      await this.handleJob(job.msg_id, job.message);
    }
    return jobs.length;
  }

  private async loadQuoted(messageId?: string): Promise<QuotedMessage | undefined> {
    if (!messageId) return undefined;
    const { data, error } = await this.db
      .from('messages')
      .select('recipient, direction, external_message_id, content')
      .eq('id', messageId)
      .maybeSingle();
    if (error) throw error;
    const original = data as (StoredMessage & { content: { text?: string } | null }) | null;
    // Sent without a quote if the original was removed while this message was waiting
    if (!original?.external_message_id) return undefined;
    return {
      externalMessageId: original.external_message_id,
      fromMe: original.direction === 'outbound',
      participant: authorOf(original),
      text: original.content?.text ?? '',
    };
  }

  private async handleJob(queueMsgId: number, payload: OutboundQueueJob): Promise<void> {
    const { message_id, sender_id, application_id } = payload;

    const { data: msg } = await this.db
      .from('messages')
      .select('id, recipient, message_type, content, status')
      .eq('id', message_id)
      .maybeSingle();

    if (!msg || msg.status !== 'queued') {
      await deleteQueueMessage(this.db, 'outbound_messages', queueMsgId);
      return;
    }

    await this.db
      .from('messages')
      .update({ status: 'processing', updated_at: new Date().toISOString() })
      .eq('id', message_id);

    try {
      const content = (msg.content ?? {}) as {
        text?: string;
        caption?: string;
        media_url?: string;
        mime_type?: string;
        file_name?: string;
        voice?: boolean;
        location?: LocationPayload;
        contact?: { name: string; phone_number: string };
        reply_to?: { message_id: string };
        media?: { url?: string; mimeType?: string; fileName?: string; caption?: string };
      };

      const msgType = msg.message_type as
        | 'text'
        | 'image'
        | 'video'
        | 'audio'
        | 'document'
        | 'location'
        | 'contact';
      const quoted = await this.loadQuoted(content.reply_to?.message_id);
      let result;

      if (msgType === 'text') {
        result = await this.provider.sendTextMessage(
          sender_id,
          msg.recipient,
          content.text ?? '',
          quoted,
        );
      } else if (msgType === 'location') {
        if (!content.location) throw new Error('Missing location details.');
        result = await this.provider.sendLocation(sender_id, msg.recipient, content.location, quoted);
      } else if (msgType === 'contact') {
        if (!content.contact) throw new Error('Missing contact details.');
        const contact = { name: content.contact.name, phoneNumber: content.contact.phone_number };
        result = await this.provider.sendContact(sender_id, msg.recipient, contact, quoted);
      } else {
        const mediaUrl = content.media_url ?? content.media?.url;
        if (!mediaUrl) {
          throw new Error(`Missing media_url for outbound ${msgType} message.`);
        }
        const media = await downloadMedia(mediaUrl);
        const payload = {
          type: msgType,
          urlOrBuffer: media.buffer,
          voice: content.voice,
          mimetype:
            content.mime_type ??
            content.media?.mimeType ??
            (msgType === 'document' || msgType === 'audio' ? media.contentType : undefined),
          caption: content.caption ?? content.media?.caption ?? content.text,
          fileName: content.file_name ?? content.media?.fileName,
        };
        result = await this.provider.sendMediaMessage(sender_id, msg.recipient, payload, quoted);
      }

      const nextStatus = result.accepted ? 'sent' : 'unknown';
      console.log(
        `[MessageProcessor] Outbound ${message_id} (${msgType}) -> ${msg.recipient}: status=${nextStatus} extId=${result.externalMessageId}`,
      );
      await this.db
        .from('messages')
        .update({
          status: nextStatus,
          external_message_id: result.externalMessageId || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', message_id);

      await this.db.from('message_events').insert({
        message_id,
        event_type: nextStatus === 'sent' ? 'message.sent' : 'message.unknown',
        event_payload: { external_message_id: result.externalMessageId },
      });

      if (nextStatus === 'sent') {
        await dispatchWebhookEvent(this.db, application_id, 'message.sent', {
          message_id,
          sender_id,
          to: msg.recipient,
          message_type: msgType,
          external_message_id: result.externalMessageId,
        });
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      console.error(`[MessageProcessor] Outbound ${message_id} failed:`, errMsg);
      await this.db
        .from('messages')
        .update({
          status: 'failed',
          error_code: 'send_failed',
          error_message: errMsg,
          updated_at: new Date().toISOString(),
        })
        .eq('id', message_id);

      await this.db.from('message_events').insert({
        message_id,
        event_type: 'message.failed',
        event_payload: { error: errMsg },
      });

      await dispatchWebhookEvent(this.db, application_id, 'message.failed', {
        message_id,
        sender_id,
        error: errMsg,
      });
    } finally {
      await deleteQueueMessage(this.db, 'outbound_messages', queueMsgId);
    }
  }
}
