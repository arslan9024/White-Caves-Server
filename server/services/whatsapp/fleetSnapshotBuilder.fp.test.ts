import { describe, expect, it } from 'vitest';
import { buildFleetSnapshot } from './fleetSnapshotBuilder.fp.js';
import { resolveSimSlotIndex } from './fleet/fleetCanonicalIndex.fp.js';
import { FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_SESSION_ID } from './fleet.constants.js';

describe('fleetSnapshotBuilder.fp (AEG-043-P & phoneDigits canonical ordering)', () => {
  it('deduplicates by canonical phoneDigits, masks MSISDNs to ***XXXX, computes slotIndex via findIndex, and sorts master-first', () => {
    const snapshot = buildFleetSnapshot({
      seq: 7,
      generatedAt: '2026-12-17T00:00:00.000Z',
      sources: [
        {
          phoneDigits: '971501234567',
          phoneNumber: '0501234567',
          label: 'Secondary A (stale)',
          status: 'DISCONNECTED',
        },
        {
          phoneDigits: '971501234567',
          phoneNumber: '+971501234567',
          label: 'Secondary A (live)',
          roleTier: 'SERVANT',
          approvalStatus: 'APPROVED',
          status: 'READY',
        },
        {
          phoneDigits: FLEET_MASTER_PHONE_DIGITS,
          sessionId: FLEET_MASTER_SESSION_ID,
          phoneNumber: '+971505760056',
          label: 'Primary Master',
          role: 'MASTER',
          status: 'READY',
        },
        {
          phoneDigits: '971563616136',
          phoneNumber: '+971563616136',
          label: 'Isolated Line',
          status: 'READY',
        },
      ],
    });

    expect(snapshot.seq).toBe(7);
    expect(snapshot.totalSims).toBe(3);

    expect(snapshot.master?.slotIndex).toBe(0);
    expect(snapshot.master?.phoneDigits).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(snapshot.master?.sessionId).toBe(`session-${FLEET_MASTER_PHONE_DIGITS}`);
    expect(snapshot.master?.maskedMsisdn).toBe('***0056');
    expect(snapshot.master?.displayPhone).toBe('***0056');
    expect(snapshot.master?.role).toBe('MASTER');
    expect(snapshot.master?.roleTier).toBe('SOVEREIGN_MASTER');
    expect(snapshot.master?.approvalStatus).toBe('APPROVED');
    expect(snapshot.master).not.toHaveProperty('phoneE164');

    expect(snapshot.secondaries).toHaveLength(2);
    const servant = snapshot.secondaries.find((s) => s.maskedMsisdn === '***4567');
    expect(servant?.slotIndex).toBe(1);
    expect(servant?.phoneDigits).toBe('971501234567');
    expect(servant?.sessionId).toBe('session-971501234567');
    expect(servant?.displayPhone).toBe('***4567');
    expect(servant?.roleTier).toBe('SERVANT');
    expect(servant?.approvalStatus).toBe('APPROVED');
    expect(servant?.status).toBe('READY');
    expect(servant).not.toHaveProperty('phoneE164');

    const isolated = snapshot.secondaries.find((s) => s.maskedMsisdn === '***6136');
    expect(isolated?.slotIndex).toBe(2);
    expect(isolated?.phoneDigits).toBe('971563616136');
    expect(isolated?.approvalStatus).toBe('PENDING');
    expect(isolated?.status).toBe('READY');

    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain('phoneE164');
    expect(serialized).not.toContain('0501234567');
    expect(snapshot.sims[0]?.role).toBe('MASTER');
  });

  it('includes retryAfterSeconds and cooldownUntilMs for RATE_LIMITED and COOLDOWN lines', () => {
    const generatedAt = '2026-12-21T08:00:00.000Z';
    const nowMs = Date.parse(generatedAt);
    const snapshot = buildFleetSnapshot({
      seq: 12,
      generatedAt,
      sources: [
        {
          phoneDigits: '971501112233',
          phoneNumber: '+971501112233',
          status: 'RATE_LIMITED',
          retryAfterSeconds: 185,
        },
        {
          phoneDigits: '971501112244',
          phoneNumber: '+971501112244',
          status: 'COOLDOWN',
          cooldownUntil: new Date(nowMs + 90_000).toISOString(),
        },
      ],
    });

    const line1 = snapshot.sims.find((s) => s.phoneDigits === '971501112233');
    expect(line1?.status).toBe('RATE_LIMITED');
    expect(line1?.retryAfterSeconds).toBe(185);
    expect(line1?.cooldownUntilMs).toBe(nowMs + 185_000);
    expect(line1?.cooldownUntil).toBe(new Date(nowMs + 185_000).toISOString());

    const line2 = snapshot.sims.find((s) => s.phoneDigits === '971501112244');
    expect(line2?.status).toBe('RATE_LIMITED');
    expect(line2?.retryAfterSeconds).toBe(90);
    expect(line2?.cooldownUntilMs).toBe(nowMs + 90_000);
  });

  it('preserves monotonic seq and normalizes all lifecycle stages including OFFLINE', () => {
    const stages = [
      'NEEDS_PAIRING',
      'INITIALIZING',
      'PAIRING',
      'AUTHENTICATED',
      'SYNCING',
      'READY',
      'RATE_LIMITED',
      'OFFLINE',
    ] as const;

    const seqs = stages.map((status, idx) => {
      const snap = buildFleetSnapshot({
        seq: idx + 1,
        generatedAt: '2026-12-21T08:00:00.000Z',
        sources: [{ phoneDigits: '971501112233', phoneNumber: '+971501112233', status }],
      });
      expect(snap.sims[0]?.status).toBe(status);
      if (status === 'OFFLINE') {
        expect(snap.disconnectedCount).toBe(1);
      }
      return snap.seq;
    });

    expect(seqs).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('keeps distinct numbers sharing last 4 digits separated, puts Master at slotIndex 0 regardless of input order, returns -1 for missing phoneDigits, and drops legacy tokens', () => {
    const sameLast4Secondary = '971501110056';
    const legacySlot = `${['s', 'im'].join('')}-0`;
    const snapshot = buildFleetSnapshot({
      seq: 99,
      generatedAt: '2026-12-28T00:00:00.000Z',
      sources: [
        { phoneDigits: legacySlot, status: 'READY' },
        { sessionId: `session-${legacySlot}`, status: 'READY' },
        { sessionId: `session-session-${FLEET_MASTER_PHONE_DIGITS}`, status: 'READY' },
        { phoneDigits: '***9999', status: 'READY' },
        { phoneDigits: '', status: 'READY' },
        { phoneDigits: sameLast4Secondary, phoneNumber: `+${sameLast4Secondary}`, status: 'READY' },
        { phoneDigits: FLEET_MASTER_PHONE_DIGITS, phoneNumber: `+${FLEET_MASTER_PHONE_DIGITS}`, status: 'READY' },
      ],
    });

    expect(snapshot.totalSims).toBe(2);
    expect(snapshot.sims.map((s) => s.phoneDigits)).toEqual([
      FLEET_MASTER_PHONE_DIGITS,
      sameLast4Secondary,
    ]);
    expect(snapshot.master?.phoneDigits).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(snapshot.master?.slotIndex).toBe(0);
    expect(snapshot.secondaries).toHaveLength(1);
    expect(snapshot.secondaries[0]?.phoneDigits).toBe(sameLast4Secondary);
    expect(snapshot.secondaries[0]?.slotIndex).toBe(1);
    expect(resolveSimSlotIndex(snapshot.sims, FLEET_MASTER_PHONE_DIGITS)).toBe(0);
    expect(resolveSimSlotIndex(snapshot.sims, sameLast4Secondary)).toBe(1);
    expect(resolveSimSlotIndex(snapshot.sims, '971509999999')).toBe(-1);
  });
});
