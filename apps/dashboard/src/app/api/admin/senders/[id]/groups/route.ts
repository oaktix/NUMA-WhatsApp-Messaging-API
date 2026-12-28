import { NextResponse } from 'next/server';
import { requireAdminUser } from '@/lib/admin-auth';
import { adminErrorResponse } from '@/lib/admin-response';
import { isLocalDemoMode } from '@/lib/demo-mode';
import { listGroups } from '@/lib/worker-actions';

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdminUser(request);
    const { id } = await context.params;
    if (isLocalDemoMode()) {
      return NextResponse.json({
        groups: [{ id: '120363000000000000@g.us', name: 'Demo group', participants: 12 }],
      });
    }
    return NextResponse.json(await listGroups(id));
  } catch (err) {
    return adminErrorResponse(err);
  }
}
