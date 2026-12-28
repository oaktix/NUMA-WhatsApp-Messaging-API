'use client';

import { useState } from 'react';
import { Contact, Copy, MapPin } from 'lucide-react';

interface SharedContact {
  name: string;
  phone_number?: string | null;
}

export interface SharedContent {
  text?: string | null;
  location?: { latitude: number; longitude: number; name?: string; address?: string };
  contact?: SharedContact;
  /** Every contact, when several were shared in one message. */
  contacts?: SharedContact[];
}

/** Older messages only have a label, because their details were never saved. */
export function hasSharedDetails(content: SharedContent): boolean {
  return Boolean(
    content.location || content.contact || content.text === '[Location]' || content.text === '[Contact]',
  );
}

const rowStyle: React.CSSProperties = { display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13 };
const titleStyle: React.CSSProperties = { fontSize: 14, fontWeight: 500, color: 'var(--ink)', overflowWrap: 'anywhere' };
const actionStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  marginTop: 4,
  padding: 0,
  border: 'none',
  background: 'transparent',
  color: 'var(--accent-blue)',
  fontSize: 13,
  textDecoration: 'underline',
  cursor: 'pointer',
};

/** Shows a shared location or contact inside a chat bubble. */
export function SharedDetails({ content }: { content: SharedContent }) {
  const [copied, setCopied] = useState<string | null>(null);
  const { location } = content;

  if (location) {
    const coordinates = `${location.latitude}, ${location.longitude}`;
    return (
      <div style={rowStyle}>
        <MapPin size={18} color="var(--accent-red)" style={{ flexShrink: 0, marginTop: 2 }} />
        <div style={{ minWidth: 0 }}>
          <div style={titleStyle}>{location.name || 'Location'}</div>
          {location.address && <div style={{ color: 'var(--body)' }}>{location.address}</div>}
          <div style={{ color: 'var(--mute)' }}>{coordinates}</div>
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${location.latitude},${location.longitude}`}
            target="_blank"
            rel="noopener noreferrer"
            // The bubble itself opens the raw message when clicked
            onClick={(e) => e.stopPropagation()}
            style={actionStyle}
          >
            Open in Maps
          </a>
        </div>
      </div>
    );
  }

  const contacts = content.contacts ?? (content.contact ? [content.contact] : []);
  if (contacts.length > 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {contacts.map((contact, index) => (
          <div key={index} style={rowStyle}>
            <Contact size={18} color="var(--accent-blue)" style={{ flexShrink: 0, marginTop: 2 }} />
            <div style={{ minWidth: 0 }}>
              <div style={titleStyle}>{contact.name}</div>
              <div style={{ color: 'var(--mute)' }}>{contact.phone_number || 'No phone number'}</div>
              {contact.phone_number && (
                <button
                  type="button"
                  style={actionStyle}
                  onClick={(e) => {
                    e.stopPropagation();
                    const number = contact.phone_number as string;
                    void navigator.clipboard.writeText(number).then(() => setCopied(number));
                  }}
                >
                  <Copy size={12} />
                  {copied === contact.phone_number ? 'Copied' : 'Copy number'}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    );
  }

  const isLocation = content.text === '[Location]';
  const Icon = isLocation ? MapPin : Contact;
  return (
    <div style={rowStyle}>
      <Icon size={18} color="var(--mute)" style={{ flexShrink: 0, marginTop: 2 }} />
      <div>
        <div style={titleStyle}>{isLocation ? 'Location' : 'Contact'}</div>
        <div style={{ color: 'var(--mute)' }}>Details were not saved for this message.</div>
      </div>
    </div>
  );
}
