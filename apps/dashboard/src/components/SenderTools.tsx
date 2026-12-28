'use client';

import { useState } from 'react';
import { Copy, Users } from 'lucide-react';
import type { GroupSummary } from '@/lib/worker-actions';

async function request<T>(url: string, token: string, body?: object): Promise<T> {
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !json) throw new Error(json?.error ?? 'Something went wrong. Try again.');
  return json;
}

/** Links a number with a code typed on the phone, for when a QR code cannot be scanned. */
export function PairWithCode({ senderId, token }: { senderId: string; token: string }) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setCode(null);
    try {
      const json = await request<{ code: string }>(
        `/api/admin/senders/${senderId}/pairing-code`,
        token,
        { phone_number: phone },
      );
      setCode(json.code);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not get a code.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <details style={{ fontSize: 13, color: 'var(--mute)' }}>
      <summary style={{ cursor: 'pointer', color: 'var(--ink)' }}>Link with a code instead</summary>
      <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <input
          className="rc-input"
          type="tel"
          aria-label="Phone number to link"
          placeholder="+12025550123"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          required
          style={{ flex: 1, minWidth: 0 }}
        />
        <button type="submit" className="rc-btn-secondary" disabled={busy}>
          {busy ? 'Waiting...' : 'Get code'}
        </button>
      </form>
      {code && (
        <div style={{ marginTop: 10 }}>
          <code style={{ fontSize: 24, letterSpacing: 3, color: 'var(--accent-green)' }}>
            {code.slice(0, 4)}-{code.slice(4)}
          </code>
          <div style={{ marginTop: 4 }}>
            On that phone, open <strong>WhatsApp → Settings → Linked Devices → Link a Device → Link
            with phone number instead</strong> and type this code. If it stops working, get a new one.
          </div>
        </div>
      )}
      {error && <div role="alert" style={{ marginTop: 8, color: 'var(--accent-red)' }}>{error}</div>}
    </details>
  );
}

/** Shows the groups a number is in, with the IDs needed to send to them. */
export function GroupList({ senderId, token }: { senderId: string; token: string }) {
  const [groups, setGroups] = useState<GroupSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  async function toggle() {
    if (groups) {
      setGroups(null);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const url = `/api/admin/senders/${senderId}/groups`;
      setGroups((await request<{ groups: GroupSummary[] }>(url, token)).groups);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load groups.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="rc-btn-tertiary"
        aria-expanded={Boolean(groups)}
        disabled={busy}
        onClick={() => void toggle()}
      >
        <Users size={14} />
        {busy ? 'Loading...' : groups ? 'Hide groups' : 'Groups'}
      </button>
      {error && <div role="alert" style={{ width: '100%', color: 'var(--accent-red)' }}>{error}</div>}
      {groups && (
        <ul style={{ width: '100%', margin: 0, padding: 0, listStyle: 'none', fontSize: 13 }}>
          {groups.length === 0 && <li>This number is not in any groups.</li>}
          {groups.map((group) => (
            <li key={group.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0' }}>
              <span style={{ color: 'var(--ink)' }}>{group.name}</span>
              <span style={{ color: 'var(--mute)' }}>{group.participants} members</span>
              <code>{group.id}</code>
              <button
                type="button"
                className="rc-btn-tertiary"
                aria-label={`Copy the ID of ${group.name}`}
                style={{ height: 26, padding: '0 8px', fontSize: 12 }}
                onClick={() => {
                  void navigator.clipboard.writeText(group.id).then(() => setCopied(group.id));
                }}
              >
                <Copy size={12} />
                {copied === group.id ? 'Copied' : 'Copy ID'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
