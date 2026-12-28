import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  mediaUploadSchema,
  reactionEmojiSchema,
  sendOutboundMessageSchema,
} from '../src/index.js';

describe('@numa/validation', () => {
  it('accepts valid outbound message payload with sender_id', () => {
    const parsed = sendOutboundMessageSchema.safeParse({
      sender_id: '550e8400-e29b-41d4-a716-446655440000',
      to: '+12025550123',
      type: 'text',
      text: 'Your payment has been confirmed.',
    });
    assert.equal(parsed.success, true);
  });

  it('rejects payload missing sender_id', () => {
    const parsed = sendOutboundMessageSchema.safeParse({
      to: '+12025550123',
      type: 'text',
      text: 'Hello',
    });
    assert.equal(parsed.success, false);
  });

  it('accepts exactly one emoji as a reaction', () => {
    for (const emoji of ['👍', '❤️', '👍🏽', '👨‍👩‍👧', '🇳🇬', '1️⃣']) {
      assert.equal(reactionEmojiSchema.safeParse(emoji).success, true, emoji);
    }
    for (const value of ['', 'a', '1', 'ok', '👍👍', '👍 ', null]) {
      assert.equal(reactionEmojiSchema.safeParse(value).success, false, String(value));
    }
  });

  it('allows voice only for audio, and checks upload size', () => {
    const base = {
      sender_id: '550e8400-e29b-41d4-a716-446655440000',
      to: '+12025550123',
      media_url: 'https://example.com/a',
      voice: true,
    };
    assert.equal(sendOutboundMessageSchema.safeParse({ ...base, type: 'audio' }).success, true);
    assert.equal(sendOutboundMessageSchema.safeParse({ ...base, type: 'image' }).success, false);
    const upload = { file_name: 'a.ogg', mime_type: 'audio/ogg; codecs=opus' };
    assert.equal(mediaUploadSchema.safeParse({ ...upload, file_size: 1000 }).success, true);
    assert.equal(mediaUploadSchema.safeParse({ ...upload, file_size: 60_000_000 }).success, false);
  });
});
