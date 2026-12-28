import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ReactionTarget, WhatsAppProvider } from '@numa/transport';
import { MessageUpdates } from '../src/modules/message-updates.js';

type Row = Record<string, unknown>;
const GROUP = '120363000000000000@g.us';

function setup(message: Row = {}, connected = true) {
  const row: Row = {
    id: 'msg-1',
    application_id: 'app-1',
    sender_id: 'line-1',
    recipient: '+12025550123',
    direction: 'outbound',
    external_message_id: 'wa-1',
    status: 'sent',
    message_type: 'text',
    created_at: new Date().toISOString(),
    content: {},
    ...message,
  };
  const tables: Record<string, Row[]> = {
    messages: [row],
    webhook_endpoints: [{ id: 'ep-1', application_id: 'app-1', enabled: true }],
  };
  const webhooks: Array<{ event: string; data: Row }> = [];
  const reactions = new Map<string, string>();
  const changes: string[] = [];
  const sent: Array<{ target: ReactionTarget; emoji: string | null }> = [];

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
        update: (values: Row) => ((changes = values), query),
        eq: (col: string, val: unknown) => (filters.push((r) => r[col] === val), query),
        in: (col: string, vals: unknown[]) => (filters.push((r) => vals.includes(r[col])), query),
        contains: () => query,
        order: () => query,
        limit: () => query,
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        then: (resolve: (r: unknown) => void) => resolve({ data: run(), error: null }),
      };
      return query;
    },
    rpc: async (name: string, args: Row) => {
      if (name === 'set_message_reaction') {
        const key = args.p_reactor as string;
        const emoji = (args.p_reaction as { emoji: string } | undefined)?.emoji;
        const changed = reactions.get(key) !== emoji;
        if (emoji) reactions.set(key, emoji);
        else reactions.delete(key);
        return { data: changed, error: null };
      }
      webhooks.push({
        event: args.p_event_type as string,
        data: (args.p_payload as { data: Row }).data,
      });
      return { data: null, error: null };
    },
  } as unknown as SupabaseClient;

  const provider = {
    getConnectionStatus: () => (connected ? 'connected' : 'disconnected'),
    editMessage: async (...args: string[]) => void changes.push(['edit', ...args].join(' ')),
    deleteMessage: async (...args: string[]) => void changes.push(['delete', ...args].join(' ')),
    sendReaction: async (_s: string, target: ReactionTarget, emoji: string | null) => {
      sent.push({ target, emoji });
    },
  } as unknown as WhatsAppProvider;

  const updates = new MessageUpdates(db, provider, [5, 5]);
  const receipt = (status: 'delivered' | 'read' | 'failed') =>
    updates.applyReceipt({ senderId: 'line-1', externalMessageId: 'wa-1', status });
  return { row, webhooks, reactions, sent, changes, updates, receipt };
}

describe('delivery status', () => {
  it('moves forward once and sends one webhook per change', async () => {
    const t = setup();
    await t.receipt('delivered');
    await t.receipt('delivered');
    await t.receipt('read');
    assert.equal(t.row.status, 'read');
    assert.deepEqual(t.webhooks.map((w) => w.event), ['message.delivered', 'message.read']);
    assert.equal(t.webhooks[0].data.message_id, 'msg-1');
  });

  it('never moves backwards', async () => {
    const t = setup({ status: 'read' });
    await t.receipt('delivered');
    await t.receipt('failed');
    assert.equal(t.row.status, 'read');
    assert.equal(t.webhooks.length, 0);
  });

  it('waits for the WhatsApp ID to be saved', async () => {
    const t = setup({ external_message_id: null });
    const pending = t.receipt('delivered');
    t.row.external_message_id = 'wa-1';
    await pending;
    assert.equal(t.row.status, 'delivered');
  });

  it('ignores unknown and received messages', async () => {
    const unknown = setup({ external_message_id: 'other' });
    await unknown.receipt('read');
    assert.equal(unknown.row.status, 'sent');
    const inbound = setup({ direction: 'inbound', status: 'delivered' });
    await inbound.receipt('read');
    assert.equal(inbound.row.status, 'delivered');
  });
});

describe('reactions', () => {
  const from = { senderId: 'line-1', externalMessageId: 'wa-1', reactor: 'contact', fromMe: false };

  it('reports adding and removing, but not repeats or our own', async () => {
    const t = setup();
    await t.updates.applyReaction({ ...from, emoji: '👍', phoneNumber: '+12025550123' });
    await t.updates.applyReaction({ ...from, emoji: '👍' });
    await t.updates.applyReaction({ ...from, emoji: null });
    await t.updates.applyReaction({ ...from, reactor: 'me', fromMe: true, emoji: '❤️' });
    assert.deepEqual(
      t.webhooks.map((w) => [w.event, w.data.emoji, w.data.removed]),
      [
        ['message.reaction', '👍', false],
        ['message.reaction', null, true],
      ],
    );
    assert.deepEqual([...t.reactions], [['me', '❤️']]);
  });

  it('targets the author when reacting in a group', async () => {
    const t = setup({
      direction: 'inbound',
      recipient: GROUP,
      content: { participantJid: '123456789012345@lid' },
    });
    assert.equal((await t.updates.react('msg-1', '🎉')).status, 200);
    assert.deepEqual(t.sent[0], {
      target: {
        chatId: GROUP,
        externalMessageId: 'wa-1',
        fromMe: false,
        participant: '123456789012345@lid',
      },
      emoji: '🎉',
    });
    assert.equal(t.reactions.get('me'), '🎉');
  });

  it('explains why a reaction cannot be sent', async () => {
    assert.equal((await setup().updates.react('missing', '👍')).status, 404);
    assert.equal(
      (await setup({ external_message_id: null }).updates.react('msg-1', '👍')).error,
      'message_not_sent',
    );
    const offline = setup({}, false);
    assert.equal((await offline.updates.react('msg-1', '👍')).error, 'sender_disconnected');
    assert.equal(offline.sent.length, 0);
  });
});

describe('editing and deleting', () => {
  const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

  it('changes the message on WhatsApp and in the database', async () => {
    const t = setup({ content: { text: 'Old', metadata: { order: 1 } } });
    assert.equal((await t.updates.edit('msg-1', 'New')).status, 200);
    assert.deepEqual(t.row.content, { text: 'New', metadata: { order: 1 } });
    assert.ok(t.row.edited_at);
    assert.equal((await t.updates.remove('msg-1')).status, 200);
    assert.deepEqual(t.row.content, { deleted: true });
    assert.deepEqual(t.changes, ['edit line-1 +12025550123 wa-1 New', 'delete line-1 +12025550123 wa-1']);
    assert.equal((await t.updates.react('msg-1', '👍')).status, 409);
  });

  it('refuses received, old and media messages', async () => {
    const refused = [
      setup({ direction: 'inbound' }).updates.edit('msg-1', 'x'),
      setup({ direction: 'inbound' }).updates.remove('msg-1'),
      setup({ message_type: 'image' }).updates.edit('msg-1', 'x'),
      setup({ created_at: minutesAgo(16) }).updates.edit('msg-1', 'x'),
      setup({ created_at: minutesAgo(61 * 60) }).updates.remove('msg-1'),
    ];
    for (const result of await Promise.all(refused)) assert.equal(result.status, 409);
    assert.equal((await setup({ created_at: minutesAgo(16) }).updates.remove('msg-1')).status, 200);
  });
});
