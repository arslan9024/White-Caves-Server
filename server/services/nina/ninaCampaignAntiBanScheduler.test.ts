import { describe, it, expect, vi } from 'vitest';
import { NinaCampaignAntiBanScheduler } from './ninaCampaignAntiBanScheduler.js';
import { NINA_HUNTER_FLEET } from './ninaHunterFleetConfig.js';

vi.mock('./ninaPreSendHistoryGate.js', () => ({
  evaluatePreSend: vi.fn().mockResolvedValue({
    allowed: true,
    status: 'PENDING_MD_APPROVAL',
    stage: 'STAGE_1_INITIAL_OUTREACH',
    reason: 'mocked',
  }),
  applyStage2Handoff: vi.fn((d: any) => ({
    ...d,
    assignedAccountPhone: '+971505760056',
    lifecycleStageHint: 'STAGE_2_DOCS_PHOTOS_SHARED',
  })),
}));

describe('NinaCampaignAntiBanScheduler — Full Fleet Anti-Ban Staging', () => {
  const scheduler = new NinaCampaignAntiBanScheduler();

  it('verifies all 7 active accounts are enrolled as hunters', () => {
    expect(NINA_HUNTER_FLEET.length).toBe(7);
    const phones = NINA_HUNTER_FLEET.map((a: any) => a.phoneNumber);
    expect(phones).toContain('+971505760056'); // Primary Master
    expect(phones).toContain('+971505110636'); // SIM 03
    expect(phones).toContain('+971563616136'); // Master 11
    expect(phones).toContain('+971589969886'); // SIM 04
    expect(phones).toContain('+971559156636'); // SIM 06
    expect(phones).toContain('+971553633595'); // SIM 05
    expect(phones).toContain('+971503869886'); // SIM 02
  });

  it('schedules a multi-day campaign with zero unapproved sends', async () => {
    const mockOwners = Array.from({ length: 15 }, (_, i) => ({
      phone: `+9715000000${String(i).padStart(2, '0')}`,
      ownerName: `Owner ${i + 1}`,
      cluster: 'Camelia',
    }));

    const plan = await scheduler.planCampaignSchedule(mockOwners, '2026-11-30');

    expect(plan.mode).toBe('PENDING_MD_APPROVAL');
    expect(plan.totalOwners).toBe(15);
    expect(plan.days.length).toBeGreaterThan(0);

    for (const day of plan.days) {
      for (const r of day.recipients) {
        expect(r.status).toBe('PENDING_MD_APPROVAL');
        expect(r.assignedAccountPhone).toMatch(/^\+971/);
      }
    }
  }, 20_000);

  it('enforces Stage 2 handoff to Primary Master for confirmed availability', async () => {
    const mockOwners = [
      {
        phone: '+971509998877',
        ownerName: 'Confirmed Owner',
        cluster: 'Pacifica',
        confirmedAvailable: true,
      },
    ];

    const plan = await scheduler.planCampaignSchedule(mockOwners, '2026-11-30');
    const firstRecipient = plan.days[0].recipients[0];

    expect(firstRecipient.assignedAccountPhone).toBe('+971505760056');
    expect(firstRecipient.stage).toBe('STAGE_2_DOCS_PHOTOS_SHARED');
  });
});
