import { callWorker } from './worker-actions';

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
  await callWorker('/internal/reactions', { message_id: messageId, emoji });
}
