import { describe, it, expect } from 'vitest';
import {
  GorahaAkoyaPromotionService,
  type PromotionRequest,
} from './GorahaAkoyaPromotionService';
import {
  encodeClusterName,
  encodeStatusLabel,
  hydratePublicRentalView,
  PROPERTY_STATUS_DICTIONARY,
} from '../shared/metadata/akoyaPmsMetadata';

describe('GorahaAkoyaPromotionService & Akoya Metadata Codec', () => {
  it('correctly encodes cluster names into compact digital codes', () => {
    expect(encodeClusterName('Albizia')).toBe(101);
    expect(encodeClusterName('Aster')).toBe(104);
    expect(encodeClusterName('Zinnia')).toBe(125);
    expect(encodeClusterName('Camelia')).toBe(126);
    expect(encodeClusterName('JANUSIA @ AKOYA OXYGEN')).toBe(110);
  });

  it('correctly encodes status labels into 1-7 digital codes', () => {
    expect(encodeStatusLabel('Available for Rent')).toBe(1);
    expect(encodeStatusLabel('Looks Vacant')).toBe(2);
    expect(encodeStatusLabel('Occupied by owner')).toBe(3);
    expect(encodeStatusLabel('Rented')).toBe(4);
    expect(encodeStatusLabel('Sale as VOT')).toBe(5);
    expect(encodeStatusLabel('Vacant')).toBe(6);
    expect(encodeStatusLabel('Selling as Rented')).toBe(7);
  });

  it('promotes hot rental leads and hydrates public DTO while hiding private details', () => {
    const rawLead: PromotionRequest = {
      pNumber: '302851',
      clusterName: 'Aster',
      statusLabel: 'Available for Rent',
      layoutCode: 'R2-M',
      doorNumber: 'AST-104',
      plotNumber: 'PLOT-9981',
      sdNumber: 'SD-2024-88',
      municipalityNo: 'DM-1122',
      dewaPremiseNo: '298177210',
      actualAreaSqFt: 1881,
      askingRentAed: 120000,
      chequesCount: 4,
      ownerName: 'Rashid Al Maktoum',
      ownerPhone: '+971505760056',
    };

    const result = GorahaAkoyaPromotionService.promoteToHotInventory(rawLead);

    expect(result.success).toBe(true);
    expect(result.isHotInventory).toBe(true);
    expect(result.clusterName).toBe('Aster');
    expect(result.statusLabel).toBe('Available for Rent');
    expect(result.publicView).toBeDefined();

    // Verify public view privacy (no door, plot, SD, or DEWA number)
    expect(result.publicView?.pNumber).toBe('302851');
    expect(result.publicView?.clusterName).toBe('Aster');
    expect(result.publicView?.bedrooms).toBe(3);
    expect(result.publicView?.askingRentAed).toBe(120000);
    expect((result.publicView as any).doorNumber).toBeUndefined();
    expect((result.publicView as any).plotNumber).toBeUndefined();
    expect((result.publicView as any).dewaPremiseNo).toBeUndefined();
  });

  it('marks non-rentable status codes as hidden in public rental view', () => {
    const record = GorahaAkoyaPromotionService.normalizeRecord({
      pNumber: '302852',
      clusterName: 'Basswood',
      statusCode: 4, // Rented
      doorNumber: 'BW-22',
      actualAreaSqFt: 2100,
      ownerPhone: '+971500000000',
    });

    const publicView = hydratePublicRentalView(record);
    expect(publicView).toBeNull();
    expect(PROPERTY_STATUS_DICTIONARY[4].publicVisibility).toBe('HIDDEN');
  });
});
