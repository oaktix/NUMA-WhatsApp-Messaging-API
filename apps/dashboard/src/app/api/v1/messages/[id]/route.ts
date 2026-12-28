import { NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@numa/database';
import { NumaApiError } from '@numa/shared';
import { editMessageSchema } from '@numa/validation';
import { apiErrorResponse, authenticateApiKey, consumeQuota } from '@/lib/api-auth';
import { readableMessagesFilter } from '@/lib/message-access';
import { withReactionList } from '@/lib/reactions';
import { deleteMessage, editMessage } from '@/lib/worker-actions';

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  try {
    const auth = await authenticateApiKey(request);
    const { id } = await context.params;
    const db = createSupabaseAdminClient();

    const { data, error } = await db
      .from('messages')
      .select('id, sender_id, recipient, direction, message_type, content, status, external_message_id, error_code, error_message, reactions, edited_at, deleted_at, created_at, updated_at')
      .eq('id', id)
      .or(readableMessagesFilter(auth))
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      throw new NumaApiError('invalid_payload', 404, 'Message not found.');
    }

    return NextResponse.json({ success: true, message: withReactionList(data) });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

/** Apps can only change messages they sent themselves, from a number they can still use. */
async function requireOwnMessage(request: Request, context: Context): Promise<string> {
  const auth = await authenticateApiKey(request);
  const { id } = await context.params;
  const { data, error } = await createSupabaseAdminClient()
    .from('messages')
    .select('id, sender_id')
    .eq('id', id)
    .eq('application_id', auth.applicationId)
    .eq('direction', 'outbound')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new NumaApiError('invalid_payload', 404, 'Sent message not found.');
  if (!auth.permittedSenderIds.includes(data.sender_id)) {
    throw new NumaApiError(
      'unauthorized_sender',
      403,
      'API key is not authorized to send via this sender_id.',
    );
  }
  await consumeQuota(auth);
  return data.id;
}

/** Edits a sent text message. */
export async function PATCH(request: Request, context: Context) {
  try {
    const body = editMessageSchema.safeParse(await request.json().catch(() => null));
    if (!body.success) {
      throw new NumaApiError('invalid_payload', 400, 'text must be between 1 and 4096 characters.');
    }
    const id = await requireOwnMessage(request, context);
    await editMessage(id, body.data.text);
    return NextResponse.json({ success: true, message_id: id });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

/** Deletes a sent message for everyone in the chat. */
export async function DELETE(request: Request, context: Context) {
  try {
    const id = await requireOwnMessage(request, context);
    await deleteMessage(id);
    return NextResponse.json({ success: true, message_id: id });
  } catch (err) {
    return apiErrorResponse(err);
  }
}
