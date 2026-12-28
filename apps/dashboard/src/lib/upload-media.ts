import type { DirectUpload } from '@numa/database';

const MAX_MB = 50;

async function readJson<T>(res: Response): Promise<T & { error?: string }> {
  return ((await res.json().catch(() => null)) ?? {}) as T & { error?: string };
}

/** Uploads a file from the browser straight to storage and returns a link to send. */
export async function uploadMedia(file: File, token: string): Promise<string> {
  if (file.size > MAX_MB * 1024 * 1024) throw new Error(`Files can be up to ${MAX_MB} MB.`);
  const headers = { Authorization: `Bearer ${token}` };

  const startRes = await fetch('/api/admin/media', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      file_name: file.name,
      mime_type: file.type || 'application/octet-stream',
      file_size: file.size,
    }),
  });
  const start = await readJson<{ upload?: DirectUpload | { provider: 'demo' } }>(startRes);
  if (!startRes.ok || !start.upload) throw new Error(start.error ?? 'Could not start the upload.');
  const { upload } = start;
  if (upload.provider === 'demo') return URL.createObjectURL(file);

  let body: BodyInit = file;
  if (upload.fields) {
    const form = new FormData();
    for (const [name, value] of Object.entries(upload.fields)) form.append(name, value);
    form.append('file', file);
    body = form;
  }
  const res = await fetch(upload.url, { method: upload.method, headers: upload.headers, body });
  if (!res.ok) {
    throw new Error(
      `Upload failed (HTTP ${res.status}). The file may be too large for your storage plan.`,
    );
  }
  if (upload.provider === 'cloudinary') {
    const { secure_url } = await readJson<{ secure_url?: string }>(res);
    if (!secure_url) throw new Error('Upload failed: storage returned no link.');
    return secure_url;
  }

  const linkRes = await fetch(`/api/admin/media?path=${encodeURIComponent(upload.path ?? '')}`, {
    headers,
  });
  const link = await readJson<{ url?: string }>(linkRes);
  if (!linkRes.ok || !link.url) throw new Error(link.error ?? 'Could not get a link to the file.');
  return link.url;
}
