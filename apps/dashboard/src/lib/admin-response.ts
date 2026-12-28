import { NextResponse } from 'next/server';
import { NumaApiError } from '@numa/shared';
import { extractErrorMessage } from './admin-auth';

export function adminErrorResponse(err: unknown): NextResponse {
  const error = extractErrorMessage(err);
  const status = err instanceof NumaApiError ? err.statusCode : error === 'Unauthorized' ? 401 : 500;
  return NextResponse.json({ error }, { status });
}
