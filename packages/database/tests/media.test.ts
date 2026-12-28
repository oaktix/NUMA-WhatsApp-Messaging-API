import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createDirectUpload, safeExtension } from '../src/media.js';

const CLOUDINARY = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'];

describe('direct uploads', () => {
  afterEach(() => CLOUDINARY.forEach((name) => delete process.env[name]));

  it('keeps unsafe text out of storage paths', () => {
    assert.equal(safeExtension('Report.PDF'), 'pdf');
    assert.equal(safeExtension('x.a/../../b'), 'bin');
    assert.equal(safeExtension('noextension'), 'bin');
  });

  it("creates a Supabase upload in the owner's folder and raises an old size limit", async () => {
    let limit = 0;
    const db = {
      storage: {
        getBucket: async () => ({ data: { file_size_limit: 26214400 } }),
        updateBucket: async (_: string, o: { fileSizeLimit: number }) => {
          limit = o.fileSizeLimit;
          return { error: null };
        },
        from: () => ({
          createSignedUploadUrl: async (path: string) => ({
            data: { signedUrl: `https://storage.example/${path}` },
            error: null,
          }),
        }),
      },
    } as unknown as SupabaseClient;
    const upload = await createDirectUpload(() => db, 'app-1', { name: 'a.png', mimeType: 'image/png' });
    assert.match(upload.path ?? '', /^outbound\/app-1\/[0-9a-f-]{36}\.png$/);
    assert.equal(upload.method, 'PUT');
    assert.deepEqual(upload.headers, { 'Content-Type': 'image/png' });
    assert.equal(limit, 50 * 1024 * 1024);
  });

  it('signs a Cloudinary upload without revealing the secret', async () => {
    process.env.CLOUDINARY_CLOUD_NAME = 'demo';
    process.env.CLOUDINARY_API_KEY = 'key';
    process.env.CLOUDINARY_API_SECRET = 'top-secret';
    const upload = await createDirectUpload(
      () => assert.fail('Supabase must not be used'),
      'app-1',
      { name: 'a.pdf', mimeType: 'application/pdf' },
    );
    assert.equal(upload.url, 'https://api.cloudinary.com/v1_1/demo/raw/upload');
    const { folder, timestamp, signature } = upload.fields!;
    assert.equal(folder, 'numa-media/outbound/app-1');
    assert.equal(
      signature,
      createHash('sha1').update(`folder=${folder}&timestamp=${timestamp}top-secret`).digest('hex'),
    );
    assert.equal(JSON.stringify(upload).includes('top-secret'), false);
  });
});
