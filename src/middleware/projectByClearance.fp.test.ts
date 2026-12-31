import { describe, expect, it } from 'vitest';
import {
  buildOwnershipWhereClause,
  isVerifiedManagingDirector,
  projectByClearance,
  resolveClearanceTier,
  TIER_2_FORBIDDEN_PUBLIC_FIELDS,
} from './projectByClearance.fp.js';

const SAMPLE_PROPERTY = {
  id: 'prop-101',
  clusterName: 'Vardon',
  community: 'DAMAC Hills 2',
  bedrooms: 3,
  bathrooms: 4,
  areaSqFt: 1850,
  askingPrice: 1650000,
  trakheesiPermitNo: 'TRK-99881',
  publicPhotos: ['/img/1.jpg'],
  doorNumber: 'V-104',
  plotNumber: 'PLT-22',
  sdNumber: 'SD-88',
  municipalityNo: 'MUN-44',
  dewaPremiseNo: 'DEWA-99102',
  ownerName: 'Private Owner',
  ownerPhone: '+971500000000',
  ownerEmail: 'owner@example.com',
  commissionSplit: '60/40',
};

describe('projectByClearance.fp (AEG-043-P & AEG-051)', () => {
  it('1. PUBLIC tier strips all TIER_2 forbidden fields', () => {
    const dto = projectByClearance(SAMPLE_PROPERTY, 'PUBLIC');
    expect(dto.clusterName).toBe('Vardon');
    expect(dto.trakheesiPermitNo).toBe('TRK-99881');
    for (const forbidden of TIER_2_FORBIDDEN_PUBLIC_FIELDS) {
      expect(dto).not.toHaveProperty(forbidden);
    }
  });

  it('2. INTERNAL_SCOPED unlocks TIER_2 fields but still strips commissionSplit', () => {
    const dto = projectByClearance(SAMPLE_PROPERTY, 'INTERNAL_SCOPED');
    expect(dto.doorNumber).toBe('V-104');
    expect(dto.dewaPremiseNo).toBe('DEWA-99102');
    expect(dto).not.toHaveProperty('commissionSplit');
  });

  it('3. CONFIDENTIAL_MD requires both MD/MANAGING_DIRECTOR role and allowlisted userId', () => {
    expect(
      isVerifiedManagingDirector({ userId: 'md-01', role: 'MANAGING_DIRECTOR' }),
    ).toBe(true);
    expect(
      isVerifiedManagingDirector({ userId: 'jerry-01', role: 'MANAGING_DIRECTOR' }),
    ).toBe(false);
    expect(
      isVerifiedManagingDirector({ userId: 'md-01', role: 'CAPTAIN' }),
    ).toBe(false);
    expect(
      resolveClearanceTier({ userId: 'jerry-01', role: 'CAPTAIN' }, false),
    ).toBe('INTERNAL_MASKED');
  });

  it('4. buildOwnershipWhereClause enforces strict IDOR scoping per role', () => {
    expect(buildOwnershipWhereClause({ userId: 'jerry-01', role: 'CAPTAIN' })).toEqual({
      captainId: 'jerry-01',
    });
    expect(buildOwnershipWhereClause({ userId: 'll-99', role: 'LANDLORD' })).toEqual({
      landlordId: 'll-99',
    });
    expect(buildOwnershipWhereClause({ userId: 'tn-12', role: 'TENANT' })).toEqual({
      tenantId: 'tn-12',
    });
    expect(buildOwnershipWhereClause({ userId: 'by-33', role: 'BUYER' })).toEqual({
      buyerId: 'by-33',
    });
    expect(buildOwnershipWhereClause({ userId: 'sl-44', role: 'SELLER' })).toEqual({
      sellerId: 'sl-44',
    });
    expect(buildOwnershipWhereClause({ userId: 'md-01', role: 'MANAGING_DIRECTOR' })).toEqual({});
  });
});
