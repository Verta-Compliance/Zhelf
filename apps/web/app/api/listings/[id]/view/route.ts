import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '../../../../../src/lib/supabase/server';
import {
  ensureUserProfile,
  recordListingView,
} from '../../../../../src/server/database';

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user)
    return NextResponse.json(
      { error: { code: 'AUTH_REQUIRED', message: 'Sign in required.' } },
      { status: 401 },
    );
  await ensureUserProfile({
    id: user.id,
    email: user.email,
    name:
      typeof user.user_metadata.full_name === 'string'
        ? user.user_metadata.full_name
        : null,
  });
  await recordListingView((await params).id, user.id);
  return NextResponse.json({ ok: true });
}
