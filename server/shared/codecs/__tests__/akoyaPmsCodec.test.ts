import { describe, it, expect } from 'vitest';
import {
  encodePropertyStatus,
  encodeProjectCluster,
  encodeLayout,
  encodeView,
  encodeResponseStatus,
  normalizePhoneE164,
  hydratePropertyForCrm,
  hydratePropertyForPublicWeb,
} from '../../../../shared/contracts/akoyaPmsCodec.fp.js';

describe('akoyaPmsCodec.fp (AEG-043)', () => {
  it('encodes known property statuses, projects, layouts, views, and response statuses to integers', () => {
    expect(encodePropertyStatus('Available for Rent')).toBe(1);
    expect(encodePropertyStatus('Rented')).toBe(4);
    expect(encodePropertyStatus('Unknown Custom Status')).toBe(0);

    expect(encodeProjectCluster('Camelia')).toBe(107);
    expect(encodeProjectCluster('vardon')).toBe(119);
    expect(encodeProjectCluster('NonExistentCluster')).toBe(0);

    expect(encodeLayout('R2-M')).toBe(4);
    expect(encodeLayout('V-3')).toBe(10);
    expect(encodeView('Golf Course View')).toBe(5);
    expect(encodeResponseStatus('Interested')).toBe(1);
  });

  it('normalizes UAE phone numbers to E.164', () => {
    expect(normalizePhoneE164('050 576 0056')).toBe('+971505760056');
    expect(normalizePhoneE164('+971505760056')).toBe('+971505760056');
    expect(normalizePhoneE164('123')).toBeNull();
  });

  it('hydrates CRM DTO with labels and strips all private fields in Public Web DTO (AEG-043-P)', () => {
    const raw = {
      id: 'prop-1',
      pNumber: 'P-1001',
      projectCode: 107,
      buildingName: 'Camelia Cluster',
      statusCode: 1,
      layoutCode: 4,
      viewCode: 6,
      annualRentAed: 120000,
      doorNumber: 'D-12',
      plotNumber: 'PLOT-999',
      sdNumber: 'SD-888',
      registrationNo: 'REG-777',
      municipalityNo: 'MUN-666',
      dewaPremiseNo: 'DEWA-555',
      dubaiRestOtp: 'OTP-1234',
      landlordId: 'landlord-1',
    };

    const crm = hydratePropertyForCrm(raw);
    expect(crm.statusLabel).toBe('Available for Rent');
    expect(crm.projectLabel).toBe('Camelia');
    expect(crm.layoutLabel).toBe('R2-M');
    expect(crm.bedrooms).toBe(3);
    expect(crm.doorNumber).toBe('D-12');

    const pub = hydratePropertyForPublicWeb(raw) as unknown as Record<string, unknown>;
    expect(pub.statusLabel).toBe('Available for Rent');
    expect(pub.projectLabel).toBe('Camelia');
    expect(pub.doorNumber).toBeUndefined();
    expect(pub.plotNumber).toBeUndefined();
    expect(pub.sdNumber).toBeUndefined();
    expect(pub.registrationNo).toBeUndefined();
    expect(pub.municipalityNo).toBeUndefined();
    expect(pub.dewaPremiseNo).toBeUndefined();
    expect(pub.dubaiRestOtp).toBeUndefined();
    expect(pub.landlordId).toBeUndefined();
  });
});
