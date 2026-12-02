import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '../../../../src/lib/supabase/server';
import { markNotificationsRead } from '../../../../src/server/database';

export async function PATCH(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) {
    return NextResponse.json({ error: { code: 'AUTH_REQUIRED', message: 'Sign in to update notifications.' } }, { status: 401 });
  }
  const { id } = await params;
  const updated = await markNotificationsRead(user.id, id);
  return updated
    ? NextResponse.json({ id })
    : NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Notification not found.' } }, { status: 404 });
}
