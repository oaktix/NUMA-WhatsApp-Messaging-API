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

export interface StoredMessage {
  id: string;
  application_id: string | null;
  sender_id: string;
  recipient: string;
  direction: 'inbound' | 'outbound';
  external_message_id: string | null;
  message_type?: string;
  created_at?: string;
  deleted_at?: string | null;
  content: { participantJid?: string; lid?: string; phoneNumber?: string } | null;
}

const COLUMNS =
  'id, application_id, sender_id, recipient, direction, external_message_id, message_type, content, created_at, deleted_at';

/** WhatsApp only accepts edits for 15 minutes, and deletes for a little over two days. */
const EDIT_WINDOW_MS = 15 * 60 * 1000;
const DELETE_WINDOW_MS = 60 * 60 * 60 * 1000;

/** WhatsApp ID of the person who wrote a received message, or undefined for our own. */
export function authorOf(
  message: Pick<StoredMessage, 'direction' | 'recipient' | 'content'>,
): string | undefined {
  if (message.direction !== 'inbound') return undefined;
  if (!message.recipient.endsWith('@g.us')) return message.recipient;
  const { participantJid, lid, phoneNumber } = message.content ?? {};
  return (
    participantJid ??
    lid ??
    (phoneNumber ? `${phoneNumber.replace(/\D/g, '')}@s.whatsapp.net` : undefined)
  );
}

export interface ActionResult {
  status: number;
  error?: string;
  message?: string;
}

function conflict(message: string, error = 'not_allowed'): ActionResult {
  return { status: 409, error, message };
}

function isOlderThan(message: StoredMessage, ageMs: number): boolean {
  return Date.now() - new Date(message.created_at ?? 0).getTime() > ageMs;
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
  async react(messageId: string, emoji: string | null): Promise<ActionResult> {
    const { message, problem } = await this.loadForAction(messageId);
    if (!message) return problem;
    const inbound = message.direction === 'inbound';
    const participant = message.recipient.endsWith('@g.us') ? authorOf(message) : undefined;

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

  /** Changes the text of a message sent from this number. */
  async edit(messageId: string, text: string): Promise<ActionResult> {
    const { message, problem } = await this.loadForAction(messageId);
    if (!message) return problem;
    if (message.direction !== 'outbound' || message.message_type !== 'text') {
      return conflict('Only text messages you sent can be edited.');
    }
    if (isOlderThan(message, EDIT_WINDOW_MS)) {
      return conflict('WhatsApp only allows edits for 15 minutes after sending.');
    }
    await this.provider.editMessage(
      message.sender_id,
      message.recipient,
      message.external_message_id,
      text,
    );
    const now = new Date().toISOString();
    await this.saveChange(message.id, 'message.edited', {
      content: { ...message.content, text },
      edited_at: now,
      updated_at: now,
    });
    return { status: 200 };
  }

  /** Deletes a message sent from this number for everyone, and its stored content. */
  async remove(messageId: string): Promise<ActionResult> {
    const { message, problem } = await this.loadForAction(messageId);
    if (!message) return problem;
    if (message.direction !== 'outbound') return conflict('Only messages you sent can be deleted.');
    if (isOlderThan(message, DELETE_WINDOW_MS)) {
      return conflict('WhatsApp only allows deleting for about two days after sending.');
    }
    await this.provider.deleteMessage(
      message.sender_id,
      message.recipient,
      message.external_message_id,
    );
    const now = new Date().toISOString();
    await this.saveChange(message.id, 'message.deleted', {
      content: { deleted: true },
      reactions: {},
      deleted_at: now,
      updated_at: now,
    });
    return { status: 200 };
  }

  private async saveChange(id: string, event: string, changes: Record<string, unknown>) {
    const { error } = await this.db.from('messages').update(changes).eq('id', id);
    if (error) throw error;
    await this.db
      .from('message_events')
      .insert({ message_id: id, event_type: event, event_payload: {} });
  }

  /** Loads a message that is on WhatsApp and can still be acted on, or explains why not. */
  private async loadForAction(
    messageId: string,
  ): Promise<
    | { message: StoredMessage & { external_message_id: string }; problem?: undefined }
    | { message?: undefined; problem: ActionResult }
  > {
    const { data, error } = await this.db
      .from('messages')
      .select(COLUMNS)
      .eq('id', messageId)
      .maybeSingle();
    if (error) throw error;
    const message = data as StoredMessage | null;
    if (!message) {
      return { problem: { status: 404, error: 'message_not_found', message: 'Message not found.' } };
    }
    if (message.deleted_at) return { problem: conflict('This message was deleted.') };
    if (!message.external_message_id) {
      return { problem: conflict('This message has not been sent yet.', 'message_not_sent') };
    }
    if (this.provider.getConnectionStatus(message.sender_id) !== 'connected') {
      return { problem: conflict('Sender is not connected.', 'sender_disconnected') };
    }
    return { message: { ...message, external_message_id: message.external_message_id } };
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
