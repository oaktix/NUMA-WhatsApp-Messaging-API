import { NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@numa/database';
import { requireAdminUser } from '@/lib/admin-auth';
import { adminErrorResponse } from '@/lib/admin-response';
import { isLocalDemoMode } from '@/lib/demo-mode';
import {
  CONNECTION_PROBLEMS,
  fromAudit,
  fromDelivery,
  fromMessageEvent,
  mergeEvents,
  PAGE_SIZE,
  type AuditRow,
  type DeliveryRow,
  type EventCategory,
  type LogEvent,
  type MessageEventRow,
} from '@/lib/event-log';

const CATEGORIES: EventCategory[] = ['message', 'webhook', 'connection', 'admin'];

async function demoEvents(): Promise<LogEvent[][]> {
  const { getDemoStore } = await import('@/lib/local-demo-store');
  const store = getDemoStore();
  const names = new Map(store.senders.map((s) => [s.id, s.name]));
  const urls = new Map(store.endpoints.map((e) => [e.id, e.url]));
  return [
    store.messages.map((m) =>
      fromMessageEvent(
        {
          id: m.id,
          event_type: m.direction === 'inbound' ? 'message.received' : 'message.sent',
          event_payload: {},
          created_at: m.created_at,
          messages: { ...m, message_type: m.message_type ?? 'text' },
        },
        names,
      ),
    ),
    store.deliveries.map((d) =>
      fromDelivery({ ...d, webhook_endpoints: { url: urls.get(d.endpoint_id) ?? '' } }),
    ),
    store.auditLogs
      .filter((row) => row.resource_type !== 'message')
      .map((row) => fromAudit(row, names)),
  ];
}

/** Lists events newest first. `before` is the time of the last event already shown. */
export async function GET(request: Request) {
  try {
    await requireAdminUser(request);
    const params = new URL(request.url).searchParams;
    const category = params.get('category') as EventCategory | null;
    const before = params.get('before');
    const problems = params.get('problems') === '1';
    if (category && !CATEGORIES.includes(category)) {
      return NextResponse.json({ error: 'Unknown category' }, { status: 400 });
    }
    if (before && !/^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/.test(before)) {
      return NextResponse.json({ error: 'before must be a timestamp' }, { status: 400 });
    }

    if (isLocalDemoMode()) {
      const all = (await demoEvents()).flat();
      return NextResponse.json(
        mergeEvents([
          all.filter(
            (e) =>
              (!category || e.category === category) &&
              (!problems || e.problem) &&
              (!before || e.created_at <= before),
          ),
        ]),
      );
    }

    const db = createSupabaseAdminClient();
    const wants = (...names: EventCategory[]) => !category || names.includes(category);
    const { data: senders, error: sendersError } = await db.from('senders').select('id, name');
    if (sendersError) throw sendersError;
    const names = new Map((senders ?? []).map((s) => [s.id as string, s.name as string]));

    // Events at exactly `before` are included, so none are skipped. The page removes repeats.
    async function loadMessages(): Promise<LogEvent[]> {
      if (!wants('message')) return [];
      let query = db
        .from('message_events')
        .select('id, event_type, event_payload, created_at, messages(id, recipient, message_type, direction, sender_id)')
        .order('created_at', { ascending: false })
        .limit(PAGE_SIZE + 1);
      if (before) query = query.lte('created_at', before);
      if (problems) query = query.eq('event_type', 'message.failed');
      const { data, error } = await query;
      if (error) throw error;
      return (data as unknown as MessageEventRow[]).map((row) => fromMessageEvent(row, names));
    }

    async function loadDeliveries(): Promise<LogEvent[]> {
      if (!wants('webhook')) return [];
      let query = db
        .from('webhook_deliveries')
        .select('id, event_type, status, attempt_count, response_code, response_body, next_attempt_at, created_at, webhook_endpoints(url)')
        .order('created_at', { ascending: false })
        .limit(PAGE_SIZE + 1);
      if (before) query = query.lte('created_at', before);
      if (problems) query = query.or('status.eq.failed,and(status.eq.pending,attempt_count.gt.0)');
      const { data, error } = await query;
      if (error) throw error;
      return (data as unknown as DeliveryRow[]).map(fromDelivery);
    }

    async function loadAudit(): Promise<LogEvent[]> {
      if (!wants('connection', 'admin') || (problems && category === 'admin')) return [];
      let query = db
        .from('audit_logs')
        .select('id, action, resource_type, resource_id, metadata, created_at')
        .order('created_at', { ascending: false })
        .limit(PAGE_SIZE + 1);
      if (before) query = query.lte('created_at', before);
      if (problems) query = query.in('action', CONNECTION_PROBLEMS);
      else if (category === 'connection') query = query.like('action', 'connection.%');
      else if (category === 'admin') query = query.not('action', 'like', 'connection.%');
      const { data, error } = await query;
      if (error) throw error;
      return (data as AuditRow[]).map((row) => fromAudit(row, names));
    }

    return NextResponse.json(
      mergeEvents(await Promise.all([loadMessages(), loadDeliveries(), loadAudit()])),
    );
  } catch (err) {
    return adminErrorResponse(err);
  }
}
