import { BlockList, isIP } from 'node:net';

function parseRule(rule: string): { address: string; prefix: number; family: 'ipv4' | 'ipv6' } | null {
  const [address, prefixText, extra] = rule.trim().split('/');
  const version = isIP(address);
  if (!version || extra !== undefined) return null;
  const max = version === 4 ? 32 : 128;
  if (prefixText !== undefined && !/^\d{1,3}$/.test(prefixText)) return null;
  const prefix = prefixText === undefined ? max : Number(prefixText);
  return prefix <= max ? { address, prefix, family: version === 4 ? 'ipv4' : 'ipv6' } : null;
}

/** Accepts single addresses and CIDR ranges, such as 203.0.113.7 or 203.0.113.0/24. */
export function isValidIpRule(rule: string): boolean {
  return parseRule(rule) !== null;
}

export function isIpAllowed(ip: string | null, rules: string[]): boolean {
  if (rules.length === 0) return true;
  const address = ip?.replace(/^::ffff:(?=\d+\.)/i, '') ?? '';
  const version = isIP(address);
  if (!version) return false;
  const list = new BlockList();
  for (const rule of rules) {
    const parsed = parseRule(rule);
    if (parsed) list.addSubnet(parsed.address, parsed.prefix, parsed.family);
  }
  return list.check(address, version === 4 ? 'ipv4' : 'ipv6');
}

/**
 * The caller's address, or null when it cannot be trusted. Anyone can send an X-Forwarded-For
 * header, so outside Vercel it is only used when the number of proxies in front is configured.
 */
export function getClientIp(
  headers: Headers,
  env: Record<string, string | undefined> = process.env,
): string | null {
  if (env.VERCEL) {
    return headers.get('x-vercel-forwarded-for')?.split(',')[0].trim() || null;
  }
  const proxies = Number(env.NUMA_TRUSTED_PROXIES);
  if (!Number.isInteger(proxies) || proxies < 1) return null;
  const chain = (headers.get('x-forwarded-for') ?? '').split(',').map((part) => part.trim());
  return chain[chain.length - proxies] || null;
}
