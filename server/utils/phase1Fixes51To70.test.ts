import { describe, it, expect } from 'vitest';
import { transitionUnitStatus } from './unitTransition.fp.js';
import { transitionEjariStatus } from './ejariLifecycle.fp.js';
import { evaluateHandoverChecklist } from './handoverChecklist.fp.js';
import { escalatePdcBounce } from './pdcBounceEscalation.fp.js';
import { computeLandlordStatement } from './landlordStatement.fp.js';
import { computeCommissionSplit } from './commissionSplit.fp.js';
import { deduplicateProperties } from './propertyDeduplicator.fp.js';
import { scrubPiiString } from '../middleware/piiLogScrubber.js';
import { TrakheesiAlertScheduler } from '../services/trakheesiAlert.scheduler.js';
import { LindaFollowUpScheduler } from '../services/lindaFollowUp.scheduler.js';

describe('Phase 1 (Fixes 51-70) — Dubai Leasing Ops & Hardening', () => {
  it('enforces optimistic concurrency on unit status transitions', () => {
    const ok = transitionUnitStatus({
      currentStatus: 'available',
      nextStatus: 'reserved',
      expectedVersion: 1,
      actualVersion: 1,
    });
    expect(ok).toEqual({ ok: true, status: 'reserved', version: 2 });

    const conflict = transitionUnitStatus({
      currentStatus: 'available',
      nextStatus: 'reserved',
      expectedVersion: 1,
      actualVersion: 2,
    });
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) expect(conflict.code).toBe(409);
  });

  it('validates Ejari lifecycle transitions', () => {
    const res = transitionEjariStatus(
      { status: 'submitted' },
      'registered',
      { ejariNumber: 'EJ-2026-001', nowIso: '2026-12-01T00:00:00Z' }
    );
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.state.ejariNumber).toBe('EJ-2026-001');
  });

  it('requires DH2 NOC & gate pass for DAMAC Hills 2 handover', () => {
    const check = evaluateHandoverChecklist({
      community: 'DAMAC Hills 2',
      dewaActivated: true,
      districtCoolingActivated: true,
      ejariRegistered: true,
      securityDepositCleared: true,
      dh2NocApproved: false,
      dh2GatePassIssued: false,
    });
    expect(check.isDamacHills2).toBe(true);
    expect(check.readyForKeyHandover).toBe(false);
    expect(check.missingItems).toContain('DH2_NOC_APPROVAL');
    expect(check.missingItems).toContain('DH2_GATE_PASS');
  });

  it('escalates PDC cheque bounce with 3-day grace and RERA fee', () => {
    const s1 = escalatePdcBounce(
      { chequeNumber: 'CHQ-1', amountAed: 25000, stage: 'bounced', bouncedAtIso: '2026-12-01T00:00:00Z', penaltyFeeAed: 0 },
      'start_grace',
      '2026-12-01T00:00:00Z'
    );
    expect(s1.stage).toBe('three_day_grace');
    const s2 = escalatePdcBounce(s1, 'file_rera', '2026-12-05T00:00:00Z');
    expect(s2.penaltyFeeAed).toBe(500);
  });

  it('computes landlord net yield & 5% UAE VAT statement', () => {
    const stmt = computeLandlordStatement({
      annualRentAed: 100000,
      managementFeePercent: 5,
      serviceChargesAed: 4000,
      maintenanceDeductionsAed: 1000,
      propertyValueAed: 1500000,
    });
    expect(stmt.managementFeeAed).toBe(5000);
    expect(stmt.vatOnFeeAed).toBe(250);
    expect(stmt.netPayoutAed).toBe(89750);
    expect(stmt.netYieldPercent).toBe(5.98);
  });

  it('computes co-broker Form I & internal commission splits', () => {
    const split = computeCommissionSplit({
      grossCommissionAed: 10000,
      coBrokerFormISharePercent: 50,
      internalAgentSharePercent: 60,
    });
    expect(split.coBrokerPayoutAed).toBe(5000);
    expect(split.agentPayoutAed).toBe(3000);
    expect(split.houseRetentionAed).toBe(2000);
  });

  it('deduplicates fuzzy property rows from Sheets', () => {
    const res = deduplicateProperties([
      { externalId: '1', community: 'DAMAC Hills 2', cluster: 'Vardon', bedrooms: 3, annualRentAed: 95000 },
      { externalId: '2', community: 'damac hills 2', cluster: 'VARDON', bedrooms: 3, annualRentAed: 95000 },
    ]);
    expect(res.unique).toHaveLength(1);
    expect(res.duplicates).toHaveLength(1);
  });

  it('scrubs PII from log strings', () => {
    const scrubbed = scrubPiiString('Lead +971505760056 email test@whitecaves.ae');
    expect(scrubbed).not.toContain('5760056');
    expect(scrubbed).not.toContain('test@whitecaves.ae');
  });

  it('evaluates 30d/14d/7d/1d Trakheesi alerts and 2h Linda follow-ups', () => {
    const trakheesi = new TrakheesiAlertScheduler().evaluateAlerts(
      [{ propertyId: 'p1', permitNumber: 'TRK-1', expiresAtIso: '2026-12-08T00:00:00Z', agentPhone: '+971500000001' }],
      new Date('2026-12-01T00:00:00Z')
    );
    expect(trakheesi[0]?.windowDays).toBe(7);

    const linda = new LindaFollowUpScheduler().collectDueFollowUps(
      [{ viewingId: 'v1', leadPhone: '+971500000002', leadName: 'Sara', propertyTitle: 'Vardon 3BR', completedAtIso: '2026-12-01T08:00:00Z', feedbackSent: false }],
      new Date('2026-12-01T10:30:00Z')
    );
    expect(linda).toHaveLength(1);
  });
});
