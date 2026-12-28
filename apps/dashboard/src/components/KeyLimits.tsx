'use client';

import { useState } from 'react';

/** Edits how often, and from where, an API key can be used. */
export function KeyLimits({
  rateLimit,
  allowedIps,
  onSave,
}: {
  rateLimit: number | null;
  allowedIps: string[];
  /** Returns an error message, or null when saved. */
  onSave: (changes: { rate_limit_per_minute: number | null; allowed_ips: string[] }) => Promise<string | null>;
}) {
  const [limit, setLimit] = useState(rateLimit === null ? '' : String(rateLimit));
  const [ips, setIps] = useState(allowedIps.join('\n'));
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const error = await onSave({
      rate_limit_per_minute: limit.trim() ? Number(limit) : null,
      allowed_ips: ips.split(/[\s,]+/).filter(Boolean),
    });
    setResult(error ? { ok: false, text: error } : { ok: true, text: 'Saved' });
  }

  return (
    <details>
      <summary style={{ cursor: 'pointer', color: 'var(--ink)', whiteSpace: 'nowrap' }}>
        {rateLimit === null ? 'No limit' : `${rateLimit}/min`}
        {allowedIps.length > 0 ? `, ${allowedIps.length} IP rule${allowedIps.length > 1 ? 's' : ''}` : ''}
      </summary>
      <form
        onSubmit={handleSubmit}
        style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8, minWidth: 210, fontSize: 13 }}
      >
        <label>
          Sends per minute (empty for no limit)
          <input
            className="rc-input"
            type="number"
            min={1}
            max={6000}
            value={limit}
            onChange={(e) => setLimit(e.target.value)}
            style={{ width: '100%' }}
          />
        </label>
        <label>
          Allowed IP addresses, one per line (empty for any)
          <textarea
            className="rc-input"
            rows={3}
            placeholder={'203.0.113.7\n203.0.113.0/24'}
            value={ips}
            onChange={(e) => setIps(e.target.value)}
            style={{ width: '100%', height: 'auto' }}
          />
        </label>
        <button type="submit" className="rc-btn-secondary">Save limits</button>
        {result && (
          <span role="status" style={{ color: result.ok ? 'var(--accent-green)' : 'var(--accent-red)' }}>
            {result.text}
          </span>
        )}
      </form>
    </details>
  );
}
