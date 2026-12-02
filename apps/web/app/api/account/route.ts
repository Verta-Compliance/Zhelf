import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSupabaseServerClient } from '../../../src/lib/supabase/server';
import {
  deleteUserAccount,
  getUserAccountSettings,
  updateUserProfile,
} from '../../../src/server/database';

export async function PATCH(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    return NextResponse.json(
      {
        error: {
          code: 'AUTH_REQUIRED',
          message: 'Sign in to update account settings.',
        },
      },
      { status: 401 },
    );
  }
  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const updated = await updateUserProfile({
    userId: user.id,
    name: typeof body?.name === 'string' ? body.name : '',
    avatar: typeof body?.avatar === 'string' ? body.avatar : '',
    location: typeof body?.location === 'string' ? body.location : '',
    bio: typeof body?.bio === 'string' ? body.bio : '',
    countryCode:
      typeof body?.countryCode === 'string' ? body.countryCode : null,
    preferredCurrency:
      typeof body?.preferredCurrency === 'string'
        ? body.preferredCurrency
        : 'USD',
  });
  return updated
    ? NextResponse.json({ ok: true })
    : NextResponse.json(
        {
          error: {
            code: 'INVALID_INPUT',
            message: 'Check profile fields and country/currency codes.',
          },
        },
        { status: 400 },
      );
}

export async function DELETE() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    return NextResponse.json(
      {
        error: {
          code: 'AUTH_REQUIRED',
          message: 'Sign in to delete the account.',
        },
      },
      { status: 401 },
    );
  }
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!serviceKey || !supabaseUrl) {
    return NextResponse.json(
      {
        error: {
          code: 'DELETE_UNAVAILABLE',
          message: 'Account deletion is not configured.',
        },
      },
      { status: 503 },
    );
  }
  if (!(await getUserAccountSettings(user.id))) {
    return NextResponse.json(
      {
        error: {
          code: 'NOT_FOUND',
          message: 'Account not found or already deleted.',
        },
      },
      { status: 404 },
    );
  }
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
  if (deleteError) {
    return NextResponse.json(
      {
        error: {
          code: 'DELETE_FAILED',
          message: 'The authentication account could not be deleted.',
        },
      },
      { status: 502 },
    );
  }
  const deleted = await deleteUserAccount(user.id);
  if (!deleted) {
    return NextResponse.json(
      {
        error: {
          code: 'NOT_FOUND',
          message: 'Account not found or already deleted.',
        },
      },
      { status: 404 },
    );
  }
  await supabase.auth.signOut();
  return NextResponse.json({ ok: true });
}
