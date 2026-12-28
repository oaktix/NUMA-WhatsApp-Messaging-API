import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fromAudit, fromDelivery, fromMessageEvent, mergeEvents, PAGE_SIZE } from '../src/lib/event-log.js';

const names = new Map([['line-1', 'Support']]);
const at = '2026-12-28T10:00:00+00:00';

describe('event log', () => {
  it('describes messages, webhooks and connections', () => {
    const failed = fromMessageEvent(
      {
        id: '1',
        event_type: 'message.failed',
        event_payload: { error: 'Not connected' },
        created_at: at,
        messages: { id: 'm', recipient: '+12025550123', message_type: 'text', direction: 'outbound', sender_id: 'line-1' },
      },
      names,
    );
    assert.equal(failed.detail, 'To +12025550123 · Support · Not connected');
    assert.equal(failed.problem, true);

    const delivery = { id: '2', event_type: 'message.received', attempt_count: 2, response_code: 500, created_at: at, webhook_endpoints: { url: 'https://example.com' } };
    assert.equal(fromDelivery({ ...delivery, status: 'pending' }).title, 'Webhook will be retried');
    assert.equal(fromDelivery({ ...delivery, status: 'failed' }).problem, true);
    assert.equal(fromDelivery({ ...delivery, status: 'delivered', response_code: 200 }).problem, false);

    const lost = fromAudit({ id: '3', action: 'connection.reconnecting', resource_type: 'sender', resource_id: 'line-1', metadata: { error: 'Timed out' }, created_at: at }, names);
    assert.deepEqual([lost.category, lost.detail, lost.problem], ['connection', 'Support · Timed out', true]);
  });

  it('puts every source in one order, even within the same second', () => {
    const event = (id: string, created_at: string) => fromAudit({ id, action: 'x', resource_type: 'x', created_at }, names);
    const { events, has_more } = mergeEvents([
      [event('b', '2026-12-28T10:00:00.12+00:00'), event('d', at)],
      [event('a', '2026-12-28T10:00:00.123456+00:00'), event('c', '2026-12-28T10:00:00.1+00:00')],
    ]);
    assert.deepEqual(events.map((e) => e.id), ['audit-a', 'audit-b', 'audit-c', 'audit-d']);
    assert.equal(has_more, false);
    const many = Array.from({ length: PAGE_SIZE + 1 }, (_, i) => event(String(i), at));
    assert.equal(mergeEvents([many]).events.length, PAGE_SIZE);
    assert.equal(mergeEvents([many]).has_more, true);
  });
});
