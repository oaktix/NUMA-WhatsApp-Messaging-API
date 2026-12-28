'use client';

import { useState } from 'react';
import { SmilePlus } from 'lucide-react';
import type { MessageReaction } from '@/lib/reactions';

const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

const pillStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  minHeight: 26,
  padding: '2px 8px',
  borderRadius: 9999,
  border: '1px solid var(--hairline)',
  background: 'var(--surface-elevated)',
  color: 'var(--mute)',
  fontSize: 13,
  cursor: 'pointer',
};

export function MessageReactions({
  reactions,
  align,
  canReact,
  onReact,
}: {
  reactions: MessageReaction[];
  align: 'flex-start' | 'flex-end';
  canReact: boolean;
  /** Sends the reaction, or removes it when null. Returns an error message or null. */
  onReact: (emoji: string | null) => Promise<string | null>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function react(emoji: string | null) {
    setBusy(true);
    setError(await onReact(emoji));
    setBusy(false);
    setOpen(false);
  }

  if (!canReact && reactions.length === 0) return null;

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: align, gap: 4, marginTop: 4 }}>
      {reactions.map((r, index) =>
        r.from_me ? (
          <button
            key="me"
            type="button"
            title="Remove your reaction"
            aria-label={`Remove your ${r.emoji} reaction`}
            disabled={busy || !canReact}
            onClick={() => void react(null)}
            style={{ ...pillStyle, borderColor: 'var(--accent-green)' }}
          >
            {r.emoji}
          </button>
        ) : (
          <span
            key={`${r.lid ?? r.phone_number ?? index}`}
            title={r.name ?? r.phone_number ?? 'Contact'}
            style={{ ...pillStyle, cursor: 'default' }}
          >
            {r.emoji}
          </span>
        ),
      )}
      {canReact && (
        <button
          type="button"
          aria-label="React to this message"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          style={{ ...pillStyle, background: 'transparent' }}
        >
          <SmilePlus size={14} />
        </button>
      )}
      {open &&
        QUICK_EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            aria-label={`React with ${emoji}`}
            disabled={busy}
            onClick={() => void react(emoji)}
            style={{ ...pillStyle, opacity: busy ? 0.5 : 1 }}
          >
            {emoji}
          </button>
        ))}
      {error && (
        <span role="alert" style={{ width: '100%', textAlign: align === 'flex-end' ? 'right' : 'left', fontSize: 12, color: 'var(--accent-red)' }}>
          {error}
        </span>
      )}
    </div>
  );
}
