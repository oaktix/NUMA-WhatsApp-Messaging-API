import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import type { HealthMonitor } from './modules/health-monitor.js';
import type { MessageUpdates } from './modules/message-updates.js';
import type { WhatsAppProvider } from '@numa/transport';
import type { SessionManager } from './modules/session-manager.js';

export interface WorkerServerOptions {
  port: number;
  internalSecret: string;
  healthMonitor: HealthMonitor;
  sessionManager: SessionManager;
  messageUpdates: MessageUpdates;
  provider: WhatsAppProvider;
  onWake: () => void;
}

export function isAuthorizedInternalRequest(
  headers: http.IncomingHttpHeaders,
  expectedSecret: string,
): boolean {
  const headerVal =
    (headers['x-numa-internal-secret'] as string | undefined) ??
    headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!headerVal || !expectedSecret) return false;
  const a = Buffer.from(headerVal, 'utf8');
  const b = Buffer.from(expectedSecret, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

async function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

export function createWorkerServer(options: WorkerServerOptions): http.Server {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const method = req.method ?? 'GET';

    const sendJson = (status: number, body: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    // Unauthenticated liveness probe for Render platform healthCheckPath
    if (method === 'GET' && url.pathname === '/healthz') {
      sendJson(200, { status: 'ok' });
      return;
    }

    if (!isAuthorizedInternalRequest(req.headers, options.internalSecret)) {
      sendJson(401, { error: 'unauthorized' });
      return;
    }

    try {
      if (method === 'GET' && url.pathname === '/health') {
        sendJson(200, options.healthMonitor.getSnapshot());
        return;
      }

      if (method === 'GET' && url.pathname === '/ready') {
        const ready = options.healthMonitor.isReady();
        sendJson(ready ? 200 : 503, { ready });
        return;
      }

      if (method === 'POST' && url.pathname === '/internal/wake') {
        options.onWake();
        sendJson(200, { woken: true });
        return;
      }

      if (method === 'POST' && url.pathname === '/internal/senders/connect') {
        const body = await readJsonBody(req);
        const senderId = body.sender_id as string | undefined;
        if (!senderId) {
          sendJson(400, { error: 'missing_sender_id' });
          return;
        }
        await options.sessionManager.connectSender(senderId);
        sendJson(200, { connected_initiated: true, sender_id: senderId });
        return;
      }

      if (method === 'POST' && url.pathname === '/internal/reactions') {
        const body = await readJsonBody(req);
        if (typeof body.message_id !== 'string') {
          sendJson(400, { error: 'missing_message_id' });
          return;
        }
        const emoji = typeof body.emoji === 'string' && body.emoji ? body.emoji : null;
        const { status, ...result } = await options.messageUpdates.react(body.message_id, emoji);
        sendJson(status, result);
        return;
      }

      if (method === 'POST' && /^\/internal\/messages\/(edit|delete)$/.test(url.pathname)) {
        const body = await readJsonBody(req);
        const isEdit = url.pathname.endsWith('/edit');
        if (typeof body.message_id !== 'string' || (isEdit && typeof body.text !== 'string')) {
          sendJson(400, { error: 'invalid_request' });
          return;
        }
        const { status, ...result } = isEdit
          ? await options.messageUpdates.edit(body.message_id, body.text as string)
          : await options.messageUpdates.remove(body.message_id);
        sendJson(status, result);
        return;
      }

      const senderMatch = url.pathname.match(/^\/internal\/senders\/([^/]+)\/(groups|pairing-code)$/);
      if (senderMatch) {
        const [, senderId, action] = senderMatch;
        const connected = options.provider.getConnectionStatus(senderId) === 'connected';
        if (method === 'GET' && action === 'groups') {
          if (!connected) {
            sendJson(409, { error: 'sender_disconnected', message: 'Sender is not connected.' });
            return;
          }
          sendJson(200, { groups: await options.provider.listGroups(senderId) });
          return;
        }
        if (method === 'POST' && action === 'pairing-code') {
          if (connected) {
            sendJson(409, { error: 'already_linked', message: 'This number is already linked.' });
            return;
          }
          const body = await readJsonBody(req);
          const code = await options.sessionManager.requestPairingCode(
            senderId,
            String(body.phone_number ?? ''),
          );
          sendJson(200, { code });
          return;
        }
      }

      const disconnectMatch = url.pathname.match(/^\/internal\/senders\/([^/]+)\/disconnect$/);
      if (method === 'POST' && disconnectMatch) {
        const senderId = disconnectMatch[1];
        await options.sessionManager.disconnectSender(senderId);
        sendJson(200, { disconnected: true, sender_id: senderId });
        return;
      }

      sendJson(404, { error: 'not_found' });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      sendJson(500, { error: 'internal_error', message });
    }
  });
}
