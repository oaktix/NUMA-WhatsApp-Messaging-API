import { NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@numa/database';
import { NumaApiError } from '@numa/shared';
import { reactionEmojiSchema } from '@numa/validation';
import { apiErrorResponse, authenticateApiKey, consumeQuota } from '@/lib/api-auth';
import { readableMessagesFilter } from '@/lib/message-access';
import { sendReaction } from '@/lib/reactions';

type Context = { params: Promise<{ id: string }> };

async function react(request: Request, context: Context, emoji: string | null) {
  const auth = await authenticateApiKey(request);
  const { id } = await context.params;
  const { data: message, error } = await createSupabaseAdminClient()
    .from('messages')
    .select('id, sender_id')
    .eq('id', id)
    .or(readableMessagesFilter(auth))
    .maybeSingle();
  if (error) throw error;
  if (!message) throw new NumaApiError('invalid_payload', 404, 'Message not found.');
  // The key may have lost access to this number since it sent the message
  if (!auth.permittedSenderIds.includes(message.sender_id)) {
    throw new NumaApiError(
      'unauthorized_sender',
      403,
      'API key is not authorized to send via this sender_id.',
    );
  }
  await consumeQuota(auth);
  await sendReaction(message.id, emoji);
  return NextResponse.json({ success: true, message_id: message.id, emoji });
}

/** Adds or changes this number's reaction to a message. */
export async function POST(request: Request, context: Context) {
  try {
    const body = (await request.json().catch(() => null)) as { emoji?: unknown } | null;
    const emoji = reactionEmojiSchema.safeParse(body?.emoji);
    if (!emoji.success) {
      throw new NumaApiError('invalid_payload', 400, 'emoji must be a single emoji.');
    }
    return await react(request, context, emoji.data);
  } catch (err) {
    return apiErrorResponse(err);
  }
}

/** Removes this number's reaction. */
export async function DELETE(request: Request, context: Context) {
  try {
    return await react(request, context, null);
  } catch (err) {
    return apiErrorResponse(err);
  }
}
