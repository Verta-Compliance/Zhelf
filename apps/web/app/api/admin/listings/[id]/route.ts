import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '../../../../../src/lib/supabase/server';
import { removeListingByModerator } from '../../../../../src/server/database';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) {
    return NextResponse.json({ error: { code: 'AUTH_REQUIRED', message: 'Sign in to manage listings.' } }, { status: 401 });
  }
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (typeof body?.removed !== 'boolean') {
    return NextResponse.json({ error: { code: 'INVALID_INPUT', message: 'Removed must be a boolean.' } }, { status: 400 });
  }
  const { id } = await params;
  const updated = await removeListingByModerator(user.id, id, body.removed);
  return updated
    ? NextResponse.json({ id, removed: body.removed })
    : NextResponse.json({ error: { code: 'FORBIDDEN', message: 'Moderator access or listing unavailable.' } }, { status: 403 });
}
