import { NextResponse } from 'next/server';
import { createDirectUpload, createSupabaseAdminClient } from '@numa/database';
import { NumaApiError } from '@numa/shared';
import { mediaUploadSchema } from '@numa/validation';
import { apiErrorResponse, authenticateApiKey } from '@/lib/api-auth';

/** Returns instructions for uploading a file of up to 50 MB straight to storage. */
export async function POST(request: Request) {
  try {
    const auth = await authenticateApiKey(request);
    const parsed = mediaUploadSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      throw new NumaApiError(
        'invalid_payload',
        400,
        parsed.error.issues.map((issue) => issue.message).join('; '),
      );
    }
    const upload = await createDirectUpload(createSupabaseAdminClient, auth.applicationId, {
      name: parsed.data.file_name,
      mimeType: parsed.data.mime_type,
    });
    return NextResponse.json({ success: true, upload }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err);
  }
}
