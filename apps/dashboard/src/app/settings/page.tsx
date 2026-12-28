import { Server, Shield } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { ClayIcon } from '@/components/ClayIcon';

export default function SettingsPage() {
  return (
    <DashboardShell>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ margin: '0 0 4px', fontSize: 24, fontWeight: 600, color: 'var(--ink)' }}>
          Settings
        </h1>
        <p style={{ margin: 0, fontSize: 14, color: 'var(--mute)' }}>
          How this server stores data and where it runs.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
        <div className="rc-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <ClayIcon icon={Shield} tone="blue" size="md" />
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 500, color: 'var(--ink)' }}>
              Data clean-up
            </h3>
          </div>
          <p style={{ margin: '0 0 12px', fontSize: 14, color: 'var(--mute)' }}>
            Nothing is deleted until you schedule <code>run_retention_cleanup()</code>. See the
            deployment guide. Each run then applies these limits:
          </p>
          <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--mute)', fontSize: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <li>Message bodies retention: <strong style={{ color: 'var(--ink)' }}>7 days</strong></li>
            <li>Message metadata retention: <strong style={{ color: 'var(--ink)' }}>30 days</strong></li>
            <li>Webhook delivery history: <strong style={{ color: 'var(--ink)' }}>14 days</strong></li>
          </ul>
        </div>

        <div className="rc-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <ClayIcon icon={Server} tone="yellow" size="md" />
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 500, color: 'var(--ink)' }}>
              Hosting
            </h3>
          </div>
          <p style={{ margin: 0, fontSize: 14, color: 'var(--mute)' }}>
            The worker must stay awake to receive messages. If your host puts idle services to
            sleep, use an always-on plan or an uptime monitor that calls <code>/healthz</code>.
            Sessions and queues are stored in Supabase, so they survive restarts.
          </p>
        </div>
      </div>
    </DashboardShell>
  );
}
