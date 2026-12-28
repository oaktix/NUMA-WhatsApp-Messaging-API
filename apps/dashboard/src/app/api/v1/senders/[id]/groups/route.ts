import { NextResponse } from 'next/server';
import { NumaApiError } from '@numa/shared';
import { apiErrorResponse, authenticateApiKey } from '@/lib/api-auth';
import { listGroups } from '@/lib/worker-actions';

/** Lists the groups a number is in, so apps can find the ID to send to. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authenticateApiKey(request);
    const { id } = await context.params;
    if (!auth.permittedSenderIds.includes(id)) {
      throw new NumaApiError('unauthorized_sender', 403, 'API key is not authorized for this sender.');
    }
    const { groups } = await listGroups(id);
    return NextResponse.json({ success: true, groups });
  } catch (err) {
    return apiErrorResponse(err);
  }
}
