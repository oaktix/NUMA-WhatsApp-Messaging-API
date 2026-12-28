import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createCloudinaryUpload, isCloudinaryConfigured } from './cloudinary.js';

export const MEDIA_BUCKET = 'numa-media';
export const MAX_MEDIA_BYTES = 50 * 1024 * 1024;

let bucketReady = false;

/** Creates the private media bucket, or raises the size limit of one made by an older version. */
export async function ensureMediaBucket(db: SupabaseClient): Promise<void> {
  if (bucketReady) return;
  const settings = { public: false, fileSizeLimit: MAX_MEDIA_BYTES };
  const { data: bucket } = await db.storage.getBucket(MEDIA_BUCKET);
  if (!bucket) {
    const { error } = await db.storage.createBucket(MEDIA_BUCKET, settings);
    // A project limit below 50 MB rejects the setting. The project limit then applies instead.
    if (error) await db.storage.createBucket(MEDIA_BUCKET, { public: false });
  } else if (bucket.file_size_limit && bucket.file_size_limit < MAX_MEDIA_BYTES) {
    const { error } = await db.storage.updateBucket(MEDIA_BUCKET, settings);
    if (error) console.warn('[media] Could not raise the bucket size limit:', error.message);
  }
  bucketReady = true;
}

/** A file extension that is safe to put in a storage path. */
export function safeExtension(fileName: string): string {
  return fileName.match(/\.([a-z0-9]{1,10})$/i)?.[1].toLowerCase() ?? 'bin';
}

export interface DirectUpload {
  provider: 'supabase' | 'cloudinary';
  method: 'PUT' | 'POST';
  url: string;
  /** Cloudinary: send these as form fields, together with the file in a field named "file". */
  fields?: Record<string, string>;
  /** Supabase: send these headers, with the file as the request body. */
  headers?: Record<string, string>;
  /** Supabase: pass this to GET /media after uploading to get a media_url. */
  path?: string;
}

/** Lets a client send a file straight to storage, so it never passes through the web host. */
export async function createDirectUpload(
  getDb: () => SupabaseClient,
  owner: string,
  file: { name: string; mimeType: string },
): Promise<DirectUpload> {
  if (isCloudinaryConfigured()) {
    const { url, fields } = createCloudinaryUpload({
      mimeType: file.mimeType,
      folder: `numa-media/outbound/${owner}`,
    });
    return { provider: 'cloudinary', method: 'POST', url, fields };
  }

  const db = getDb();
  await ensureMediaBucket(db);
  const path = `outbound/${owner}/${randomUUID()}.${safeExtension(file.name)}`;
  const { data, error } = await db.storage.from(MEDIA_BUCKET).createSignedUploadUrl(path);
  if (error) throw error;
  return {
    provider: 'supabase',
    method: 'PUT',
    url: data.signedUrl,
    headers: { 'Content-Type': file.mimeType },
    path,
  };
}
