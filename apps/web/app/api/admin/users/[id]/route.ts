import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '../../../../../src/lib/supabase/server';
import { suspendUser } from '../../../../../src/server/database';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) {
    return NextResponse.json({ error: { code: 'AUTH_REQUIRED', message: 'Sign in to manage users.' } }, { status: 401 });
  }
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (typeof body?.suspended !== 'boolean') {
    return NextResponse.json({ error: { code: 'INVALID_INPUT', message: 'Suspended must be a boolean.' } }, { status: 400 });
  }
  const { id } = await params;
  const updated = await suspendUser(user.id, id, body.suspended);
  return updated
    ? NextResponse.json({ id, suspended: body.suspended })
    : NextResponse.json({ error: { code: 'FORBIDDEN', message: 'Moderator access or target account unavailable.' } }, { status: 403 });
}
