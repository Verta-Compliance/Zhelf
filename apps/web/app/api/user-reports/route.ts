import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '../../../src/lib/supabase/server';
import {
  createUserReport,
  ensureUserProfile,
} from '../../../src/server/database';

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user)
    return NextResponse.json(
      { error: { message: 'Sign in to report a user.' } },
      { status: 401 },
    );
  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const reportedUserId =
    typeof body?.reportedUserId === 'string' ? body.reportedUserId : '';
  const reason = typeof body?.reason === 'string' ? body.reason : '';
  const details = typeof body?.details === 'string' ? body.details : '';
  if (reportedUserId && reportedUserId !== user.id) {
    await ensureUserProfile({
      id: user.id,
      email: user.email,
      name:
        typeof user.user_metadata.full_name === 'string'
          ? user.user_metadata.full_name
          : null,
    });
  }
  if (
    !reportedUserId ||
    !(await createUserReport({
      reporterId: user.id,
      reportedUserId,
      reason,
      details,
    }))
  ) {
    return NextResponse.json(
      { error: { message: 'The report could not be submitted.' } },
      { status: 400 },
    );
  }
  return NextResponse.json({ ok: true }, { status: 201 });
}
