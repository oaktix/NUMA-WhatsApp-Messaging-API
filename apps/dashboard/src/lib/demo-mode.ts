export const DEMO_ADMIN_EMAIL = 'demo@example.com';
export const DEMO_ADMIN_PASSWORD = 'demo-password';
export const DEMO_ADMIN_TOKEN = 'numa-demo-token';

/** Demo mode is opt-in, uses fake in-memory data, and never runs once Supabase is configured. */
export const isDemoModeRequested = process.env.NEXT_PUBLIC_NUMA_DEMO_MODE === 'true';

export function isLocalDemoMode(): boolean {
  const hasSupabase = Boolean(
    process.env.SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      process.env.SUPABASE_SECRET_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
  return isDemoModeRequested && !hasSupabase;
}
