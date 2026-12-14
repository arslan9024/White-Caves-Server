import { describe, it, expect } from 'vitest';
import { runAuroraEulerGate } from '../../src/aicc-sanctum/council/aurora/aurora.bench';
import { chineseRemainder, optimizeViewingRoute } from '../../src/aicc-sanctum/council/aurora/aurora.algo.fp';
import { PropertyEntity } from './property/property.oop';
import { MaintenanceTicketAggregate } from './maintenance/maintenance.oop';
import { isWithinDubaiQuietHours } from '../services/orchestrator/morningBriefing.scheduler';

describe('Aurora Euler, PropertyEntity #vault & Maintenance', () => {
  it('passes AEG-EULER < 1000ms benchmark gate and CRT', () => {
    const res = runAuroraEulerGate(1000);
    expect(res.passed).toBe(true);
    expect(res.maxFlowResult).toBe(12);
    expect(chineseRemainder([2n, 3n, 2n], [3n, 5n, 7n])).toBe(23n);
    const route = optimizeViewingRoute([
      { id: 'A', lat: 25.0, lng: 55.2 },
      { id: 'B', lat: 25.1, lng: 55.3 },
      { id: 'C', lat: 25.05, lng: 55.25 },
    ]);
    expect(route).toHaveLength(3);
  });

  it('redacts #vault PII from PropertyEntity.toPublicDTO() and toJSON()', () => {
    const prop = new PropertyEntity(
      { propertyId: 'P-1', community: 'DH2', cluster: 'Vardon', bedrooms: 3, askingPriceAed: 1400000, status: 'AVAILABLE' },
      { doorNumber: '12', plotNumber: '99', sdNumber: 'SD-1', municipalityNo: 'M-1', dewaPremiseNo: 'D-1', landlordName: 'Ali', landlordPhone: '+971500000000' }
    );
    const json = JSON.stringify(prop);
    expect(json).not.toContain('doorNumber');
    expect(json).not.toContain('landlordPhone');
    expect(prop.getInternalVaultForAuthorizedActor('ADMIN').doorNumber).toBe('12');
  });

  it('routes maintenance < AED 500 to AUTO_DISPATCH and >= 500 to LANDLORD_APPROVAL_REQUIRED', () => {
    expect(new MaintenanceTicketAggregate('T-1', 350).snapshot.approvalMode).toBe('AUTO_DISPATCH');
    expect(new MaintenanceTicketAggregate('T-2', 500).snapshot.approvalMode).toBe('LANDLORD_APPROVAL_REQUIRED');
    expect(typeof isWithinDubaiQuietHours(new Date('2026-12-14T08:00:00Z'))).toBe('boolean');
  });
});
