'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Lock } from 'lucide-react';
import {
  createSupabaseBrowserClient,
  DEMO_TOKEN_STORAGE_KEY,
  isSupabaseConfigured,
} from '@/lib/supabase-browser';
import {
  DEMO_ADMIN_EMAIL,
  DEMO_ADMIN_PASSWORD,
  DEMO_ADMIN_TOKEN,
  isDemoModeRequested,
} from '@/lib/demo-mode';
import { ClayIcon } from '@/components/ClayIcon';

const isDemo = isDemoModeRequested && !isSupabaseConfigured;

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState(isDemo ? DEMO_ADMIN_EMAIL : '');
  const [password, setPassword] = useState(isDemo ? DEMO_ADMIN_PASSWORD : '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (isDemo) {
        if (email.trim() === DEMO_ADMIN_EMAIL && password === DEMO_ADMIN_PASSWORD) {
          window.localStorage.setItem(DEMO_TOKEN_STORAGE_KEY, DEMO_ADMIN_TOKEN);
          router.push('/overview');
          return;
        }
        setError('Use the demo email and password shown above.');
        return;
      }
      if (!isSupabaseConfigured) {
        setError('Supabase is not configured yet. Follow the setup steps in the README.');
        return;
      }

      const supabase = createSupabaseBrowserClient();
      const { data: signedIn, error: authErr } = await supabase.auth.signInWithPassword({ email, password });
      if (authErr) {
        setError(authErr.message);
        return;
      }
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', signedIn.user.id)
        .maybeSingle();
      if (profile?.role !== 'admin') {
        await supabase.auth.signOut();
        setError('This account is not an admin. See "Create the first admin" in the README.');
        return;
      }
      router.push('/overview');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--canvas)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <div className="rc-card" style={{ maxWidth: 420, width: '100%' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
          <ClayIcon icon={Lock} tone="blue" size="md" />
          <div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600, color: 'var(--ink)' }}>
              Numa Admin Sign In
            </h1>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--mute)' }}>
              {isDemo ? 'Demo mode with sample data' : 'Use your admin email and password'}
            </p>
          </div>
        </div>

        {isDemo && (
          <div
            style={{
              marginBottom: 16,
              padding: 12,
              borderRadius: 8,
              background: 'var(--surface-elevated)',
              border: '1px solid var(--hairline)',
              fontSize: 12.5,
              color: 'var(--body)',
            }}
          >
            <div style={{ color: 'var(--accent-green)', fontWeight: 500, marginBottom: 4 }}>
              Demo account
            </div>
            <div>Email: <code>{DEMO_ADMIN_EMAIL}</code></div>
            <div>Password: <code>{DEMO_ADMIN_PASSWORD}</code></div>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <input
            className="rc-input"
            type="email"
            placeholder="Admin email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <input
            className="rc-input"
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          {error && (
            <div className="rc-badge rc-badge-red" style={{ padding: '8px 10px' }}>
              {error}
            </div>
          )}
          <button type="submit" className="rc-btn-primary" disabled={loading} style={{ width: '100%' }}>
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div style={{ marginTop: 16, textAlign: 'center', fontSize: 13, color: 'var(--mute)' }}>
          <Link href="/">← Back to Numa home</Link>
        </div>
      </div>
    </div>
  );
}
