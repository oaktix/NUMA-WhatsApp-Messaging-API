'use client';

import { useState } from 'react';
import { Pencil, Reply, Trash2, X } from 'lucide-react';

/** WhatsApp only accepts edits for 15 minutes, and deletes for a little over two days. */
const EDIT_WINDOW_MS = 15 * 60 * 1000;
const DELETE_WINDOW_MS = 60 * 60 * 60 * 1000;

export type DetailsPayload =
  | { type: 'location'; location: { latitude: number; longitude: number; name?: string; address?: string } }
  | { type: 'contact'; contact: { name: string; phone_number: string } };

const buttonStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '2px 6px',
  border: 'none',
  background: 'transparent',
  color: 'var(--mute)',
  fontSize: 12,
  cursor: 'pointer',
};

export function MessageTools({
  message,
  align,
  onReply,
  onEdit,
  onDelete,
}: {
  message: {
    direction: string;
    message_type?: string;
    status: string;
    created_at: string;
    external_message_id?: string | null;
    deleted_at?: string | null;
  };
  align: 'flex-start' | 'flex-end';
  onReply: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  if (!message.external_message_id || message.deleted_at || message.status === 'failed') return null;
  const age = Date.now() - new Date(message.created_at).getTime();
  const sent = message.direction === 'outbound';
  return (
    <div style={{ display: 'flex', justifyContent: align, marginTop: 2 }}>
      <button type="button" style={buttonStyle} onClick={onReply}>
        <Reply size={12} /> Reply
      </button>
      {sent && (message.message_type ?? 'text') === 'text' && age < EDIT_WINDOW_MS && (
        <button type="button" style={buttonStyle} onClick={onEdit}>
          <Pencil size={12} /> Edit
        </button>
      )}
      {sent && age < DELETE_WINDOW_MS && (
        <button type="button" style={buttonStyle} onClick={onDelete}>
          <Trash2 size={12} /> Delete
        </button>
      )}
    </div>
  );
}

/** Shows which message is being replied to or edited, above the text box. */
export function ComposerNotice({ label, text, onCancel }: { label: string; text: string; onCancel: () => void }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '8px 12px',
        borderTop: '1px solid var(--hairline)',
        background: 'var(--surface-elevated)',
        fontSize: 13,
      }}
    >
      <strong style={{ color: 'var(--accent-blue)', whiteSpace: 'nowrap' }}>{label}</strong>
      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {text}
      </span>
      <button type="button" aria-label={`Cancel ${label.toLowerCase()}`} onClick={onCancel} style={buttonStyle}>
        <X size={14} />
      </button>
    </div>
  );
}

/** Collects a location or a contact to send. */
export function DetailsForm({
  kind,
  onSend,
  onCancel,
}: {
  kind: 'location' | 'contact';
  onSend: (payload: DetailsPayload) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [phone, setPhone] = useState('');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSend(
      kind === 'location'
        ? {
            type: 'location',
            location: {
              latitude: Number(latitude),
              longitude: Number(longitude),
              name: name.trim() || undefined,
              address: address.trim() || undefined,
            },
          }
        : { type: 'contact', contact: { name: name.trim(), phone_number: phone.trim() } },
    );
  }

  const field = (label: string, value: string, set: (v: string) => void, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <input
      className="rc-input"
      aria-label={label}
      placeholder={label}
      value={value}
      onChange={(e) => set(e.target.value)}
      style={{ flex: '1 1 150px' }}
      {...props}
    />
  );

  return (
    <form
      onSubmit={handleSubmit}
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 8,
        padding: 12,
        borderTop: '1px solid var(--hairline)',
        background: 'var(--surface-elevated)',
      }}
    >
      {kind === 'location' ? (
        <>
          {field('Latitude', latitude, setLatitude, { type: 'number', step: 'any', min: -90, max: 90, required: true })}
          {field('Longitude', longitude, setLongitude, { type: 'number', step: 'any', min: -180, max: 180, required: true })}
          {field('Place name (optional)', name, setName, { maxLength: 200 })}
          {field('Address (optional)', address, setAddress, { maxLength: 500 })}
        </>
      ) : (
        <>
          {field('Contact name', name, setName, { maxLength: 200, required: true })}
          {field('Contact phone (+12025550123)', phone, setPhone, { type: 'tel', pattern: '\\+?[1-9][0-9]{6,14}', required: true })}
        </>
      )}
      <button type="submit" className="rc-btn-primary">Send {kind}</button>
      <button type="button" className="rc-btn-secondary" onClick={onCancel}>Cancel</button>
    </form>
  );
}
