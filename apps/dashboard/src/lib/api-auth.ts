import { NextResponse } from 'next/server';
import { createSupabaseAdminClient, hashApiKey } from '@numa/database';
import { NumaApiError } from '@numa/shared';
import { getClientIp, isIpAllowed } from './ip-allowlist';

export interface AuthenticatedApp {
  apiKeyId: string;
  applicationId: string;
  permittedSenderIds: string[];
  /** Sends per minute, or null for no limit. */
  rateLimit: number | null;
}

export async function authenticateApiKey(request: Request): Promise<AuthenticatedApp> {
  const authHeader = request.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new NumaApiError('invalid_api_key', 401, 'Missing or malformed Bearer API key.');
  }

  const rawKey = authHeader.slice('Bearer '.length).trim();
  if (!rawKey) {
    throw new NumaApiError('invalid_api_key', 401, 'Empty Bearer API key.');
  }

  const keyHash = hashApiKey(rawKey);
  const db = createSupabaseAdminClient();

  const { data: apiKey, error } = await db
    .from('api_keys')
    .select('id, application_id, permissions, revoked_at, rate_limit_per_minute, allowed_ips')
    .eq('key_hash', keyHash)
    .maybeSingle();

  if (error || !apiKey || apiKey.revoked_at) {
    throw new NumaApiError('invalid_api_key', 401, 'Invalid or revoked API key.');
  }

  const clientIp = getClientIp(request.headers);
  if (!isIpAllowed(clientIp, apiKey.allowed_ips ?? [])) {
    throw new NumaApiError(
      'ip_not_allowed',
      403,
      clientIp
        ? `This API key cannot be used from ${clientIp}.`
        : 'This API key is limited to certain IP addresses, but the server cannot tell yours. Set NUMA_TRUSTED_PROXIES.',
    );
  }

  await db
    .from('api_keys')
    .update({ last_used_at: new Date().toISOString() })
    .eq('id', apiKey.id);

  const permissions = (apiKey.permissions as { sender_ids?: string[] } | null) ?? {};
  return {
    apiKeyId: apiKey.id,
    applicationId: apiKey.application_id,
    permittedSenderIds: Array.isArray(permissions.sender_ids) ? permissions.sender_ids : [],
    rateLimit: apiKey.rate_limit_per_minute ?? null,
  };
}

/** Counts one action that reaches WhatsApp against the key's limit. */
export async function consumeQuota(auth: AuthenticatedApp): Promise<void> {
  if (auth.rateLimit === null) return;
  const { data, error } = await createSupabaseAdminClient().rpc('consume_api_key_quota', {
    p_key_id: auth.apiKeyId,
  });
  if (error) throw error;
  const wait = Number(data);
  if (wait > 0) {
    throw new NumaApiError(
      'rate_limited',
      429,
      `This API key can send ${auth.rateLimit} times a minute. Try again in ${wait} seconds.`,
      wait,
    );
  }
}

export function apiErrorResponse(err: unknown): NextResponse {
  if (err instanceof NumaApiError) {
    return NextResponse.json(
      { success: false, error: err.code, message: err.message },
      {
        status: err.statusCode,
        headers: err.retryAfterSeconds ? { 'Retry-After': String(err.retryAfterSeconds) } : undefined,
      },
    );
  }
  const message = err instanceof Error ? err.message : 'Internal server error';
  return NextResponse.json(
    { success: false, error: 'internal_error', message },
    { status: 500 },
  );
}

export async function wakeWorkerBestEffort(): Promise<void> {
  const workerUrl = process.env.NUMA_WORKER_URL;
  const secret = process.env.NUMA_INTERNAL_SECRET;
  if (!workerUrl || !secret) return;

  try {
    await fetch(`${workerUrl.replace(/\/$/, '')}/internal/wake`, {
      method: 'POST',
      headers: { 'x-numa-internal-secret': secret },
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    // Best-effort wake; durable PGMQ ensures delivery even if worker is cold-starting
  }
}
