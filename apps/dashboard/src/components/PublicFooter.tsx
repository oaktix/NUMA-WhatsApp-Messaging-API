import Link from 'next/link';

export function PublicFooter() {
  return (
    <footer style={{ borderTop: '1px solid var(--hairline)', padding: '32px 0' }}>
      <div
        className="rc-container"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: 16,
          fontSize: 13,
          color: 'var(--mute)',
        }}
      >
        <span>Numa is open source under the MIT licence. Not affiliated with WhatsApp or Meta.</span>
        <nav style={{ display: 'flex', gap: 20 }}>
          <Link href="/docs">API docs</Link>
          <Link href="/api/v1/health">API health</Link>
          <Link href="/login">Sign in</Link>
        </nav>
      </div>
    </footer>
  );
}
