import { ApiExplorer } from '@/components/ApiExplorer';
import { PublicFooter } from '@/components/PublicFooter';
import { PublicNav } from '@/components/PublicNav';

export default function ApiReferencePage() {
  return (
    <div style={{ minHeight: '100vh', background: 'var(--canvas)' }}>
      <PublicNav />
      <main className="rc-container" style={{ paddingTop: 48, paddingBottom: 64 }}>
        <h1 style={{ margin: '0 0 8px', fontSize: 32, fontWeight: 600, color: 'var(--ink)' }}>API reference</h1>
        <ApiExplorer />
      </main>
      <PublicFooter />
    </div>
  );
}
