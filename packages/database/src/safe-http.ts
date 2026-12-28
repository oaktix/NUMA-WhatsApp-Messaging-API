import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

const blocked = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blocked.addSubnet(address, prefix, 'ipv4');
}

// Only global unicast IPv6 (2000::/3) is allowed, minus ranges that can wrap a private IPv4 address.
const globalIpv6 = new BlockList();
globalIpv6.addSubnet('2000::', 3, 'ipv6');
const blockedIpv6 = new BlockList();
blockedIpv6.addSubnet('2001::', 32, 'ipv6');
blockedIpv6.addSubnet('2001:db8::', 32, 'ipv6');
blockedIpv6.addSubnet('2002::', 16, 'ipv6');

/** True when an IP address is reachable on the public internet. */
export function isPublicIp(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, 'ipv4');
  if (family === 6) {
    return globalIpv6.check(address, 'ipv6') && !blockedIpv6.check(address, 'ipv6');
  }
  return false;
}

function privateNetworkAllowed(): boolean {
  return process.env.NUMA_ALLOW_PRIVATE_URLS === 'true';
}

/** Checks everything that can be known without a DNS lookup. Returns an error message or null. */
export function getUrlProblem(rawUrl: string, allowPrivate = privateNetworkAllowed()): string | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return 'URL is not valid.';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return 'URL must start with https:// or http://.';
  }
  if (url.username || url.password) return 'URL must not contain a username or password.';
  if (allowPrivate) return null;

  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost')) {
    return 'URL must not point to a private or local address.';
  }
  if (isIP(host) && !isPublicIp(host)) {
    return 'URL must not point to a private or local address.';
  }
  return null;
}

// The check runs inside the connection's own lookup, so DNS cannot change between check and use.
const publicOnlyLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    const list = addresses as LookupAddress[];
    if (err) {
      callback(err, '', 0);
      return;
    }
    if (list.length === 0 || list.some((entry) => !isPublicIp(entry.address))) {
      callback(new Error(`Blocked request to a private address (${hostname}).`), '', 0);
      return;
    }
    if (options.all) callback(null, list);
    else callback(null, list[0].address, list[0].family);
  });
};

export interface SafeRequestOptions {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  /** Longest response to read. */
  maxBytes: number;
  /** What to do when the response is longer than maxBytes. */
  onTooLarge?: 'error' | 'truncate';
  /** Redirects to follow. Each one is checked again. */
  maxRedirects?: number;
  allowPrivate?: boolean;
}

export interface SafeResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

/** Makes an HTTP request that refuses to connect to private or local addresses. */
export async function safeRequest(
  rawUrl: string,
  options: SafeRequestOptions,
): Promise<SafeResponse> {
  const signal = AbortSignal.timeout(options.timeoutMs ?? 10_000);
  const allowPrivate = options.allowPrivate ?? privateNetworkAllowed();
  let currentUrl = rawUrl;

  for (let redirects = 0; ; redirects++) {
    const problem = getUrlProblem(currentUrl, allowPrivate);
    if (problem) throw new Error(problem);

    const response = await requestOnce(new URL(currentUrl), options, allowPrivate, signal);
    const location = response.headers.location;
    const isRedirect = response.status >= 300 && response.status < 400 && Boolean(location);
    if (!isRedirect || redirects >= (options.maxRedirects ?? 0)) return response;
    currentUrl = new URL(location as string, currentUrl).toString();
  }
}

function requestOnce(
  url: URL,
  options: SafeRequestOptions,
  allowPrivate: boolean,
  signal: AbortSignal,
): Promise<SafeResponse> {
  const client = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = client.request(
      url,
      {
        method: options.method ?? 'GET',
        headers: {
          ...options.headers,
          ...(options.body === undefined
            ? {}
            : { 'Content-Length': String(Buffer.byteLength(options.body)) }),
        },
        agent: false,
        signal,
        ...(allowPrivate ? {} : { lookup: publicOnlyLookup }),
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        const finish = () =>
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) });

        res.on('data', (chunk: Buffer) => {
          const room = options.maxBytes - size;
          if (chunk.length > room) {
            if (options.onTooLarge === 'truncate') {
              chunks.push(chunk.subarray(0, room));
              finish();
            } else {
              reject(new Error(`Response is larger than ${options.maxBytes} bytes.`));
            }
            res.destroy();
            return;
          }
          size += chunk.length;
          chunks.push(chunk);
        });
        res.on('end', finish);
        res.on('error', reject);
      },
    );
    req.on('error', reject);
    req.end(options.body);
  });
}
