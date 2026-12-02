import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  signOut: vi.fn(),
  isRestrictedUser: vi.fn(),
}));
vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({
    auth: { getUser: mocks.getUser, signOut: mocks.signOut },
  }),
}));
vi.mock('./src/server/database', () => ({
  isRestrictedUser: mocks.isRestrictedUser,
}));
import { proxy } from './proxy';

describe('account restrictions', () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it('rejects restricted users on application APIs', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.test');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'test');
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'restricted' } } });
    mocks.isRestrictedUser.mockResolvedValue(true);
    const response = await proxy(
      new NextRequest('http://localhost/api/messages'),
    );
    expect(response.status).toBe(403);
    expect(mocks.isRestrictedUser).toHaveBeenCalledWith('restricted');
  });

  it('allows active users through', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.test');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'test');
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'active' } } });
    mocks.isRestrictedUser.mockResolvedValue(false);
    const response = await proxy(
      new NextRequest('http://localhost/api/messages'),
    );
    expect(response.status).toBe(200);
  });
});
