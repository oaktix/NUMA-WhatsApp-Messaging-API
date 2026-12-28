'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyRound, MessageSquare, RefreshCw, ScrollText, Smartphone, Webhook } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { EmptyState, ErrorState, SkeletonTable } from '@/components/States';
import type { EventCategory, LogEvent } from '@/lib/event-log';
import { getAdminAccessToken } from '@/lib/supabase-browser';

const FILTERS: Array<{ id: EventCategory | ''; label: string }> = [
  { id: '', label: 'All' },
  { id: 'message', label: 'Messages' },
  { id: 'webhook', label: 'Webhooks' },
  { id: 'connection', label: 'Connections' },
  { id: 'admin', label: 'Admin changes' },
];

const ICONS = {
  message: MessageSquare,
  webhook: Webhook,
  connection: Smartphone,
  admin: KeyRound,
};

export default function EventsPage() {
  const [events, setEvents] = useState<LogEvent[]>([]);
  const [category, setCategory] = useState<EventCategory | ''>('');
  const [problems, setProblems] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Ignores answers that arrive after the filters have changed
  const requestId = useRef(0);

  const load = useCallback(
    async (before?: string) => {
      const current = ++requestId.current;
      setLoading(true);
      setError(null);
      try {
        const token = await getAdminAccessToken();
        if (!token) throw new Error('Please sign in at /login to view the event log.');
        const params = new URLSearchParams();
        if (category) params.set('category', category);
        if (problems) params.set('problems', '1');
        if (before) params.set('before', before);
        const res = await fetch(`/api/admin/events?${params}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = (await res.json().catch(() => null)) as
          | { events?: LogEvent[]; has_more?: boolean; error?: string }
          | null;
        if (current !== requestId.current) return;
        if (!res.ok || !json?.events) throw new Error(json?.error ?? 'Unable to load events.');
        const page = json.events;
        setEvents((prev) => {
          if (!before) return page;
          const shown = new Set(prev.map((e) => e.id));
          return [...prev, ...page.filter((e) => !shown.has(e.id))];
        });
        setHasMore(Boolean(json.has_more));
      } catch (err) {
        if (current === requestId.current) {
          setError(err instanceof Error ? err.message : 'Unable to load events.');
        }
      } finally {
        if (current === requestId.current) setLoading(false);
      }
    },
    [category, problems],
  );

  useEffect(() => {
    setEvents([]);
    void load();
  }, [load]);

  return (
    <DashboardShell>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          marginBottom: 20,
        }}
      >
        <div>
          <h1 style={{ margin: '0 0 4px', fontSize: 24, fontWeight: 600, color: 'var(--ink)' }}>
            Event Log
          </h1>
          <p style={{ margin: 0, fontSize: 14, color: 'var(--mute)' }}>
            Messages, webhooks, connections and admin changes, newest first.
          </p>
        </div>
        <button type="button" className="rc-btn-tertiary" disabled={loading} onClick={() => void load()}>
          <RefreshCw size={14} />
          Refresh
        </button>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 16 }}>
        {FILTERS.map((filter) => (
          <button
            key={filter.id}
            type="button"
            aria-pressed={category === filter.id}
            onClick={() => setCategory(filter.id)}
            style={{
              padding: '6px 12px',
              borderRadius: 9999,
              border: '1px solid',
              borderColor: category === filter.id ? 'var(--hairline-strong)' : 'transparent',
              background: category === filter.id ? 'var(--surface-card)' : 'transparent',
              color: category === filter.id ? 'var(--on-dark)' : 'var(--mute)',
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            {filter.label}
          </button>
        ))}
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--body)' }}>
          <input type="checkbox" checked={problems} onChange={(e) => setProblems(e.target.checked)} />
          Problems only
        </label>
      </div>

      {error && (
        <div style={{ marginBottom: 16 }}>
          <ErrorState message={error} onRetry={() => void load()} />
        </div>
      )}

      {loading && events.length === 0 ? (
        <SkeletonTable rows={8} cols={3} />
      ) : events.length === 0 ? (
        !error && (
          <EmptyState
            icon={ScrollText}
            tone="blue"
            title={problems ? 'No problems found' : 'No events yet'}
            description={
              problems
                ? 'Failed messages, failed webhooks and lost connections will appear here.'
                : 'Events appear here as you connect numbers and send or receive messages.'
            }
          />
        )
      ) : (
        <div className="rc-card" style={{ padding: 0, overflow: 'hidden' }}>
          {events.map((event) => {
            const Icon = ICONS[event.category];
            return (
              <details key={event.id} style={{ borderBottom: '1px solid var(--hairline)' }}>
                <summary
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 12,
                    padding: '12px 16px',
                    cursor: 'pointer',
                    listStyle: 'none',
                  }}
                >
                  <Icon
                    size={16}
                    color={event.problem ? 'var(--accent-red)' : 'var(--mute)'}
                    style={{ flexShrink: 0, marginTop: 3 }}
                  />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span
                      style={{
                        display: 'block',
                        fontSize: 14,
                        color: event.problem ? 'var(--accent-red)' : 'var(--ink)',
                      }}
                    >
                      {event.title}
                    </span>
                    {event.detail && (
                      <span style={{ fontSize: 13, color: 'var(--mute)', overflowWrap: 'anywhere' }}>
                        {event.detail}
                      </span>
                    )}
                  </span>
                  <time
                    dateTime={event.created_at}
                    style={{ flexShrink: 0, maxWidth: 110, textAlign: 'right', fontSize: 12, color: 'var(--mute)' }}
                  >
                    {new Date(event.created_at).toLocaleString()}
                  </time>
                </summary>
                <pre
                  style={{
                    margin: '0 16px 14px',
                    padding: 12,
                    borderRadius: 8,
                    background: 'var(--canvas)',
                    border: '1px solid var(--hairline)',
                    fontSize: 12.5,
                    overflowX: 'auto',
                  }}
                >
                  <code>{JSON.stringify(event.data, null, 2)}</code>
                </pre>
              </details>
            );
          })}
        </div>
      )}

      {hasMore && events.length > 0 && (
        <div style={{ marginTop: 16, textAlign: 'center' }}>
          <button
            type="button"
            className="rc-btn-secondary"
            disabled={loading}
            onClick={() => void load(events[events.length - 1].created_at)}
          >
            {loading ? 'Loading...' : 'Load older events'}
          </button>
        </div>
      )}
    </DashboardShell>
  );
}
