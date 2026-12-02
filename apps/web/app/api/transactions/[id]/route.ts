import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '../../../../src/lib/supabase/server';
import {
  completeMarketplaceTransaction,
  getTransactionListingIds,
} from '../../../../src/server/database';
import { syncListingsToSearch } from '../../../../src/server/search-sync';

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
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
          message: 'Sign in to complete a transaction.',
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
  if (body.action !== 'Complete' && body.action !== 'Cancel') {
    return NextResponse.json(
      {
        error: {
          code: 'INVALID_INPUT',
          message: 'Action must be Complete or Cancel.',
        },
      },
      { status: 400 },
    );
  }

  const { id } = await params;
  const result = await completeMarketplaceTransaction(id, user.id, body.action);
  if (result) {
    await syncListingsToSearch(await getTransactionListingIds(id));
  }
  return result
    ? NextResponse.json({ id, state: result })
    : NextResponse.json(
        {
          error: {
            code: 'NOT_FOUND',
            message:
              'Transaction cannot be updated. Purchases require confirmed payment, and an active payment must be resolved before cancellation.',
          },
        },
        { status: 404 },
      );
}
