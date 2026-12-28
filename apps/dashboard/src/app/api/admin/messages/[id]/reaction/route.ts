import { NextResponse } from 'next/server';
import { NumaApiError } from '@numa/shared';
import { reactionEmojiSchema } from '@numa/validation';
import { extractErrorMessage, requireAdminUser } from '@/lib/admin-auth';
import { isLocalDemoMode } from '@/lib/demo-mode';
import { sendReaction } from '@/lib/reactions';

/** Adds, changes or (with a null emoji) removes the reaction sent from this number. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdminUser(request);
    const { id } = await context.params;
    const body = (await request.json().catch(() => null)) as { emoji?: unknown } | null;
    const emoji = reactionEmojiSchema.nullable().safeParse(body?.emoji);
    if (!emoji.success) {
      return NextResponse.json({ error: 'emoji must be a single emoji or null' }, { status: 400 });
    }

    if (isLocalDemoMode()) {
      const { getDemoStore } = await import('@/lib/local-demo-store');
      const message = getDemoStore().messages.find((m) => m.id === id);
      if (!message) return NextResponse.json({ error: 'Message not found' }, { status: 404 });
      message.reactions = emoji.data ? [{ emoji: emoji.data, from_me: true }] : [];
      return NextResponse.json({ ok: true });
    }

    await sendReaction(id, emoji.data);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = extractErrorMessage(err);
    const status = err instanceof NumaApiError ? err.statusCode : msg === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
