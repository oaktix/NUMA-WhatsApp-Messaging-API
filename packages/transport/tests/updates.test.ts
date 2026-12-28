import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { deriveMasterKey } from '@numa/database';
import {
  BaileysProvider,
  type DatabaseAuthStore,
  type ReactionEvent,
  type ReceiptEvent,
} from '../src/index.js';

const CHAT = '12025550123@s.whatsapp.net';
const GROUP = '120363000000000000@g.us';
const MEMBER = '123456789012345@lid';

async function connect() {
  const ev = new EventEmitter();
  const sent: Array<{ jid: string; content: Record<string, any>; id: string; quoted?: any }> = [];
  let groupReads = 0;
  const store: DatabaseAuthStore = {
    getCredentials: async () => null,
    saveCredentials: async () => {},
    getSignalKeys: async () => ({}),
    setSignalKeys: async () => {},
    listPersistedSenderIds: async () => [],
    deleteSession: async () => {},
  };
  const provider = new BaileysProvider({
    authStore: store,
    masterKey: deriveMasterKey('numa-transport-test-key-123'),
    socketFactory: (() => ({
      ev,
      user: { id: '12025550101:1@s.whatsapp.net', lid: '900000000000001:1@lid' },
      signalRepository: { lidMapping: { getPNForLID: async () => null } },
      sendMessage: async (jid: string, content: Record<string, any>, o?: { messageId?: string; quoted?: unknown }) => {
        const id = o?.messageId ?? 'generated';
        sent.push({ jid, content, id, quoted: o?.quoted });
        return { key: { id } };
      },
      requestPairingCode: async (digits: string) => `code-${digits}`,
      groupFetchAllParticipating: async () => {
        groupReads++;
        return {
          b: { id: 'b@g.us', subject: 'Zed', size: 3, participants: [] },
          a: { id: 'a@g.us', subject: 'Ada', participants: [{}, {}] },
        };
      },
      end: () => {},
    })) as unknown as typeof import('baileys').default,
  });
  const receipts: ReceiptEvent[] = [];
  const reactions: ReactionEvent[] = [];
  let incoming = 0;
  provider.onReceipt((e) => void receipts.push(e));
  provider.onReaction((e) => void reactions.push(e));
  provider.onIncomingMessage(() => void incoming++);
  await provider.createSession('s1');
  ev.emit('connection.update', { connection: 'open' });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  return { ev, provider, sent, receipts, reactions, settle, incoming: () => incoming, groupReads: () => groupReads };
}

describe('receipts', () => {
  it('reports direct chat receipts for sent messages only', async () => {
    const t = await connect();
    const update = (id: string, status: number, fromMe = true) => ({
      key: { id, fromMe, remoteJid: CHAT },
      update: { status },
    });
    t.ev.emit('messages.update', [
      update('server', 2),
      update('delivered', 3),
      update('read', 4),
      update('played', 5),
      update('rejected', 0),
      update('theirs', 4, false),
    ]);
    await t.settle();
    assert.deepEqual(
      t.receipts.map((r) => [r.externalMessageId, r.status]),
      [
        ['delivered', 'delivered'],
        ['read', 'read'],
        ['played', 'read'],
        ['rejected', 'failed'],
      ],
    );
  });

  it('reports group receipts from members, not from our own devices', async () => {
    const t = await connect();
    const receipt = (id: string, value: object, remoteJid = GROUP) => ({
      key: { id, fromMe: true, remoteJid },
      receipt: value,
    });
    t.ev.emit('message-receipt.update', [
      receipt('a', { userJid: MEMBER, receiptTimestamp: 1 }),
      receipt('b', { userJid: MEMBER, readTimestamp: 1 }),
      receipt('own', { userJid: '900000000000001@lid', readTimestamp: 1 }),
      receipt('direct', { userJid: CHAT, readTimestamp: 1 }, CHAT),
    ]);
    await t.settle();
    assert.deepEqual(
      t.receipts.map((r) => [r.externalMessageId, r.status]),
      [
        ['a', 'delivered'],
        ['b', 'read'],
      ],
    );
  });
});

describe('sending', () => {
  it('does not report its own messages as new, but keeps their receipts', async () => {
    const t = await connect();
    const { externalMessageId } = await t.provider.sendTextMessage('s1', '+12025550123', 'hi');
    t.ev.emit('messages.upsert', {
      type: 'append',
      messages: [
        {
          key: { id: externalMessageId, fromMe: true, remoteJid: CHAT },
          message: { conversation: 'hi' },
          messageTimestamp: Math.floor(Date.now() / 1000),
          status: 3,
        },
      ],
    });
    await t.settle();
    assert.equal(t.incoming(), 0);
    assert.deepEqual(t.receipts.map((r) => r.status), ['delivered']);
  });

  it('sends voice notes only for Ogg Opus audio', async () => {
    const t = await connect();
    const opus = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(24), Buffer.from('OpusHead')]);
    const send = (urlOrBuffer: Buffer) =>
      t.provider.sendMediaMessage('s1', CHAT, {
        type: 'audio',
        urlOrBuffer,
        mimetype: 'audio/mpeg',
        voice: true,
      });
    await send(opus);
    await send(Buffer.from('ID3 mp3 data'));
    assert.equal(t.sent[0].content.ptt, true);
    assert.equal(t.sent[0].content.mimetype, 'audio/ogg; codecs=opus');
    assert.equal(t.sent[1].content.ptt, false);
    assert.equal(t.sent[1].content.mimetype, 'audio/mpeg');
  });

  it('sends and removes reactions', async () => {
    const t = await connect();
    const target = { chatId: GROUP, externalMessageId: 'x', fromMe: false, participant: MEMBER };
    await t.provider.sendReaction('s1', target, '👍');
    await t.provider.sendReaction('s1', target, null);
    assert.equal(t.sent[0].jid, GROUP);
    assert.deepEqual(t.sent[0].content.react, {
      text: '👍',
      key: { remoteJid: GROUP, id: 'x', fromMe: false, participant: MEMBER },
    });
    assert.equal(t.sent[1].content.react.text, '');
  });
});

describe('replies, edits and other message types', () => {
  it('quotes in the same chat', async () => {
    const t = await connect();
    const quoted = { externalMessageId: 'q', fromMe: false, participant: MEMBER, text: 'Hello?' };
    await t.provider.sendTextMessage('s1', GROUP, 'Hi', quoted);
    assert.deepEqual(t.sent[0].quoted, {
      key: { remoteJid: GROUP, id: 'q', fromMe: false, participant: MEMBER },
      message: { conversation: 'Hello?' },
    });
  });

  it('edits and deletes messages sent from this number', async () => {
    const t = await connect();
    const key = { remoteJid: CHAT, id: 'x', fromMe: true };
    await t.provider.editMessage('s1', '+12025550123', 'x', 'New');
    await t.provider.deleteMessage('s1', '+12025550123', 'x');
    assert.deepEqual(t.sent.map((m) => m.content), [{ text: 'New', edit: key }, { delete: key }]);
  });

  it('sends locations, and contacts with escaped names', async () => {
    const t = await connect();
    await t.provider.sendLocation('s1', CHAT, { latitude: 6.5, longitude: 3.4, name: 'Shop' });
    assert.deepEqual(t.sent[0].content.location, { degreesLatitude: 6.5, degreesLongitude: 3.4, name: 'Shop' });
    await t.provider.sendContact('s1', CHAT, { name: 'Ada; X\nTEL:1', phoneNumber: '+12025550188' });
    const [card] = t.sent[1].content.contacts.contacts;
    assert.ok(card.vcard.includes('\nFN:Ada\\; X TEL:1\n'));
    assert.ok(card.vcard.includes('waid=12025550188:+12025550188'));
  });

  it('lists groups by name without asking WhatsApp every time', async () => {
    const t = await connect();
    const groups = await t.provider.listGroups('s1');
    await t.provider.listGroups('s1');
    assert.deepEqual(groups, [
      { id: 'a@g.us', name: 'Ada', participants: 2 },
      { id: 'b@g.us', name: 'Zed', participants: 3 },
    ]);
    assert.equal(t.groupReads(), 1);
  });

  it('waits until WhatsApp is ready before asking for a pairing code', async () => {
    const t = await connect();
    await assert.rejects(() => t.provider.requestPairingCode('s1', '1'), /already linked/);
    t.ev.emit('connection.update', { connection: 'connecting' });
    const code = t.provider.requestPairingCode('s1', '+1 202 555 0123');
    t.ev.emit('connection.update', { qr: 'qr' });
    assert.equal(await code, 'code-12025550123');
  });
});

describe('incoming reactions', () => {
  it('identifies who reacted, and when a reaction is removed', async () => {
    const t = await connect();
    const target = { id: 'x', fromMe: true };
    t.ev.emit('messages.reaction', [
      {
        key: { ...target, remoteJid: CHAT },
        reaction: { text: '👍', key: { id: 'r1', fromMe: false, remoteJid: CHAT } },
      },
      {
        key: { ...target, remoteJid: GROUP },
        reaction: {
          text: '',
          key: { id: 'r2', fromMe: false, remoteJid: GROUP, participant: MEMBER },
        },
      },
      {
        key: { ...target, remoteJid: CHAT },
        reaction: { text: '❤️', key: { id: 'r3', fromMe: true, remoteJid: CHAT } },
      },
    ]);
    await t.settle();
    assert.deepEqual(
      t.reactions.map((r) => [r.reactor, r.emoji, r.fromMe, r.phoneNumber]),
      [
        ['contact', '👍', false, '+12025550123'],
        [MEMBER, null, false, undefined],
        ['me', '❤️', true, undefined],
      ],
    );
  });
});
