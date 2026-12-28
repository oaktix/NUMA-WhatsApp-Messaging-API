import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { canAccessMediaPath } from '../src/lib/media-access.js';

describe('media access', () => {
  const app = { applicationId: 'app-1', permittedSenderIds: ['sender-1'] };

  it("allows the app's own uploads and its senders' media", () => {
    assert.equal(canAccessMediaPath('outbound/app-1/file.png', app), true);
    assert.equal(canAccessMediaPath('inbound/sender-1/file.png', app), true);
  });

  it('blocks everything else', () => {
    for (const path of [
      'outbound/app-2/file.png',
      'outbound/admin/file.png',
      'inbound/sender-2/file.png',
      'outbound/app-1/../app-2/file.png',
      'outbound/app-1/..',
      'outbound/app-1/',
      '/outbound/app-1/file.png',
      'file.png',
    ]) {
      assert.equal(canAccessMediaPath(path, app), false, path);
    }
  });
});
