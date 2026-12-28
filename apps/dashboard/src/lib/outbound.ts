import type { SupabaseClient } from '@supabase/supabase-js';
import { NumaApiError } from '@numa/shared';
import type { SendOutboundMessageInput } from '@numa/validation';

export interface ReplyTarget {
  id: string;
  sender_id: string;
  recipient: string;
  external_message_id: string | null;
  deleted_at?: string | null;
  content: { text?: string | null; phoneNumber?: string | null } | null;
}

function chatKey(chat: string): string {
  return chat.replace(/@s\.whatsapp\.net$/, '').replace(/^\+/, '');
}

/** Checks a reply against the message it quotes, and returns the chat to send it to. */
export function resolveRecipient(
  input: Pick<SendOutboundMessageInput, 'to' | 'sender_id'>,
  target: ReplyTarget | null,
): string {
  if (!target || target.sender_id !== input.sender_id) {
    throw new NumaApiError('invalid_payload', 404, 'The message to reply to was not found.');
  }
  if (!target.external_message_id || target.deleted_at) {
    throw new NumaApiError('invalid_payload', 409, 'This message cannot be replied to.');
  }
  if (!input.to) return target.recipient;
  const chats = [target.recipient, target.content?.phoneNumber].filter(Boolean) as string[];
  if (!chats.some((chat) => chatKey(chat) === chatKey(input.to as string))) {
    throw new NumaApiError('invalid_payload', 400, 'to must be the chat of the message you reply to.');
  }
  return input.to;
}

/** Finds the chat for a message. `readable` limits which messages an API key may reply to. */
export async function prepareOutbound(
  db: SupabaseClient,
  input: SendOutboundMessageInput,
  readable?: string,
): Promise<{ recipient: string; content: Record<string, unknown> }> {
  if (!input.reply_to_message_id) {
    return { recipient: input.to as string, content: buildContent(input) };
  }
  let query = db
    .from('messages')
    .select('id, sender_id, recipient, external_message_id, deleted_at, content')
    .eq('id', input.reply_to_message_id);
  if (readable) query = query.or(readable);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  const target = data as ReplyTarget | null;
  const recipient = resolveRecipient(input, target);
  return { recipient, content: buildContent(input, target) };
}

/** The content stored with a message, which the worker reads when sending it. */
export function buildContent(
  input: SendOutboundMessageInput,
  target?: ReplyTarget | null,
): Record<string, unknown> {
  const shared = {
    ...(target
      ? { reply_to: { message_id: target.id, text: (target.content?.text ?? '').slice(0, 200) } }
      : {}),
    metadata: input.metadata ?? {},
  };
  switch (input.type) {
    case 'text':
      return { text: input.text ?? '', ...shared };
    case 'location': {
      const label = input.location?.name ?? input.location?.address;
      return { text: label ? `[Location] ${label}` : '[Location]', location: input.location, ...shared };
    }
    case 'contact':
      return { text: `[Contact] ${input.contact?.name}`, contact: input.contact, ...shared };
    default:
      return {
        text: input.caption ?? `[${input.type}]`,
        caption: input.caption ?? null,
        media_url: input.media_url,
        mime_type: input.mime_type ?? null,
        file_name: input.file_name ?? null,
        ...(input.voice ? { voice: true } : {}),
        media: {
          type: input.type,
          url: input.media_url,
          mimeType: input.mime_type ?? null,
          fileName: input.file_name ?? null,
          caption: input.caption ?? null,
        },
        ...shared,
      };
  }
}
