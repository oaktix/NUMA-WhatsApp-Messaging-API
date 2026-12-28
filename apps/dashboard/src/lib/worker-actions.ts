import { NumaApiError } from '@numa/shared';
import { callWorkerInternal } from './admin-auth';

/** Runs an action on the worker, which holds the WhatsApp connections. */
export async function callWorker<T = Record<string, unknown>>(
  path: string,
  body?: Record<string, unknown>,
): Promise<T> {
  let res: Response;
  try {
    res = await callWorkerInternal(path, body ? 'POST' : 'GET', body);
  } catch {
    throw new NumaApiError('internal_error', 503, 'The worker is not reachable. Try again shortly.');
  }
  const json = (await res.json().catch(() => null)) as (T & { error?: string; message?: string }) | null;
  if (res.ok && json) return json;
  // 404 and 409 explain what to fix. Anything else is a failure inside the worker or WhatsApp.
  if (res.status !== 404 && res.status !== 409) {
    throw new NumaApiError('internal_error', 502, 'WhatsApp did not accept this request.');
  }
  throw new NumaApiError(
    json?.error === 'sender_disconnected' ? 'sender_disconnected' : 'invalid_payload',
    res.status,
    json?.message ?? 'This request could not be completed.',
  );
}

export const editMessage = (messageId: string, text: string) =>
  callWorker('/internal/messages/edit', { message_id: messageId, text });

export const deleteMessage = (messageId: string) =>
  callWorker('/internal/messages/delete', { message_id: messageId });

export interface GroupSummary {
  id: string;
  name: string;
  participants: number;
}

export const listGroups = (senderId: string) =>
  callWorker<{ groups: GroupSummary[] }>(`/internal/senders/${senderId}/groups`);
