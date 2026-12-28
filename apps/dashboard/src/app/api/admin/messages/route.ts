import { NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@numa/database';
import { NumaApiError } from '@numa/shared';
import { sendOutboundMessageSchema } from '@numa/validation';
import { extractErrorMessage, requireAdminUser } from '@/lib/admin-auth';
import { adminErrorResponse } from '@/lib/admin-response';
import { wakeWorkerBestEffort } from '@/lib/api-auth';
import { isLocalDemoMode } from '@/lib/demo-mode';
import { buildContent, prepareOutbound, resolveRecipient } from '@/lib/outbound';
import { withReactionList } from '@/lib/reactions';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  try {
    await requireAdminUser(request);
    const senderId = new URL(request.url).searchParams.get('sender_id');
    if (senderId && !UUID_REGEX.test(senderId)) {
      return NextResponse.json({ error: 'sender_id must be a valid UUID' }, { status: 400 });
    }

    if (isLocalDemoMode()) {
      const { getDemoStore } = await import('@/lib/local-demo-store');
      const messages = getDemoStore().messages.filter((m) => !senderId || m.sender_id === senderId);
      return NextResponse.json({ messages });
    }

    const db = createSupabaseAdminClient();
    let query = db
      .from('messages')
      .select(
        'id, sender_id, recipient, direction, message_type, status, error_code, error_message, external_message_id, content, reactions, edited_at, deleted_at, created_at',
      )
      .order('created_at', { ascending: false })
      .limit(500);
    if (senderId) query = query.eq('sender_id', senderId);
    const { data, error } = await query;
    if (error) throw error;

    // Strictly return only 1:1 chats and groups (filter out any legacy @newsletter or status@broadcast rows)
    const filtered = (data ?? []).filter((m) => {
      const r = String(m.recipient ?? '');
      return !r.includes('@newsletter') && !r.includes('@broadcast');
    });

    return NextResponse.json({ messages: filtered.map(withReactionList) });
  } catch (err) {
    const msg = extractErrorMessage(err);
    return NextResponse.json({ error: msg }, { status: msg === 'Unauthorized' ? 401 : 500 });
  }
}

const MEDIA_TYPES = ['image', 'video', 'audio', 'document'];

/** Accepts the API's field names, plus the camelCase names the dashboard has always sent. */
function parseBody(body: Record<string, unknown>) {
  const pick = (...names: string[]) => names.map((name) => body[name]).find((value) => value);
  const rawType = pick('type', 'mediaType') ?? 'text';
  const type = rawType === 'sticker' ? 'image' : rawType;
  const text = typeof body.text === 'string' ? body.text.trim() : undefined;
  const isMedia = MEDIA_TYPES.includes(String(type));
  return sendOutboundMessageSchema.safeParse({
    sender_id: body.sender_id,
    to: pick('to'),
    type,
    text: type === 'text' ? text : undefined,
    caption: isMedia ? (pick('caption') ?? (text || undefined)) : undefined,
    media_url: pick('media_url', 'mediaUrl'),
    mime_type: pick('mime_type', 'mimeType'),
    file_name: pick('file_name', 'fileName'),
    voice: type === 'audio' && body.voice === true ? true : undefined,
    location: body.location,
    contact: body.contact,
    reply_to_message_id: pick('reply_to_message_id'),
  });
}

export async function POST(request: Request) {
  try {
    await requireAdminUser(request);
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const parsed = parseBody(body ?? {});
    if (!parsed.success) {
      throw new NumaApiError(
        'invalid_payload',
        400,
        parsed.error.issues.map((issue) => issue.message).join('; '),
      );
    }
    const input = parsed.data;

    if (isLocalDemoMode()) {
      const { getDemoStore, sendLiveDemoMessage } = await import('@/lib/local-demo-store');
      const found = getDemoStore().messages.find((m) => m.id === input.reply_to_message_id);
      const target = found
        ? { ...found, external_message_id: found.external_message_id ?? null }
        : null;
      const to = input.reply_to_message_id ? resolveRecipient(input, target) : (input.to as string);
      const msg = await sendLiveDemoMessage(input.sender_id, to, '');
      msg.message_type = input.type;
      msg.content = buildContent(input, target);
      return NextResponse.json({ success: true, message: msg }, { status: 201 });
    }

    const db = createSupabaseAdminClient();
    const { recipient, content } = await prepareOutbound(db, input);
    const { data: enqueued, error } = await db.rpc('enqueue_outbound_message', {
      p_application_id: null,
      p_sender_id: input.sender_id,
      p_recipient: recipient,
      p_message_type: input.type,
      p_content: content,
      p_idempotency_key: null,
    });
    if (error || !enqueued?.[0]) {
      throw error ?? new Error('Failed to enqueue message.');
    }
    await wakeWorkerBestEffort();

    return NextResponse.json(
      { success: true, message_id: enqueued[0].message_id, status: enqueued[0].status },
      { status: 202 },
    );
  } catch (err) {
    return adminErrorResponse(err);
  }
}
