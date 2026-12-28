export type EventCategory = 'message' | 'webhook' | 'connection' | 'admin';

export interface LogEvent {
  id: string;
  category: EventCategory;
  title: string;
  detail: string;
  problem: boolean;
  created_at: string;
  /** Everything recorded about the event, shown when it is opened. */
  data: Record<string, unknown>;
}

export const PAGE_SIZE = 50;

const TITLES: Record<string, string> = {
  'message.queued': 'Message queued',
  'message.sent': 'Message sent',
  'message.unknown': 'Message sent, but not confirmed',
  'message.delivered': 'Message delivered',
  'message.read': 'Message read',
  'message.failed': 'Message failed',
  'message.received': 'Message received',
  'message.edited': 'Message edited',
  'message.deleted': 'Message deleted',
  'connection.connected': 'Number connected',
  'connection.reconnecting': 'Connection lost, reconnecting',
  'connection.disconnected': 'Number disconnected',
  'connection.logged_out': 'Number logged out',
  'connection.error': 'Connection error',
  'sender.created': 'Number added',
  'sender.connect_requested': 'Connection requested',
  'sender.disconnected': 'Disconnected by an admin',
  'sender.deleted': 'Number deleted',
  'api_key.created': 'API key created',
  'api_key.senders_updated': 'API key numbers changed',
  'api_key.limits_updated': 'API key limits changed',
  'api_key.revoked': 'API key revoked',
  'webhook.registered': 'Webhook added',
  'webhook.updated': 'Webhook changed',
};

export const CONNECTION_PROBLEMS = [
  'connection.reconnecting',
  'connection.logged_out',
  'connection.error',
];

export interface MessageEventRow {
  id: string;
  event_type: string;
  event_payload: Record<string, unknown> | null;
  created_at: string;
  messages: { id: string; recipient: string; message_type: string; direction: string; sender_id: string } | null;
}

export interface DeliveryRow {
  id: string;
  event_type: string;
  status: string;
  attempt_count: number;
  response_code: number | null;
  response_body?: string | null;
  next_attempt_at?: string | null;
  created_at: string;
  webhook_endpoints: { url: string } | null;
}

export interface AuditRow {
  id: string;
  action: string;
  resource_type: string;
  resource_id?: string | null;
  metadata?: Record<string, unknown> | null;
  created_at: string;
}

const titleOf = (type: string) => TITLES[type] ?? type;
const join = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' · ');

export function fromMessageEvent(row: MessageEventRow, names: Map<string, string>): LogEvent {
  const message = row.messages;
  const payload = row.event_payload ?? {};
  const inbound = message?.direction === 'inbound';
  const person = (payload.phone_number as string | null) ?? message?.recipient;
  return {
    id: `message-${row.id}`,
    category: 'message',
    title: titleOf(row.event_type),
    detail: join(
      person && `${inbound ? 'From' : 'To'} ${person}`,
      message && names.get(message.sender_id),
      typeof payload.error === 'string' && payload.error,
    ),
    problem: row.event_type === 'message.failed',
    created_at: row.created_at,
    data: {
      event: row.event_type,
      message_id: message?.id ?? null,
      message_type: message?.message_type ?? null,
      ...payload,
    },
  };
}

export function fromDelivery(row: DeliveryRow): LogEvent {
  const failed = row.status === 'failed';
  const retrying = row.status === 'pending' && row.attempt_count > 0;
  return {
    id: `webhook-${row.id}`,
    category: 'webhook',
    title: failed
      ? 'Webhook failed'
      : retrying
        ? 'Webhook will be retried'
        : row.status === 'delivered'
          ? 'Webhook delivered'
          : 'Webhook waiting to be sent',
    detail: join(
      row.event_type,
      row.webhook_endpoints?.url,
      row.response_code !== null && `HTTP ${row.response_code}`,
      row.attempt_count > 1 && `${row.attempt_count} attempts`,
    ),
    problem: failed || retrying,
    created_at: row.created_at,
    data: {
      delivery_id: row.id,
      event: row.event_type,
      status: row.status,
      attempts: row.attempt_count,
      response_code: row.response_code,
      response_body: row.response_body ?? null,
      next_attempt_at: row.status === 'pending' ? (row.next_attempt_at ?? null) : null,
    },
  };
}

export function fromAudit(row: AuditRow, names: Map<string, string>): LogEvent {
  const metadata = row.metadata ?? {};
  const text = (key: string) => (typeof metadata[key] === 'string' ? (metadata[key] as string) : null);
  return {
    id: `audit-${row.id}`,
    category: row.action.startsWith('connection.') ? 'connection' : 'admin',
    title: titleOf(row.action),
    detail: join(
      names.get(row.resource_id ?? '') ?? text('name') ?? text('url') ?? text('key_prefix'),
      text('error'),
    ),
    problem: CONNECTION_PROBLEMS.includes(row.action),
    created_at: row.created_at,
    data: { event: row.action, resource_id: row.resource_id ?? null, ...metadata },
  };
}

/** Postgres leaves out trailing zeros in fractions of a second, so pad them before comparing. */
function sortKey(iso: string): string {
  const match = iso.match(/^(.{19})(?:\.(\d+))?/);
  return match ? `${match[1]}.${(match[2] ?? '').padEnd(6, '0')}` : iso;
}

/** Puts events from every source in one list, newest first, and returns one page of it. */
export function mergeEvents(sources: LogEvent[][]): { events: LogEvent[]; has_more: boolean } {
  const all = sources.flat().sort((a, b) => {
    const [x, y] = [sortKey(a.created_at), sortKey(b.created_at)];
    return x === y ? a.id.localeCompare(b.id) : x < y ? 1 : -1;
  });
  return { events: all.slice(0, PAGE_SIZE), has_more: all.length > PAGE_SIZE };
}
