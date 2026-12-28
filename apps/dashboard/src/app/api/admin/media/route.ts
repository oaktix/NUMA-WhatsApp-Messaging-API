import { NextResponse } from 'next/server';
import { createDirectUpload, createSupabaseAdminClient, MEDIA_BUCKET } from '@numa/database';
import { mediaUploadSchema } from '@numa/validation';
import { extractErrorMessage, requireAdminUser } from '@/lib/admin-auth';
import { isLocalDemoMode } from '@/lib/demo-mode';

function errorResponse(err: unknown) {
  const msg = extractErrorMessage(err);
  return NextResponse.json({ error: msg }, { status: msg === 'Unauthorized' ? 401 : 500 });
}

/** Returns instructions for uploading a file straight to storage. */
export async function POST(request: Request) {
  try {
    await requireAdminUser(request);
    const parsed = mediaUploadSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues.map((issue) => issue.message).join('; ') },
        { status: 400 },
      );
    }
    if (isLocalDemoMode()) return NextResponse.json({ upload: { provider: 'demo' } });

    const upload = await createDirectUpload(createSupabaseAdminClient, 'admin', {
      name: parsed.data.file_name,
      mimeType: parsed.data.mime_type,
    });
    return NextResponse.json({ upload }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}

/** Returns a link to a stored file. */
export async function GET(request: Request) {
  try {
    await requireAdminUser(request);
    const path = new URL(request.url).searchParams.get('path');
    if (!path) return NextResponse.json({ error: 'path is required' }, { status: 400 });
    const { data, error } = await createSupabaseAdminClient()
      .storage.from(MEDIA_BUCKET)
      .createSignedUrl(path, 60 * 60 * 24 * 7);
    if (error) throw error;
    return NextResponse.json({ url: data.signedUrl });
  } catch (err) {
    return errorResponse(err);
  }
}
