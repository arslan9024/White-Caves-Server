// server/services/whatsapp/preOutreachGates.fp.test.ts
import { describe, expect, it } from 'vitest';
import { validateFiveOutreachGates, type FiveGateCandidate } from './preOutreachGates.fp';

const validCandidate: FiveGateCandidate = {
  phoneE164: '+971501234567',
  inGoogleSheet: true,
  inGoogleContacts: true,
  role: 'LANDLORD',
  community: 'DAMAC Hills 2',
  whatsappRegistered: true,
  fleetHistory: 'NEVER_CONTACTED',
  onPrimaryMaster: false,
  containsPrivateUnitIds: false,
};

describe('preOutreachGates.fp', () => {
  it('passes all 5 gates during Dubai daytime (14:00 GST = 10:00 UTC)', () => {
    const verdict = validateFiveOutreachGates(validCandidate, new Date('2026-12-14T10:00:00.000Z'));
    expect(verdict.allowed).toBe(true);
    expect(verdict.failedGates).toHaveLength(0);
  });

  it('blocks external agents, unregistered WhatsApp, master threads, and quiet hours', () => {
    const verdict = validateFiveOutreachGates(
      {
        ...validCandidate,
        inGoogleContacts: false,
        role: 'EXTERNAL_AGENT',
        whatsappRegistered: false,
        onPrimaryMaster: true,
        containsPrivateUnitIds: true,
      },
      new Date('2026-12-14T20:00:00.000Z'), // 00:00 GST
    );
    expect(verdict.allowed).toBe(false);
    expect(verdict.failedGates).toContain('GATE_1_MISSING_SHEET_OR_CONTACTS');
    expect(verdict.failedGates).toContain('GATE_2_NOT_DH2_LANDLORD');
    expect(verdict.failedGates).toContain('GATE_3_WHATSAPP_UNREGISTERED');
    expect(verdict.failedGates).toContain('GATE_4_ALREADY_ON_PRIMARY_MASTER');
    expect(verdict.failedGates).toContain('GATE_5_DUBAI_QUIET_HOURS');
    expect(verdict.failedGates).toContain('GATE_5_AEG_043_P_PRIVACY_VIOLATION');
  });
});
