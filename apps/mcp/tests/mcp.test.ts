import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NumaMcpClient } from '../src/client.js';
import { loadConfig } from '../src/config.js';

describe('@numa/mcp client', () => {
  it('sends Bearer token and sender_id on numa_send_message', async () => {
    let capturedUrl = '';
    let capturedAuth = '';
    let capturedBody = '';

    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input);
      capturedAuth = (init?.headers as Record<string, string>)?.Authorization ?? '';
      capturedBody = String(init?.body ?? '');
      return new Response(
        JSON.stringify({ success: true, message_id: 'msg-1', status: 'queued' }),
        { status: 202, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const client = new NumaMcpClient({
      baseUrl: 'http://localhost:3000',
      apiKey: 'numa_live_test123',
      fetchFn: mockFetch,
    });

    const res = await client.sendMessage({
      sender_id: '9f8c2a10-4b3e-4e1a-9a11-112233445566',
      to: '+12025550123',
      text: 'Hello from MCP!',
    });

    assert.equal(capturedUrl, 'http://localhost:3000/api/v1/messages');
    assert.equal(capturedAuth, 'Bearer numa_live_test123');
    assert.ok(capturedBody.includes('Hello from MCP!'));
    assert.equal(res.status, 'queued');
  });

  it('passes list filters to the API', async () => {
    const urls: string[] = [];
    const client = new NumaMcpClient({
      baseUrl: 'http://localhost:3000',
      apiKey: 'k',
      fetchFn: (async (input: RequestInfo | URL) => {
        urls.push(String(input));
        return new Response('{"messages":[]}');
      }) as typeof fetch,
    });
    await client.listMessages();
    await client.listMessages(5, 10, { direction: 'inbound', sender_id: 's-1' });
    assert.deepEqual(urls, [
      'http://localhost:3000/api/v1/messages?limit=20&offset=0',
      'http://localhost:3000/api/v1/messages?limit=5&offset=10&direction=inbound&sender_id=s-1',
    ]);
  });

  it('adds and removes reactions', async () => {
    const calls: string[] = [];
    const client = new NumaMcpClient({
      baseUrl: 'http://localhost:3000',
      apiKey: 'k',
      fetchFn: (async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push(`${init?.method} ${new URL(String(input)).pathname} ${init?.body ?? ''}`);
        return new Response('{}');
      }) as typeof fetch,
    });
    await client.react('m-1', '👍');
    await client.react('m-1');
    assert.deepEqual(calls, [
      'POST /api/v1/messages/m-1/reaction {"emoji":"👍"}',
      'DELETE /api/v1/messages/m-1/reaction ',
    ]);
  });

  it('throws clear error when NUMA_API_KEY is missing on authenticated calls', async () => {
    const client = new NumaMcpClient({ baseUrl: 'http://localhost:3000', apiKey: '' });
    await assert.rejects(() => client.listSenders(), /NUMA_API_KEY is required/);
  });

  it('requires the user to set their own server URL and API key', () => {
    assert.throws(() => loadConfig({ NUMA_API_KEY: 'k' }), /NUMA_BASE_URL is required/);
    assert.throws(() => loadConfig({ NUMA_BASE_URL: 'numa', NUMA_API_KEY: 'k' }), /full URL/);
    assert.throws(() => loadConfig({ NUMA_BASE_URL: 'http://localhost:3000' }), /NUMA_API_KEY is required/);
    assert.deepEqual(loadConfig({ NUMA_BASE_URL: 'https://chat.example.com/', NUMA_API_KEY: 'k' }), {
      baseUrl: 'https://chat.example.com',
      apiKey: 'k',
    });
  });
});
