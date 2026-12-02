'use client';

import { useEffect } from 'react';

export default function ViewTracker({ listingId }: { listingId: string }) {
  useEffect(() => {
    void fetch(`/api/listings/${encodeURIComponent(listingId)}/view`, {
      method: 'POST',
    }).catch(() => undefined);
  }, [listingId]);
  return null;
}
