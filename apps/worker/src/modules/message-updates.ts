import type { SupabaseClient } from '@supabase/supabase-js';
import type { WebhookEventType } from '@numa/shared';
import type { ReactionEvent, ReceiptEvent, ReceiptStatus, WhatsAppProvider } from '@numa/transport';
import { dispatchWebhookEvent } from './webhook-fanout.js';

/** Statuses each receipt may replace, so a late receipt never moves a message backwards. */
const REPLACES: Record<ReceiptStatus, string[]> = {
  failed: ['accepted', 'sent', 'unknown'],
  delivered: ['accepted', 'sent', 'unknown', 'failed'],
  read: ['accepted', 'sent', 'unknown', 'failed', 'delivered'],
};

const EVENTS: Record<ReceiptStatus, WebhookEventType> = {
  failed: 'message.failed',
  delivered: 'message.delivered',
  read: 'message.read',
};

interface StoredMessage {
  id: string;
  application_id: string | null;
  sender_id: string;
  recipient: string;
  direction: 'inbound' | 'outbound';
  external_message_id: string | null;
  content: { participantJid?: string; lid?: string; phoneNumber?: string } | null;
}

const COLUMNS = 'id, application_id, sender_id, recipient, direction, external_message_id, content';

export interface ReactionResult {
  status: number;
  error?: string;
  message?: string;
}

/** Applies receipts and reactions to messages that are already stored. */
export class MessageUpdates {
  constructor(
    private readonly db: SupabaseClient,
    private readonly provider: WhatsAppProvider,
    private readonly retryDelaysMs = [1_000, 4_000],
  ) {}

  register(): void {
    this.provider.onReceipt((event) => this.applyReceipt(event));
    this.provider.onReaction((event) => this.applyReaction(event));
  }

  async applyReceipt(event: ReceiptEvent): Promise<void> {
    const message = await this.findMessage(event.senderId, event.externalMessageId);
    if (!message || message.direction !== 'outbound') return;

    const now = new Date().toISOString();
    const { data: changed, error } = await this.db
      .from('messages')
      .update({
        status: event.status,
        error_code: event.status === 'failed' ? 'rejected_by_whatsapp' : null,
        error_message: event.status === 'failed' ? (event.error ?? 'Rejected by WhatsApp.') : null,
        updated_at: now,
      })
      .eq('id', message.id)
      .in('status', REPLACES[event.status])
      .select('id');
    if (error) throw error;
    if (!changed?.length) return;

    await this.db.from('message_events').insert({
      message_id: message.id,
      event_type: EVENTS[event.status],
      event_payload: { external_message_id: event.externalMessageId, error: event.error ?? null },
    });
    await dispatchWebhookEvent(this.db, message.application_id, EVENTS[event.status], {
      message_id: message.id,
      sender_id: event.senderId,
      to: message.recipient,
      external_message_id: event.externalMessageId,
      ...(event.status === 'failed' ? { error: event.error ?? 'Rejected by WhatsApp.' } : {}),
    });
  }

  async applyReaction(event: ReactionEvent): Promise<void> {
    const message = await this.findMessage(event.senderId, event.externalMessageId);
    if (!message) return;

    const changed = await this.saveReaction(message.id, event.reactor, event.emoji, {
      from_me: event.fromMe,
      name: event.name ?? null,
      phone_number: event.phoneNumber ?? null,
      lid: event.lid ?? null,
    });
    // Our own reactions are stored for the dashboard, but only other people's trigger webhooks
    if (!changed || event.fromMe) return;

    await dispatchWebhookEvent(this.db, message.application_id, 'message.reaction', {
      message_id: message.id,
      sender_id: event.senderId,
      emoji: event.emoji,
      removed: event.emoji === null,
      from: event.phoneNumber ?? null,
      lid: event.lid ?? null,
      name: event.name ?? null,
      chat_id: message.recipient,
      is_group: message.recipient.endsWith('@g.us'),
    });
  }

  /** Sends our own reaction. An emoji of null removes it. */
  async react(messageId: string, emoji: string | null): Promise<ReactionResult> {
    const { data, error } = await this.db
      .from('messages')
      .select(COLUMNS)
      .eq('id', messageId)
      .maybeSingle();
    if (error) throw error;
    const message = data as StoredMessage | null;
    if (!message) return { status: 404, error: 'message_not_found', message: 'Message not found.' };
    if (!message.external_message_id) {
      return { status: 409, error: 'message_not_sent', message: 'This message has not been sent yet.' };
    }
    if (this.provider.getConnectionStatus(message.sender_id) !== 'connected') {
      return { status: 409, error: 'sender_disconnected', message: 'Sender is not connected.' };
    }

    const inbound = message.direction === 'inbound';
    const participant =
      inbound && message.recipient.endsWith('@g.us')
        ? (message.content?.participantJid ??
          message.content?.lid ??
          (message.content?.phoneNumber
            ? `${message.content.phoneNumber.replace(/\D/g, '')}@s.whatsapp.net`
            : undefined))
        : undefined;

    await this.provider.sendReaction(
      message.sender_id,
      {
        chatId: message.recipient,
        externalMessageId: message.external_message_id,
        fromMe: !inbound,
        participant,
      },
      emoji,
    );
    await this.saveReaction(message.id, 'me', emoji, { from_me: true });
    return { status: 200 };
  }

  private async saveReaction(
    messageId: string,
    reactor: string,
    emoji: string | null,
    details: Record<string, unknown>,
  ): Promise<boolean> {
    const { data, error } = await this.db.rpc('set_message_reaction', {
      p_message_id: messageId,
      p_reactor: reactor,
      // Left out when removing: the function then defaults to NULL
      ...(emoji ? { p_reaction: { emoji, ...details, at: new Date().toISOString() } } : {}),
    });
    if (error) throw error;
    return data === true;
  }

  /** A receipt can arrive just before the sent message's WhatsApp ID is saved, so look again. */
  private async findMessage(
    senderId: string,
    externalMessageId: string,
  ): Promise<StoredMessage | null> {
    for (let attempt = 0; ; attempt++) {
      const { data, error } = await this.db
        .from('messages')
        .select(COLUMNS)
        .eq('sender_id', senderId)
        .eq('external_message_id', externalMessageId)
        .order('created_at', { ascending: true })
        .limit(1);
      if (error) throw error;
      if (data?.[0]) return data[0] as StoredMessage;
      const delay = this.retryDelaysMs[attempt];
      if (delay === undefined) return null;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}
