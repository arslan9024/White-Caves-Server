import { describe, expect, it } from 'vitest';
import {
  canUnlockClosedPaid,
  computeWorkPackageRollup,
  shouldClawbackLeadToDiana,
  shouldPauseTrakheesiSyndication,
  shouldSpawnReraRenewal,
} from '../services/orchestrator/rupRollup.fp.js';

describe('AEGIS V6.0 RUP Roll-up & Lifecycle Guardrails', () => {
  it('rolls up 9/9 VERIFIED tasks to READY_FOR_REVIEW', () => {
    const tasks = Array.from({ length: 9 }, () => ({ status: 'VERIFIED' as const }));
    const res = computeWorkPackageRollup(tasks);
    expect(res.status).toBe('READY_FOR_REVIEW');
    expect(res.verifiedCount).toBe(9);
  });

  it('escalates immediately if any child task is FAILED', () => {
    const tasks = [
      ...Array.from({ length: 8 }, () => ({ status: 'VERIFIED' as const })),
      { status: 'FAILED' as const },
    ];
    const res = computeWorkPackageRollup(tasks);
    expect(res.status).toBe('ESCALATED');
    expect(res.verifiedCount).toBe(8);
  });

  it('locks CLOSED_PAID until PENDING_COLLECTION + VAT + paymentCleared', () => {
    expect(
      canUnlockClosedPaid({ masterStatus: 'OPEN', vatInvoiceIssued: true, paymentCleared: true }),
    ).toBe(false);
    expect(
      canUnlockClosedPaid({
        masterStatus: 'PENDING_COLLECTION',
        vatInvoiceIssued: false,
        paymentCleared: true,
      }),
    ).toBe(false);
    expect(
      canUnlockClosedPaid({
        masterStatus: 'PENDING_COLLECTION',
        vatInvoiceIssued: true,
        paymentCleared: true,
      }),
    ).toBe(true);
  });

  it('claws back SQL_QUALIFIED lead to Diana after 120 minutes with 0 touchpoints', () => {
    const qualifiedAt = new Date('2026-12-08T10:00:00Z');
    const before120 = new Date('2026-12-08T11:59:00Z');
    const at120 = new Date('2026-12-08T12:00:00Z');

    expect(
      shouldClawbackLeadToDiana({ qualifiedAt, now: before120, brokerTouchpoints: 0 }),
    ).toBe(false);
    expect(shouldClawbackLeadToDiana({ qualifiedAt, now: at120, brokerTouchpoints: 0 })).toBe(true);
    expect(shouldClawbackLeadToDiana({ qualifiedAt, now: at120, brokerTouchpoints: 1 })).toBe(false);
  });

  it('pauses Trakheesi syndication 48h before expiry and triggers RERA renewal at T-120d', () => {
    const now = new Date('2026-12-08T00:00:00Z');
    const permitIn24h = new Date('2026-12-09T00:00:00Z');
    const permitIn72h = new Date('2026-12-11T00:00:00Z');

    expect(shouldPauseTrakheesiSyndication(permitIn24h, now)).toBe(true);
    expect(shouldPauseTrakheesiSyndication(permitIn72h, now)).toBe(false);

    const ejariIn100d = new Date(now.getTime() + 100 * 24 * 60 * 60 * 1000);
    const ejariIn150d = new Date(now.getTime() + 150 * 24 * 60 * 60 * 1000);
    expect(shouldSpawnReraRenewal(ejariIn100d, now)).toBe(true);
    expect(shouldSpawnReraRenewal(ejariIn150d, now)).toBe(false);
  });
});
