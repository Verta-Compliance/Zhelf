import { describe, expect, it } from 'vitest';
import { parseListingInput } from './listing-input';

const listing = {
  title: 'Book',
  category: 'Books',
  tradeMode: 'Sell',
  price: 10,
};

describe('listing input', () => {
  it('accepts and deduplicates delivery preferences', () => {
    expect(
      parseListingInput({
        ...listing,
        deliveryMethods: ['Collection', 'Shipping', 'Collection'],
      })?.deliveryMethods,
    ).toEqual(['Collection', 'Shipping']);
  });
  it('rejects unknown delivery preferences', () => {
    expect(
      parseListingInput({ ...listing, deliveryMethods: ['Unverified'] }),
    ).toBeNull();
  });
  it('accepts listings without delivery preferences', () => {
    expect(parseListingInput(listing)?.deliveryMethods).toEqual([]);
  });
});
