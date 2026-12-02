import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '../../../src/lib/supabase/server';
import { createDispute } from '../../../src/server/database';

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) {
    return NextResponse.json({ error: { code: 'AUTH_REQUIRED', message: 'Sign in to report a dispute.' } }, { status: 401 });
  }
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const transactionId = typeof body?.transactionId === 'string' ? body.transactionId.trim() : '';
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
  const details = typeof body?.details === 'string' ? body.details.trim() : '';
  if (!transactionId || !reason || details.length > 4000) {
    return NextResponse.json({ error: { code: 'INVALID_INPUT', message: 'Transaction, reason, and details are required.' } }, { status: 400 });
  }
  const id = await createDispute({ transactionId, reporterId: user.id, reason, details });
  return id
    ? NextResponse.json({ id }, { status: 201 })
    : NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Eligible transaction not found.' } }, { status: 404 });
}
