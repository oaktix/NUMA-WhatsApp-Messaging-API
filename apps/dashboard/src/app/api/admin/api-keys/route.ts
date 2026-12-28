import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createSupabaseAdminClient, generateApiKey, writeAuditLog } from '@numa/database';
import { apiKeyChangesSchema } from '@numa/validation';
import { extractErrorMessage, requireAdminUser } from '@/lib/admin-auth';
import { isLocalDemoMode } from '@/lib/demo-mode';
import { isValidIpRule } from '@/lib/ip-allowlist';

export async function GET(request: Request) {
  try {
    await requireAdminUser(request);

    if (isLocalDemoMode()) {
      const { getDemoStore } = await import('@/lib/local-demo-store');
      const store = getDemoStore();
      return NextResponse.json({
        applications: store.applications,
        apiKeys: store.apiKeys,
        senders: store.senders.map(({ id, name, phone_number }) => ({ id, name, phone_number })),
      });
    }

    const db = createSupabaseAdminClient();
    const [{ data: apps }, { data: keys }, { data: senders }] = await Promise.all([
      db.from('applications').select('id, name, description, status, created_at').order('created_at', { ascending: false }),
      db.from('api_keys').select('id, application_id, key_prefix, permissions, rate_limit_per_minute, allowed_ips, created_at, last_used_at, revoked_at').order('created_at', { ascending: false }),
      db.from('senders').select('id, name, phone_number').order('created_at', { ascending: false }),
    ]);
    return NextResponse.json({
      applications: apps ?? [],
      apiKeys: keys ?? [],
      senders: senders ?? [],
    });
  } catch (err) {
    const msg = extractErrorMessage(err);
    return NextResponse.json({ error: msg }, { status: msg === 'Unauthorized' ? 401 : 500 });
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdminUser(request);
    const body = (await request.json()) as {
      application_name?: string;
      sender_ids?: string[];
    };
    if (!body.application_name?.trim()) {
      return NextResponse.json({ error: 'application_name is required' }, { status: 400 });
    }

    if (isLocalDemoMode()) {
      const { addDemoApiKey } = await import('@/lib/local-demo-store');
      const created = addDemoApiKey(body.application_name.trim(), body.sender_ids ?? []);
      return NextResponse.json(created, { status: 201 });
    }

    const db = createSupabaseAdminClient();
    const { data: app, error: appErr } = await db
      .from('applications')
      .insert({ name: body.application_name.trim() })
      .select('id, name')
      .single();
    if (appErr) throw appErr;

    const { rawKey, keyHash, keyPrefix } = generateApiKey();
    const { data: keyRow, error: keyErr } = await db
      .from('api_keys')
      .insert({
        application_id: app.id,
        key_hash: keyHash,
        key_prefix: keyPrefix,
        permissions: { sender_ids: body.sender_ids ?? [] },
      })
      .select('id, application_id, key_prefix, permissions, created_at')
      .single();
    if (keyErr) throw keyErr;

    await writeAuditLog(db, {
      actorId: admin.id,
      action: 'api_key.created',
      resourceType: 'api_key',
      resourceId: keyRow.id,
      metadata: { application_id: app.id, key_prefix: keyPrefix },
    });

    return NextResponse.json({ apiKey: keyRow, rawKey }, { status: 201 });
  } catch (err) {
    const msg = extractErrorMessage(err);
    return NextResponse.json({ error: msg }, { status: msg === 'Unauthorized' ? 401 : 500 });
  }
}

/** Changes the senders an API key (and its app's webhooks) may use, or the key's limits. */
export async function PATCH(request: Request) {
  try {
    const admin = await requireAdminUser(request);
    const body = (await request.json()) as { id?: string };
    const parsed = apiKeyChangesSchema.safeParse(body);
    if (!body.id || !parsed.success || Object.keys(parsed.data).length === 0) {
      return NextResponse.json(
        { error: 'Check the values: limits must be 1 to 6000, and numbers must exist' },
        { status: 400 },
      );
    }
    const badRule = parsed.data.allowed_ips?.find((rule) => !isValidIpRule(rule));
    if (badRule) {
      return NextResponse.json({ error: `"${badRule}" is not an IP address or range` }, { status: 400 });
    }
    const { sender_ids, ...limits } = parsed.data;
    const changes = { ...limits, ...(sender_ids ? { permissions: { sender_ids } } : {}) };

    if (isLocalDemoMode()) {
      const { getDemoStore } = await import('@/lib/local-demo-store');
      const key = getDemoStore().apiKeys.find((k) => k.id === body.id && !k.revoked_at);
      if (!key) return NextResponse.json({ error: 'Active API key not found' }, { status: 404 });
      Object.assign(key, changes);
      return NextResponse.json({ apiKey: key });
    }

    const db = createSupabaseAdminClient();
    const { data: keyRow, error } = await db
      .from('api_keys')
      .update(changes)
      .eq('id', body.id)
      .is('revoked_at', null)
      .select('id, application_id, key_prefix, permissions, created_at')
      .maybeSingle();
    if (error) throw error;
    if (!keyRow) return NextResponse.json({ error: 'Active API key not found' }, { status: 404 });

    await writeAuditLog(db, {
      actorId: admin.id,
      action: sender_ids ? 'api_key.senders_updated' : 'api_key.limits_updated',
      resourceType: 'api_key',
      resourceId: keyRow.id,
      metadata: parsed.data,
    });

    return NextResponse.json({ apiKey: keyRow });
  } catch (err) {
    const msg = extractErrorMessage(err);
    return NextResponse.json({ error: msg }, { status: msg === 'Unauthorized' ? 401 : 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const admin = await requireAdminUser(request);
    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });

    if (isLocalDemoMode()) {
      const { getDemoStore } = await import('@/lib/local-demo-store');
      const store = getDemoStore();
      const key = store.apiKeys.find((k) => k.id === id);
      if (key) key.revoked_at = new Date().toISOString();
      store.auditLogs.unshift({ id: randomUUID(), action: 'api_key.revoked', resource_type: 'api_key', created_at: new Date().toISOString() });
      return NextResponse.json({ ok: true });
    }

    const db = createSupabaseAdminClient();
    const { error } = await db
      .from('api_keys')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw error;

    await writeAuditLog(db, {
      actorId: admin.id,
      action: 'api_key.revoked',
      resourceType: 'api_key',
      resourceId: id,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = extractErrorMessage(err);
    return NextResponse.json({ error: msg }, { status: msg === 'Unauthorized' ? 401 : 500 });
  }
}
