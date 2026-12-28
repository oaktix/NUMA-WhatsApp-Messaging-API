import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { hostname } from 'node:os';
import type { AddressInfo } from 'node:net';
import { getUrlProblem, isPublicIp, safeRequest } from '../src/safe-http.js';

describe('@numa/database safe HTTP', () => {
  let server: http.Server;
  let port = 0;
  let hits = 0;

  before(async () => {
    server = http.createServer((req, res) => {
      hits++;
      if (req.url === '/redirect') {
        res.writeHead(302, { Location: '/ok' });
        res.end();
        return;
      }
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => res.end(`${req.method}:${body || 'hello'}`));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as AddressInfo).port;
  });

  after(() => {
    server.close();
  });

  it('recognises public and private addresses', () => {
    for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) {
      assert.equal(isPublicIp(ip), true, ip);
    }
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      '::',
      'fd00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '64:ff9b::7f00:1',
      '2002:7f00:1::',
    ]) {
      assert.equal(isPublicIp(ip), false, ip);
    }
  });

  it('rejects unsafe URLs, including disguised IP addresses', () => {
    for (const url of [
      'file:///etc/passwd',
      'ftp://example.com',
      'http://localhost:3001',
      'http://127.1/',
      'http://2130706433/',
      'http://0x7f000001/',
      'http://[::1]/',
      'http://[::ffff:127.0.0.1]/',
      'https://user:pass@example.com',
      'not a url',
    ]) {
      assert.notEqual(getUrlProblem(url, false), null, url);
    }
    assert.equal(getUrlProblem('https://example.com/hook', false), null);
  });

  it('never connects to private addresses, by IP or by hostname', async () => {
    const previous = hits;
    // This computer's own name passes the text checks, so only the DNS check can stop it.
    await assert.rejects(() =>
      safeRequest(`http://${hostname()}:${port}/ok`, { maxBytes: 100, allowPrivate: false }),
    );
    await assert.rejects(
      () => safeRequest(`http://127.0.0.1:${port}/ok`, { maxBytes: 100, allowPrivate: false }),
      /private or local/,
    );
    assert.equal(hits, previous);
  });

  it('sends requests, follows redirects only when allowed, and limits size', async () => {
    const base = `http://127.0.0.1:${port}`;
    const posted = await safeRequest(`${base}/ok`, {
      method: 'POST',
      body: 'data',
      maxBytes: 100,
      allowPrivate: true,
    });
    assert.equal(posted.body.toString(), 'POST:data');

    const stopped = await safeRequest(`${base}/redirect`, { maxBytes: 100, allowPrivate: true });
    assert.equal(stopped.status, 302);
    const followed = await safeRequest(`${base}/redirect`, {
      maxBytes: 100,
      maxRedirects: 1,
      allowPrivate: true,
    });
    assert.equal(followed.body.toString(), 'GET:hello');

    await assert.rejects(
      () => safeRequest(`${base}/ok`, { maxBytes: 3, allowPrivate: true }),
      /larger than/,
    );
    const cut = await safeRequest(`${base}/ok`, {
      maxBytes: 3,
      onTooLarge: 'truncate',
      allowPrivate: true,
    });
    assert.equal(cut.body.toString(), 'GET');
  });
});
