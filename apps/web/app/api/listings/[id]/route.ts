import { NextResponse } from 'next/server';
import {
  getActiveCategories,
  getListing,
  updateListing,
  updateListingStatus,
} from '../../../../src/server/database';
import { createSupabaseServerClient } from '../../../../src/lib/supabase/server';
import { deleteListing } from '../../../../src/server/database';
import { parseListingInput } from '../../../../src/server/listing-input';
import { syncListingsToSearch } from '../../../../src/server/search-sync';

function getOwnedStoragePath(imageUrl: string, userId: string): string | null {
  try {
    const pathPrefix = '/storage/v1/object/public/listing-images/';
    const pathname = new URL(imageUrl).pathname;

    if (!pathname.startsWith(pathPrefix)) {
      return null;
    }

    const path = decodeURIComponent(pathname.slice(pathPrefix.length));
    return path.startsWith(`${userId}/`) ? path : null;
  } catch {
    return null;
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const listing = await getListing(id, user?.id);
  if (
    !listing ||
    (listing.status === 'Inactive' && user?.id !== listing.seller.id)
  ) {
    return NextResponse.json(
      { error: { code: 'NOT_FOUND', message: 'Listing not found.' } },
      { status: 404 },
    );
  }

  return NextResponse.json({ listing, seller: listing.seller });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      {
        error: {
          code: 'AUTH_REQUIRED',
          message: 'Sign in to edit this listing.',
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
          message: 'A valid JSON request body is required.',
        },
      },
      { status: 400 },
    );
  }

  if (body.action === 'Deactivate' || body.action === 'Reactivate') {
    const status = body.action === 'Deactivate' ? 'Inactive' : 'Available';
    const { id } = await params;
    const updated = await updateListingStatus(id, user.id, status);
    if (!updated) {
      return NextResponse.json(
        { error: { code: 'NOT_FOUND', message: 'Owned listing not found.' } },
        { status: 404 },
      );
    }
    await syncListingsToSearch([id]);
    return NextResponse.json({ id, status });
  }

  const input = parseListingInput(body);
  if (!input) {
    return NextResponse.json(
      {
        error: {
          code: 'INVALID_INPUT',
          message:
            'Check the title, category, price, images, and swap details.',
        },
      },
      { status: 400 },
    );
  }

  const { id } = await params;
  const existing = await getListing(id);
  if (
    !(await getActiveCategories()).includes(input.category) &&
    existing?.category !== input.category
  ) {
    return NextResponse.json(
      {
        error: {
          code: 'INVALID_CATEGORY',
          message: 'Choose an available category.',
        },
      },
      { status: 400 },
    );
  }
  const updated = await updateListing(id, user.id, input);

  if (!updated) {
    return NextResponse.json(
      { error: { code: 'NOT_FOUND', message: 'Listing not found.' } },
      { status: 404 },
    );
  }

  return NextResponse.json({ id });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      {
        error: {
          code: 'AUTH_REQUIRED',
          message: 'Sign in to delete this listing.',
        },
      },
      { status: 401 },
    );
  }

  const { id } = await params;
  const listing = await getListing(id);

  if (!listing || listing.seller.id !== user.id) {
    return NextResponse.json(
      { error: { code: 'NOT_FOUND', message: 'Listing not found.' } },
      { status: 404 },
    );
  }

  const imagePaths = listing.images
    .map((imageUrl) => getOwnedStoragePath(imageUrl, user.id))
    .filter((path): path is string => path !== null);

  if (imagePaths.length) {
    const { error: storageError } = await supabase.storage
      .from('listing-images')
      .remove(imagePaths);

    if (storageError) {
      return NextResponse.json(
        {
          error: {
            code: 'STORAGE_CLEANUP_FAILED',
            message:
              'Listing photos could not be removed. The listing was kept.',
          },
        },
        { status: 502 },
      );
    }
  }

  const deleted = await deleteListing(id, user.id);

  if (!deleted) {
    return NextResponse.json(
      { error: { code: 'NOT_FOUND', message: 'Listing not found.' } },
      { status: 404 },
    );
  }

  return NextResponse.json({ id });
}
