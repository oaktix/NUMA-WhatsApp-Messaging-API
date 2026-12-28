import { NumaApiError } from '@numa/shared';
import { callWorkerInternal } from './admin-auth';

export interface MessageReaction {
  emoji: string;
  from_me: boolean;
  name?: string | null;
  phone_number?: string | null;
  lid?: string | null;
  at?: string;
}

/** Turns the stored reactions (one entry per person) into a plain list. */
export function withReactionList<T extends { reactions?: unknown }>(
  message: T,
): Omit<T, 'reactions'> & { reactions: MessageReaction[] } {
  return {
    ...message,
    reactions: Object.values((message.reactions ?? {}) as Record<string, MessageReaction>),
  };
}

/** Asks the worker, which holds the WhatsApp connection, to react. An emoji of null removes it. */
export async function sendReaction(messageId: string, emoji: string | null): Promise<void> {
  let res: Response;
  try {
    res = await callWorkerInternal('/internal/reactions', 'POST', { message_id: messageId, emoji });
  } catch {
    throw new NumaApiError('internal_error', 503, 'The worker is not reachable. Try again shortly.');
  }
  if (res.ok) return;
  const body = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
  const status = res.status === 404 || res.status === 409 ? res.status : 502;
  throw new NumaApiError(
    body?.error === 'sender_disconnected'
      ? 'sender_disconnected'
      : status === 502
        ? 'internal_error'
        : 'invalid_payload',
    status,
    status === 502 ? 'WhatsApp did not accept the reaction.' : (body?.message ?? 'Reaction failed.'),
  );
}
