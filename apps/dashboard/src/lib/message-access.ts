const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * PostgREST filter for the messages an API key may read: those its own app sent, plus messages
 * received by the senders it can use. Messages sent by other apps are never included.
 */
export function readableMessagesFilter(app: {
  applicationId: string;
  permittedSenderIds: string[];
}): string {
  const own = `application_id.eq.${app.applicationId}`;
  // The IDs become part of the filter text, so anything that is not a UUID is dropped
  const senderIds = app.permittedSenderIds.filter((id) => UUID.test(id));
  if (senderIds.length === 0) return own;
  return `${own},and(direction.eq.inbound,sender_id.in.(${senderIds.join(',')}))`;
}

export type MessageListFilters =
  | { direction?: 'inbound' | 'outbound'; senderId?: string }
  | { error: string };

export function parseMessageListFilters(params: URLSearchParams): MessageListFilters {
  const direction = params.get('direction') || undefined;
  const senderId = params.get('sender_id') || undefined;
  if (direction && direction !== 'inbound' && direction !== 'outbound') {
    return { error: 'direction must be "inbound" or "outbound".' };
  }
  if (senderId && !UUID.test(senderId)) return { error: 'sender_id must be a valid UUID.' };
  return { direction: direction as 'inbound' | 'outbound' | undefined, senderId };
}
