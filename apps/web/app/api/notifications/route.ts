import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '../../../src/lib/supabase/server';
import {
  getNotificationPreferences,
  getNotifications,
  markNotificationsRead,
  updateNotificationPreferences,
  type NotificationPreferences,
} from '../../../src/server/database';

export async function GET() {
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
          message: 'Sign in to view notifications.',
        },
      },
      { status: 401 },
    );
  }
  const [notifications, preferences] = await Promise.all([
    getNotifications(user.id),
    getNotificationPreferences(user.id),
  ]);
  return NextResponse.json({ notifications, preferences });
}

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
          message: 'Sign in to update notification preferences.',
        },
      },
      { status: 401 },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        error: {
          code: 'INVALID_INPUT',
          message: 'A valid JSON body is required.',
        },
      },
      { status: 400 },
    );
  }
  if (body.readAll === true) {
    await markNotificationsRead(user.id);
  }

  if (body.preferences) {
    const value = body.preferences as Record<string, unknown>;
    const keys = [
      'inApp',
      'email',
      'push',
      'offers',
      'messages',
      'swaps',
      'transactions',
    ] as const;
    if (!keys.every((key) => typeof value[key] === 'boolean')) {
      return NextResponse.json(
        {
          error: {
            code: 'INVALID_INPUT',
            message: 'Notification preferences must be booleans.',
          },
        },
        { status: 400 },
      );
    }
    const preferences: NotificationPreferences = {
      inApp: value.inApp as boolean,
      email: value.email as boolean,
      push: value.push as boolean,
      offers: value.offers as boolean,
      messages: value.messages as boolean,
      swaps: value.swaps as boolean,
      transactions: value.transactions as boolean,
      expoPushToken:
        typeof value.expoPushToken === 'string' ? value.expoPushToken : null,
    };
    await updateNotificationPreferences(user.id, preferences);
  }
  return NextResponse.json({ ok: true });
}
