import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { deriveMasterKey, encryptString } from '@numa/database';
import type { WhatsAppProvider } from '@numa/transport';
import { MessageProcessor } from '../src/modules/message-processor.js';
import { WebhookDispatcher } from '../src/modules/webhook-dispatcher.js';

type Row = Record<string, unknown>;

/** Small stand-in for Supabase with one queued job. */
function createDb(tables: Record<string, Row[]>, job: Row) {
  const calls: Array<{ name: string; args: Row }> = [];
  const db = {
    from: (table: string) => {
      const filters: Array<(r: Row) => boolean> = [];
      let changes: Row | null = null;
      const run = () => {
        const rows = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
        if (changes) rows.forEach((r) => Object.assign(r, changes));
        return rows;
      };
      const query = {
        select: () => query,
        insert: () => query,
        contains: () => query,
        is: () => query,
        update: (values: Row) => ((changes = values), query),
        eq: (col: string, val: unknown) => (filters.push((r) => r[col] === val), query),
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        then: (resolve: (r: unknown) => void) => resolve({ data: run(), error: null }),
      };
      return query;
    },
    rpc: async (name: string, args: Row) => {
      calls.push({ name, args });
      return { data: name === 'numa_queue_read' ? [{ msg_id: 7, message: job }] : null, error: null };
    },
  } as unknown as SupabaseClient;
  return { db, calls };
}

describe('webhook retries', () => {
  const key = deriveMasterKey('numa-worker-test-key-123');

  async function failOnce(previousAttempts: number) {
    const delivery: Row = { id: 'd1', event_type: 'message.received', payload: {}, attempt_count: previousAttempts, status: 'pending' };
    const { db, calls } = createDb(
      {
        webhook_deliveries: [delivery],
        // A private address is refused before any network use, so this always fails
        webhook_endpoints: [{ id: 'e1', url: 'http://127.0.0.1/hook', enabled: true, encrypted_secret: encryptString('s', key).ciphertext }],
      },
      { delivery_id: 'd1', endpoint_id: 'e1' },
    );
    await new WebhookDispatcher(db, key).processNextBatch(1);
    return { delivery, calls };
  }

  it('waits longer after each failure', async () => {
    const delays: unknown[] = [];
    for (const attempts of [0, 1, 2, 3]) {
      const { delivery, calls } = await failOnce(attempts);
      assert.equal(delivery.status, 'pending');
      delays.push(calls.find((c) => c.name === 'numa_queue_delay')?.args.p_seconds);
      assert.equal(calls.some((c) => c.name === 'numa_queue_delete'), false);
    }
    assert.deepEqual(delays, [30, 120, 600, 3600]);
  });

  it('gives up after the fifth attempt', async () => {
    const { delivery, calls } = await failOnce(4);
    assert.equal(delivery.status, 'failed');
    assert.equal(calls.some((c) => c.name === 'numa_queue_delete'), true);
  });
});

describe('sending', () => {
  async function send(message: Row, others: Row[] = []) {
    const sent: unknown[][] = [];
    const record = (name: string) => async (...args: unknown[]) => {
      sent.push([name, ...args]);
      return { accepted: true, externalMessageId: 'wa-9', timestamp: '' };
    };
    const provider = {
      sendTextMessage: record('text'),
      sendLocation: record('location'),
      sendContact: record('contact'),
    } as unknown as WhatsAppProvider;
    const row: Row = { id: 'm9', recipient: '+12025550123', status: 'queued', ...message };
    const { db } = createDb({ messages: [row, ...others] }, { message_id: 'm9', sender_id: 'line-1', application_id: 'app-1' });
    await new MessageProcessor(db, provider).processNextBatch(1);
    assert.equal(row.status, 'sent');
    return sent[0];
  }

  it('quotes the message being replied to', async () => {
    const original = {
      id: 'm1',
      direction: 'inbound',
      recipient: '120363000000000000@g.us',
      external_message_id: 'wa-1',
      content: { text: 'Hello?', participantJid: '123456789012345@lid' },
    };
    const reply = { message_type: 'text', content: { text: 'Hi', reply_to: { message_id: 'm1' } } };
    assert.deepEqual(await send(reply, [original]), [
      'text',
      'line-1',
      '+12025550123',
      'Hi',
      { externalMessageId: 'wa-1', fromMe: false, participant: '123456789012345@lid', text: 'Hello?' },
    ]);
  });

  it('sends locations and contacts', async () => {
    const location = { latitude: 6.5, longitude: 3.4 };
    assert.deepEqual((await send({ message_type: 'location', content: { location } })).slice(0, 4), [
      'location',
      'line-1',
      '+12025550123',
      location,
    ]);
    const contact = { name: 'Ada', phone_number: '+12025550188' };
    assert.deepEqual((await send({ message_type: 'contact', content: { contact } }))[3], {
      name: 'Ada',
      phoneNumber: '+12025550188',
    });
  });
});
