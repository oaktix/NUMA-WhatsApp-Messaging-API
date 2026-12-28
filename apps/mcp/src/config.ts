export interface NumaMcpConfig {
  baseUrl: string;
  apiKey: string;
}

/** Reads the connection settings. There is no default server: users must point this at their own. */
export function loadConfig(env: Record<string, string | undefined>): NumaMcpConfig {
  const baseUrl = env.NUMA_BASE_URL?.trim();
  const apiKey = env.NUMA_API_KEY?.trim();

  if (!baseUrl) {
    throw new Error(
      'NUMA_BASE_URL is required. Set it to the URL of your own Numa dashboard, for example http://localhost:3000.',
    );
  }
  let protocol = '';
  try {
    protocol = new URL(baseUrl).protocol;
  } catch {
    // Reported below
  }
  if (protocol !== 'http:' && protocol !== 'https:') {
    throw new Error('NUMA_BASE_URL must be a full URL starting with https:// or http://.');
  }
  if (!apiKey) {
    throw new Error('NUMA_API_KEY is required. Create one in your Numa dashboard under API Keys.');
  }
  return { baseUrl: baseUrl.replace(/\/+$/, ''), apiKey };
}
