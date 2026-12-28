import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sendOutboundMessageSchema } from '@numa/validation';
import { getClientIp, isIpAllowed, isValidIpRule } from '../src/lib/ip-allowlist.js';
import { buildContent, resolveRecipient } from '../src/lib/outbound.js';

const LINE = '550e8400-e29b-41d4-a716-446655440000';
const target = {
  id: 'm1',
  sender_id: LINE,
  recipient: '123456789012345@lid',
  external_message_id: 'wa-1',
  content: { text: 'Where is my order?', phoneNumber: '+12025550123' },
};

describe('replies', () => {
  it('goes to the chat of the quoted message', () => {
    assert.equal(resolveRecipient({ sender_id: LINE }, target), target.recipient);
    for (const to of ['+12025550123', '12025550123', '12025550123@s.whatsapp.net', target.recipient]) {
      assert.equal(resolveRecipient({ sender_id: LINE, to }, target), to);
    }
  });

  it('refuses another chat, another number, or a message that cannot be quoted', () => {
    assert.throws(() => resolveRecipient({ sender_id: LINE, to: '+12025550199' }, target), /must be the chat/);
    assert.throws(() => resolveRecipient({ sender_id: 'other' }, target), /not found/);
    assert.throws(() => resolveRecipient({ sender_id: LINE }, null), /not found/);
    assert.throws(
      () => resolveRecipient({ sender_id: LINE }, { ...target, external_message_id: null }),
      /cannot be replied to/,
    );
    assert.throws(
      () => resolveRecipient({ sender_id: LINE }, { ...target, deleted_at: '2026-01-01' }),
      /cannot be replied to/,
    );
  });

  it('stores what the worker needs', () => {
    const input = sendOutboundMessageSchema.parse({
      sender_id: LINE,
      type: 'location',
      location: { latitude: 6.5, longitude: 3.4, name: 'Shop' },
      reply_to_message_id: '550e8400-e29b-41d4-a716-446655440001',
    });
    assert.deepEqual(buildContent(input, target), {
      text: '[Location] Shop',
      location: { latitude: 6.5, longitude: 3.4, name: 'Shop' },
      reply_to: { message_id: 'm1', text: 'Where is my order?' },
      metadata: {},
    });
  });
});

describe('allowed IP addresses', () => {
  it('matches addresses and ranges', () => {
    const rules = ['203.0.113.7', '198.51.100.0/24', '2001:db8::/32'];
    for (const ip of ['203.0.113.7', '::ffff:203.0.113.7', '198.51.100.200', '2001:db8::1']) {
      assert.equal(isIpAllowed(ip, rules), true, ip);
    }
    for (const ip of ['203.0.113.8', '198.51.101.1', '2001:db9::1', 'junk', null]) {
      assert.equal(isIpAllowed(ip, rules), false, String(ip));
    }
    assert.equal(isIpAllowed(null, []), true);
  });

  it('validates rules', () => {
    for (const rule of ['1.2.3.4', '1.2.3.0/24', '::1', '2001:db8::/32']) assert.equal(isValidIpRule(rule), true, rule);
    for (const rule of ['', '1.2.3', '1.2.3.4/33', '1.2.3.4/', '1.2.3.4/8/8', 'example.com']) {
      assert.equal(isValidIpRule(rule), false, rule);
    }
  });

  it('only trusts addresses that callers cannot fake', () => {
    const headers = new Headers({ 'x-forwarded-for': '6.6.6.6, 203.0.113.7' });
    assert.equal(getClientIp(headers, {}), null);
    assert.equal(getClientIp(headers, { NUMA_TRUSTED_PROXIES: '1' }), '203.0.113.7');
    assert.equal(getClientIp(headers, { VERCEL: '1' }), null);
    const vercel = new Headers({ 'x-forwarded-for': '6.6.6.6', 'x-vercel-forwarded-for': '203.0.113.7' });
    assert.equal(getClientIp(vercel, { VERCEL: '1' }), '203.0.113.7');
  });
});
