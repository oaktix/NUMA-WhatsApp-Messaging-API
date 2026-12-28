import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseMessageListFilters, readableMessagesFilter } from '../src/lib/message-access.js';

const APP = '11111111-1111-4111-8111-111111111111';
const LINE_1 = '22222222-2222-4222-8222-222222222222';
const LINE_2 = '33333333-3333-4333-8333-333333333333';

describe('message access', () => {
  it("allows the app's own messages and replies to its senders", () => {
    assert.equal(
      readableMessagesFilter({ applicationId: APP, permittedSenderIds: [LINE_1, LINE_2] }),
      `application_id.eq.${APP},and(direction.eq.inbound,sender_id.in.(${LINE_1},${LINE_2}))`,
    );
  });

  it('gives no replies to a key without senders, and ignores invalid IDs', () => {
    for (const permittedSenderIds of [[], ['x),direction.eq.inbound']]) {
      assert.equal(
        readableMessagesFilter({ applicationId: APP, permittedSenderIds }),
        `application_id.eq.${APP}`,
      );
    }
  });

  it('checks the list filters', () => {
    const parse = (query: string) => parseMessageListFilters(new URLSearchParams(query));
    assert.deepEqual(parse(''), { direction: undefined, senderId: undefined });
    assert.deepEqual(parse(`direction=inbound&sender_id=${LINE_1}`), {
      direction: 'inbound',
      senderId: LINE_1,
    });
    assert.ok('error' in parse('direction=sideways'));
    assert.ok('error' in parse('sender_id=1'));
  });
});
