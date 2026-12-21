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
  simId: 'sim-02-agent',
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
    const fleet = new Map<string, DispatchCandidateSim>([['sim-02-agent', makeSim()]]);
    const blocked = selectHealthyDispatchSim(fleet, {
      now: new Date('2026-12-21T17:30:00Z'),
    });
    expect(blocked.allowed).toBe(false);

    const allowed = selectHealthyDispatchSim(fleet, {
      now: new Date('2026-12-21T17:30:00Z'),
      bypassCurfewForInboundReply: true,
    });
    expect(allowed.allowed).toBe(true);
    expect(allowed.selectedSim?.simId).toBe('sim-02-agent');
  });

  it('rejects 00000 ghost rows, unverified SIMs, cooldown SIMs, and exhausted quotas', () => {
    const validTime = new Date('2026-12-21T08:00:00Z');
    const fleet = new Map<string, DispatchCandidateSim>([
      ['sim-00-ghost', makeSim({ simId: 'sim-00-ghost', phoneNumber: '+971500000000' })],
      ['sim-unverified', makeSim({ simId: 'sim-unverified', threeWayVerified: false })],
      ['sim-exhausted', makeSim({ simId: 'sim-exhausted', dailySentCount: 100, dailyQuotaLimit: 100 })],
      [
        'sim-cooldown',
        makeSim({
          simId: 'sim-cooldown',
          cooldownUntil: new Date('2026-12-21T09:00:00Z').toISOString(),
        }),
      ],
      ['sim-01-linda', makeSim({ simId: 'sim-01-linda', phoneNumber: '+971505760056', role: 'MASTER' })],
    ]);

    const res = selectHealthyDispatchSim(fleet, { now: validTime });
    expect(res.allowed).toBe(true);
    expect(res.selectedSim?.simId).toBe('sim-01-linda');
  });

  it('balances load across AGENT SIMs before falling back to MASTER', () => {
    const validTime = new Date('2026-12-21T08:00:00Z');
    const fleet = new Map<string, DispatchCandidateSim>([
      ['sim-master', makeSim({ simId: 'sim-master', role: 'MASTER', dailySentCount: 0 })],
      ['sim-agent-busy', makeSim({ simId: 'sim-agent-busy', role: 'AGENT', dailySentCount: 60 })],
      ['sim-agent-fresh', makeSim({ simId: 'sim-agent-fresh', role: 'AGENT', dailySentCount: 5 })],
    ]);

    const res = selectHealthyDispatchSim(fleet, { now: validTime });
    expect(res.allowed).toBe(true);
    expect(res.selectedSim?.simId).toBe('sim-agent-fresh');
  });
});
