// ============================================================================
// FILE: White-Caves-Server/server/__tests__/selectHealthyDispatchSim.test.ts
// AEGIS V6.0 | Vitest Unit Suite: GST Curfew Boundaries, Quota Failover & Ghost Rejection
// ============================================================================

import { describe, it, expect } from 'vitest';
import {
  isWithinDubaiDispatchCurfew,
  selectHealthyDispatchSim,
  type DispatchCandidateSim,
} from '../services/whatsapp/selectHealthyDispatchSim.fp';

const makeSim = (overrides: Partial<DispatchCandidateSim> = {}): DispatchCandidateSim => ({
  phoneDigits: '971501112233',
  phoneNumber: '+971501112233',
  role: 'AGENT',
  status: 'READY',
  deviceLinked: true,
  threeWayVerified: true,
  healthScore: 95,
  dailySentCount: 10,
  dailyQuotaLimit: 100,
  cooldownUntil: null,
  lastDispatchedAt: null,
  ...overrides,
});

describe('selectHealthyDispatchSim.fp (Dubai GST Curfew & Fleet Map)', () => {
  it('enforces exact 08:00–20:00 Asia/Dubai (UTC+4) curfew boundaries', () => {
    expect(isWithinDubaiDispatchCurfew(new Date('2026-12-21T03:59:00Z'))).toBe(false);
    expect(isWithinDubaiDispatchCurfew(new Date('2026-12-21T04:00:00Z'))).toBe(true);
    expect(isWithinDubaiDispatchCurfew(new Date('2026-12-21T15:59:00Z'))).toBe(true);
    expect(isWithinDubaiDispatchCurfew(new Date('2026-12-21T16:00:00Z'))).toBe(false);
  });

  it('allows inbound replies outside curfew when bypassCurfewForInboundReply is true', () => {
    const fleet = new Map<string, DispatchCandidateSim>([['971501112233', makeSim()]]);
    const blocked = selectHealthyDispatchSim(fleet, {
      now: new Date('2026-12-21T17:30:00Z'),
    });
    expect(blocked.allowed).toBe(false);

    const allowed = selectHealthyDispatchSim(fleet, {
      now: new Date('2026-12-21T17:30:00Z'),
      bypassCurfewForInboundReply: true,
    });
    expect(allowed.allowed).toBe(true);
    expect(allowed.selectedSim?.phoneDigits).toBe('971501112233');
  });

  it('rejects 00000 ghost rows, unverified SIMs, cooldown SIMs, and exhausted quotas', () => {
    const validTime = new Date('2026-12-21T08:00:00Z');
    const fleet = new Map<string, DispatchCandidateSim>([
      ['971500000000', makeSim({ phoneDigits: '971500000000', phoneNumber: '+971500000000' })],
      ['971501112244', makeSim({ phoneDigits: '971501112244', phoneNumber: '+971501112244', threeWayVerified: false })],
      ['971501112255', makeSim({ phoneDigits: '971501112255', phoneNumber: '+971501112255', dailySentCount: 100, dailyQuotaLimit: 100 })],
      [
        '971501112266',
        makeSim({
          phoneDigits: '971501112266',
          phoneNumber: '+971501112266',
          cooldownUntil: new Date('2026-12-21T09:00:00Z').toISOString(),
        }),
      ],
      ['971505760056', makeSim({ phoneDigits: '971505760056', phoneNumber: '+971505760056', role: 'MASTER' })],
    ]);

    const res = selectHealthyDispatchSim(fleet, { now: validTime });
    expect(res.allowed).toBe(true);
    expect(res.selectedSim?.phoneDigits).toBe('971505760056');
  });

  it('balances load across AGENT SIMs before falling back to MASTER', () => {
    const validTime = new Date('2026-12-21T08:00:00Z');
    const fleet = new Map<string, DispatchCandidateSim>([
      ['971505760056', makeSim({ phoneDigits: '971505760056', phoneNumber: '+971505760056', role: 'MASTER', dailySentCount: 0 })],
      ['971501112277', makeSim({ phoneDigits: '971501112277', phoneNumber: '+971501112277', role: 'AGENT', dailySentCount: 60 })],
      ['971501112288', makeSim({ phoneDigits: '971501112288', phoneNumber: '+971501112288', role: 'AGENT', dailySentCount: 5 })],
    ]);

    const res = selectHealthyDispatchSim(fleet, { now: validTime });
    expect(res.allowed).toBe(true);
    expect(res.selectedSim?.phoneDigits).toBe('971501112288');
  });
});
