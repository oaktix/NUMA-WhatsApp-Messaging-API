import { NextResponse } from 'next/server';
import { requireAdminUser } from '@/lib/admin-auth';
import { adminErrorResponse } from '@/lib/admin-response';
import { isLocalDemoMode } from '@/lib/demo-mode';
import { callWorker } from '@/lib/worker-actions';

/** Returns a code to type into WhatsApp, instead of scanning a QR code. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdminUser(request);
    const { id } = await context.params;
    const body = (await request.json().catch(() => null)) as { phone_number?: unknown } | null;
    const digits = String(body?.phone_number ?? '').replace(/[\s()+-]/g, '');
    if (!/^[1-9]\d{6,14}$/.test(digits)) {
      return NextResponse.json(
        { error: 'Enter the full phone number, starting with the country code' },
        { status: 400 },
      );
    }
    if (isLocalDemoMode()) return NextResponse.json({ code: 'DEMO1234' });

    const { code } = await callWorker<{ code: string }>(`/internal/senders/${id}/pairing-code`, {
      phone_number: digits,
    });
    return NextResponse.json({ code });
  } catch (err) {
    return adminErrorResponse(err);
  }
}
