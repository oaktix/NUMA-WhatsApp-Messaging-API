import { NextResponse } from 'next/server';
import { editMessageSchema } from '@numa/validation';
import { requireAdminUser } from '@/lib/admin-auth';
import { adminErrorResponse } from '@/lib/admin-response';
import { isLocalDemoMode } from '@/lib/demo-mode';
import { deleteMessage, editMessage } from '@/lib/worker-actions';

type Context = { params: Promise<{ id: string }> };

async function findDemoMessage(id: string) {
  const { getDemoStore } = await import('@/lib/local-demo-store');
  return getDemoStore().messages.find((m) => m.id === id);
}

export async function PATCH(request: Request, context: Context) {
  try {
    await requireAdminUser(request);
    const { id } = await context.params;
    const body = editMessageSchema.safeParse(await request.json().catch(() => null));
    if (!body.success) {
      return NextResponse.json(
        { error: 'Message text must be between 1 and 4096 characters' },
        { status: 400 },
      );
    }
    if (isLocalDemoMode()) {
      const message = await findDemoMessage(id);
      if (!message) return NextResponse.json({ error: 'Message not found' }, { status: 404 });
      message.content = { ...message.content, text: body.data.text };
      message.edited_at = new Date().toISOString();
      return NextResponse.json({ ok: true });
    }
    await editMessage(id, body.data.text);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return adminErrorResponse(err);
  }
}

export async function DELETE(request: Request, context: Context) {
  try {
    await requireAdminUser(request);
    const { id } = await context.params;
    if (isLocalDemoMode()) {
      const message = await findDemoMessage(id);
      if (!message) return NextResponse.json({ error: 'Message not found' }, { status: 404 });
      message.content = {};
      message.reactions = [];
      message.deleted_at = new Date().toISOString();
      return NextResponse.json({ ok: true });
    }
    await deleteMessage(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return adminErrorResponse(err);
  }
}
