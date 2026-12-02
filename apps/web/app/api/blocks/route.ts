import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '../../../src/lib/supabase/server';
import { blockUser, unblockUser } from '../../../src/server/database';

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) {
    return NextResponse.json({ error: { code: 'AUTH_REQUIRED', message: 'Sign in to block a user.' } }, { status: 401 });
  }
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const blockedId = typeof body?.blockedId === 'string' ? body.blockedId.trim() : '';
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
  if (!blockedId) {
    return NextResponse.json({ error: { code: 'INVALID_INPUT', message: 'A user is required.' } }, { status: 400 });
  }
  const blocked = await blockUser(user.id, blockedId, reason);
  return blocked
    ? NextResponse.json({ blockedId })
    : NextResponse.json({ error: { code: 'INVALID_BLOCK', message: 'This user cannot be blocked.' } }, { status: 400 });
}

export async function DELETE(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) {
    return NextResponse.json({ error: { code: 'AUTH_REQUIRED', message: 'Sign in to unblock a user.' } }, { status: 401 });
  }
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const blockedId = typeof body?.blockedId === 'string' ? body.blockedId.trim() : '';
  if (!blockedId) {
    return NextResponse.json({ error: { code: 'INVALID_INPUT', message: 'A user is required.' } }, { status: 400 });
  }
  await unblockUser(user.id, blockedId);
  return NextResponse.json({ blockedId });
}
