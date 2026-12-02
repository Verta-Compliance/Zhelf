'use server';

import { revalidatePath } from 'next/cache';
import { createSupabaseServerClient } from '../../src/lib/supabase/server';
import {
  manageCategory,
  removeListingByModerator,
  reviewUserReport,
  setListingFeatured,
  suspendUser,
} from '../../src/server/database';

export async function updateUserSuspension(form: FormData) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) throw new Error('Authentication required.');
  const id = String(form.get('id') ?? '');
  const suspended = form.get('suspended');
  if (
    !id ||
    (suspended !== 'true' && suspended !== 'false') ||
    !(await suspendUser(user.id, id, suspended === 'true'))
  ) {
    throw new Error('User could not be updated.');
  }
  revalidatePath('/admin');
}

export async function updateListingRemoval(form: FormData) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) throw new Error('Authentication required.');
  const id = String(form.get('id') ?? '');
  const removed = form.get('removed');
  if (
    !id ||
    (removed !== 'true' && removed !== 'false') ||
    !(await removeListingByModerator(user.id, id, removed === 'true'))
  ) {
    throw new Error('Listing could not be updated.');
  }
  revalidatePath('/admin');
  revalidatePath('/');
}

export async function updateUserReport(form: FormData) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) throw new Error('Authentication required.');
  const id = String(form.get('id') ?? '');
  const status = form.get('status');
  if (
    !id ||
    (status !== 'Resolved' && status !== 'Dismissed') ||
    !(await reviewUserReport(user.id, id, status))
  )
    throw new Error('Report could not be updated.');
  revalidatePath('/admin');
}

export async function updateCategory(form: FormData) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) throw new Error('Authentication required.');
  const id = String(form.get('id') ?? '');
  const active = form.get('active');
  const name = String(form.get('name') ?? '');
  if (id && active !== 'true' && active !== 'false')
    throw new Error('Invalid category action.');
  if (
    !(await manageCategory(
      user.id,
      id ? { id, active: active === 'true' } : { name },
    ))
  )
    throw new Error('Category could not be updated.');
  revalidatePath('/admin');
  revalidatePath('/');
  revalidatePath('/sell');
}

export async function updateFeaturedListing(form: FormData) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) throw new Error('Authentication required.');
  const id = String(form.get('id') ?? '');
  const featured = form.get('featured');
  if (
    !id ||
    (featured !== 'true' && featured !== 'false') ||
    !(await setListingFeatured(user.id, id, featured === 'true'))
  )
    throw new Error('Featured listing could not be updated.');
  revalidatePath('/admin');
  revalidatePath('/');
}
