/**
 * Compound MongoDB Indexes for Property Inventory (Fix 51)
 */
export interface CompoundIndexSpec {
  name: string;
  key: Record<string, 1 | -1>;
  background?: boolean;
}

export const PROPERTY_COMPOUND_INDEXES: readonly CompoundIndexSpec[] = [
  {
    name: 'idx_property_search_compound',
    key: {
      community: 1,
      cluster: 1,
      status: 1,
      annualRentAed: 1,
      bedrooms: 1,
    },
    background: true,
  },
  {
    name: 'idx_property_trakheesi_expiry_status',
    key: {
      trakheesiExpiryDate: 1,
      status: 1,
    },
    background: true,
  },
];

export interface IndexableCollection {
  createIndex(
    key: Record<string, 1 | -1>,
    options?: { name?: string; background?: boolean }
  ): Promise<string>;
}

export async function ensurePropertyIndexes(collection: IndexableCollection): Promise<string[]> {
  const created: string[] = [];
  for (const spec of PROPERTY_COMPOUND_INDEXES) {
    const name = await collection.createIndex(spec.key, {
      name: spec.name,
      background: spec.background ?? true,
    });
    created.push(name);
  }
  return created;
}
