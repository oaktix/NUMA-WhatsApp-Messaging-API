export interface NumaClientConfig {
  baseUrl: string;
  apiKey: string;
  fetchFn?: typeof fetch;
}

export class NumaMcpClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly fetchFn: typeof fetch;

  constructor(config: NumaClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/$/, '');
    this.apiKey = config.apiKey;
    this.fetchFn = config.fetchFn ?? fetch;
  }

  private async request<T>(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    body?: Record<string, unknown>,
    requiresAuth = true,
  ): Promise<T> {
    if (requiresAuth && !this.apiKey) {
      throw new Error('NUMA_API_KEY is required for authenticated Numa endpoints.');
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (requiresAuth) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }

    const res = await this.fetchFn(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });

    const data = (await res.json()) as T & { error?: string; message?: string };
    if (!res.ok) {
      throw new Error(
        `Numa API ${res.status} (${data.error ?? 'error'}): ${data.message ?? res.statusText}`,
      );
    }
    return data;
  }

  health() {
    return this.request<Record<string, unknown>>('GET', '/api/v1/health', undefined, false);
  }

  listSenders() {
    return this.request<Record<string, unknown>>('GET', '/api/v1/senders');
  }

  getSender(senderId: string) {
    return this.request<Record<string, unknown>>('GET', `/api/v1/senders/${encodeURIComponent(senderId)}`);
  }

  sendMessage(params: {
    sender_id: string;
    to?: string;
    type?: 'text' | 'image' | 'video' | 'audio' | 'document' | 'location' | 'contact';
    text?: string;
    media_url?: string;
    caption?: string;
    file_name?: string;
    voice?: boolean;
    location?: { latitude: number; longitude: number; name?: string; address?: string };
    contact?: { name: string; phone_number: string };
    reply_to_message_id?: string;
    idempotency_key?: string;
    metadata?: Record<string, unknown>;
  }) {
    const msgType = params.type ?? 'text';
    return this.request<Record<string, unknown>>('POST', '/api/v1/messages', {
      sender_id: params.sender_id,
      ...(params.to ? { to: params.to } : {}),
      type: msgType,
      ...(params.text ? { text: params.text } : {}),
      ...(params.media_url ? { media_url: params.media_url } : {}),
      ...(params.caption ? { caption: params.caption } : {}),
      ...(params.file_name ? { file_name: params.file_name } : {}),
      ...(params.voice ? { voice: true } : {}),
      ...(params.location ? { location: params.location } : {}),
      ...(params.contact ? { contact: params.contact } : {}),
      ...(params.reply_to_message_id ? { reply_to_message_id: params.reply_to_message_id } : {}),
      ...(params.idempotency_key ? { idempotency_key: params.idempotency_key } : {}),
      ...(params.metadata ? { metadata: params.metadata } : {}),
    });
  }

  listMessages(
    limit = 20,
    offset = 0,
    filters: { direction?: 'inbound' | 'outbound'; sender_id?: string } = {},
  ) {
    const query = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (filters.direction) query.set('direction', filters.direction);
    if (filters.sender_id) query.set('sender_id', filters.sender_id);
    return this.request<Record<string, unknown>>('GET', `/api/v1/messages?${query}`);
  }

  getMessage(messageId: string) {
    return this.request<Record<string, unknown>>(
      'GET',
      `/api/v1/messages/${encodeURIComponent(messageId)}`,
    );
  }

  editMessage(messageId: string, text: string) {
    const path = `/api/v1/messages/${encodeURIComponent(messageId)}`;
    return this.request<Record<string, unknown>>('PATCH', path, { text });
  }

  deleteMessage(messageId: string) {
    const path = `/api/v1/messages/${encodeURIComponent(messageId)}`;
    return this.request<Record<string, unknown>>('DELETE', path);
  }

  listGroups(senderId: string) {
    const path = `/api/v1/senders/${encodeURIComponent(senderId)}/groups`;
    return this.request<Record<string, unknown>>('GET', path);
  }

  react(messageId: string, emoji?: string) {
    const path = `/api/v1/messages/${encodeURIComponent(messageId)}/reaction`;
    return emoji
      ? this.request<Record<string, unknown>>('POST', path, { emoji })
      : this.request<Record<string, unknown>>('DELETE', path);
  }
}
