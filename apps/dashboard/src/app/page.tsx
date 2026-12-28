import Link from 'next/link';
import { KeyRound, MessageSquare, Smartphone, Webhook } from 'lucide-react';
import { ClayIcon } from '@/components/ClayIcon';
import { PublicFooter } from '@/components/PublicFooter';
import { PublicNav } from '@/components/PublicNav';

const FEATURES = [
  {
    icon: Smartphone,
    tone: 'green' as const,
    title: 'Your own numbers',
    text: 'Link one or more WhatsApp numbers by scanning a QR code.',
  },
  {
    icon: MessageSquare,
    tone: 'blue' as const,
    title: 'Send and receive',
    text: 'Send text and media through a REST API and follow every chat in the dashboard.',
  },
  {
    icon: Webhook,
    tone: 'yellow' as const,
    title: 'Signed webhooks',
    text: 'Get replies and status updates on your server, signed with HMAC-SHA256.',
  },
  {
    icon: KeyRound,
    tone: 'red' as const,
    title: 'Scoped API keys',
    text: 'Choose which numbers each app can use, and revoke a key at any time.',
  },
];

export default function HomePage() {
  return (
    <div style={{ minHeight: '100vh', background: 'var(--canvas)' }}>
      <PublicNav />

      <main className="rc-container" style={{ paddingTop: 88, paddingBottom: 88 }}>
        <h1
          style={{
            margin: '0 0 16px',
            maxWidth: 720,
            fontSize: 'clamp(34px, 6vw, 56px)',
            fontWeight: 600,
            lineHeight: 1.1,
            letterSpacing: '-0.02em',
            color: 'var(--ink)',
          }}
        >
          Your self-hosted WhatsApp messaging API
        </h1>
        <p style={{ margin: '0 0 28px', maxWidth: 600, fontSize: 18 }}>
          This Numa server is ready. Sign in to connect a number, create an API key and send your
          first message.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 64 }}>
          <Link href="/login" className="rc-btn-primary">
            Sign in
          </Link>
          <Link href="/docs" className="rc-btn-secondary">
            Read the API docs
          </Link>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: 16,
          }}
        >
          {FEATURES.map((feature) => (
            <div key={feature.title} className="rc-card">
              <ClayIcon icon={feature.icon} tone={feature.tone} size="md" />
              <h2 style={{ margin: '16px 0 6px', fontSize: 17, fontWeight: 500, color: 'var(--ink)' }}>
                {feature.title}
              </h2>
              <p style={{ margin: 0, fontSize: 14, color: 'var(--mute)' }}>{feature.text}</p>
            </div>
          ))}
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
