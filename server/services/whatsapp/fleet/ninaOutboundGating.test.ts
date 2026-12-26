import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockSheetSync = vi.hoisted(() => ({
  appendCampaignOutboundRow: vi.fn().mockResolvedValue(true),
  upsertDailyCampaignSummaryRow: vi.fn().mockResolvedValue(true),
}));

const mockWorkerBridge = vi.hoisted(() => ({
  isIsolatedWorkerMode: vi.fn(() => false),
  callWorkerRpc: vi.fn(),
}));

const mockRecipientValidator = vi.hoisted(() => ({
  validateWhatsAppRecipient: vi.fn().mockResolvedValue({ valid: true, serializedId: '971501112233@c.us' }),
}));

const mockPreSendGate = vi.hoisted(() => ({
  evaluatePreSend: vi.fn().mockResolvedValue({
    phone: '971501112233',
    scenario: 'SCENARIO_C_CLEAN_PROSPECT',
    assignedAccount: null,
    goraha: { isSaved: false },
    hasWhatsAppHistory: false,
    historicAccountId: null,
    lifecycleStageHint: 'STAGE_0_DISCOVERY',
  }),
  applyStage2Handoff: vi.fn((d: unknown) => d),
}));

const mockLindaAdapter = vi.hoisted(() => ({
  getLindaClientForMode: vi.fn(),
  getLindaCoreMode: vi.fn(() => 'legacy'),
  LindaStatus: { DISCONNECTED: 'DISCONNECTED', READY: 'READY' },
}));

const mockBrokerIntel = vi.hoisted(() => ({
  universalBrokerIntelInterceptor: {
    interceptInboundMessage: vi.fn().mockResolvedValue({ isBrokerIntel: false }),
  },
}));

vi.mock('../../campaign/campaignResultsSheetSync.js', () => mockSheetSync);
vi.mock('../worker/lindaWorkerBridge.js', () => mockWorkerBridge);
vi.mock('../engine/recipientValidator.fp.js', () => mockRecipientValidator);
vi.mock('../../nina/ninaPreSendHistoryGate.js', () => mockPreSendGate);
vi.mock('../linda-core/adapters/LindaCoreAdapter.js', () => mockLindaAdapter);
vi.mock('../../cobroke/UniversalBrokerIntelInterceptor.js', () => mockBrokerIntel);
vi.mock('../scheduleGuard.fp.js', () => ({
  evaluateGstScheduleGuard: () => ({ allowed: true, reason: 'ACTIVE_WINDOW', nextOpenIso: '2026-12-17T08:00:00.000Z' }),
}));
vi.mock('../masterScheduleGuard.service.js', () => ({
  masterScheduleGuard: { canSendOutbound: () => true, evaluate: () => ({ isWorkAllowed: true }) },
}));
vi.mock('../../nina/ninaGoogleContactsLabelSync.js', () => ({
  findOrUpsertLeadContact: vi.fn().mockResolvedValue(null),
}));

import { prisma } from '../../../database.js';
import { NinaCampaignAntiBanScheduler } from '../../nina/ninaCampaignAntiBanScheduler.js';
import { runDh2Part1Tick } from '../../nina/dh2Part1LiveRunner.js';
import { processDueQueueBatch, resetSimBackoff } from '../../leasing/leasingQueueWorkerService.js';
import { Dh2CampaignDispatcherService } from '../dh2CampaignDispatcher.service.js';
import { launchWarmSequenceCampaign } from '../dh2CampaignSequencesService.js';
import { sendMessageCore } from '../engine/whatsAppOutboundCore.js';
import { executeLindaOutreachHelper } from '../lindaCampaignExecutor.js';
import { dispatchLindaCampaign } from '../lindaCampaignService.js';
import { handleInboundWhatsAppMessage } from '../lindaInboundHandler.js';
import { lindaMultiSimPool } from '../LindaMultiSimPoolService.js';
import { SimRateGovernorService } from '../simRateGovernor.service.js';
import { canSimExecuteFeature } from './fleetRolePermissions.fp.js';
import { FleetPolicyError, fleetRolePolicyService } from './fleetRolePolicy.service.js';
import { NINA_CAMPAIGN_FEATURES, SOVEREIGN_MASTER_DIGITS } from './fleetRoles.constants.js';
import type { FleetSimApprovalStatus, NinaCampaignFeature } from './fleetRoles.types.js';

const DUBAI_DAYTIME = new Date('2026-12-17T08:00:00.000Z'); // Thursday 12:00 GST

describe('Nina Outbound Campaign Gating (Black-Box M2 Acceptance)', () => {
  const tempDirs: string[] = [];

  function makeTempDir(prefix: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(DUBAI_DAYTIME);
    resetSimBackoff();
    fleetRolePolicyService.resetForTests();
    const tmpDir = makeTempDir('wc-nina-gate-pool-');
    fleetRolePolicyService.setPoolConfigPathForTests(path.join(tmpDir, 'whatsapp-accounts.json'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    fleetRolePolicyService.resetForTests();
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  async function seedSimWithStatus(params: {
    simIndex: number;
    rawPhone: string;
    roleTier: 'MASTER_HELPER' | 'SERVANT' | 'HUNTER';
    approvalStatus: Exclude<FleetSimApprovalStatus, 'UNDER_REVIEW'>;
    features?: Partial<Record<NinaCampaignFeature, boolean>>;
  }) {
    await fleetRolePolicyService.registerPairedSim({
      simIndex: params.simIndex,
      rawPhone: params.rawPhone,
      displayName: `Test SIM ${params.simIndex}`,
    });
    const res = await fleetRolePolicyService.updateSimRole(
      params.simIndex,
      {
        roleTier: params.roleTier,
        approvalStatus: params.approvalStatus,
        features: params.features,
        explicitAdminToggle: true,
      },
      'admin-test'
    );
    expect(res.ok).toBe(true);
    return res.data!;
  }

  it('permits sim-0 (SOVEREIGN_MASTER ***0056 APPROVED) for all 8 Nina campaign features', async () => {
    await fleetRolePolicyService.ensureBootstrapped();
    const sim0Policy = await fleetRolePolicyService.getPolicyBySim('sim-0');
    expect(sim0Policy?.maskedMsisdn).toBe('***0056');
    expect(sim0Policy?.roleTier).toBe('SOVEREIGN_MASTER');
    expect(sim0Policy?.approvalStatus).toBe('APPROVED');

    for (const feature of NINA_CAMPAIGN_FEATURES) {
      expect(canSimExecuteFeature(sim0Policy, feature).allowed).toBe(true);
      const gate = await fleetRolePolicyService.canDispatchWithFeature('sim-0', feature);
      expect(gate.allowed).toBe(true);
      await expect(fleetRolePolicyService.assertCanDispatch(SOVEREIGN_MASTER_DIGITS, feature)).resolves.toMatchObject({
        simIndex: 0,
      });
    }

    const mockEngine = {
      config: { clientId: 'sim-0' },
      sessionActive: true,
      messagesSent: 0,
      emit: vi.fn(),
      client: { sendMessage: vi.fn().mockResolvedValue({ id: { id: 'sim0-msg-1' } }) },
    };
    const msgId = await sendMessageCore(mockEngine, '+971501112233', 'Sovereign update', {
      ninaFeature: 'FLEET_ADMIN_OVERRIDE',
    });
    expect(msgId).toBe('sim0-msg-1');
  });

  it('permanently blocks HUNTER from OWNER_CONTACT_UNMASK (AEG-043-P) even when APPROVED', async () => {
    await seedSimWithStatus({
      simIndex: 2,
      rawPhone: '+971501110002',
      roleTier: 'HUNTER',
      approvalStatus: 'APPROVED',
    });

    const attemptedGrant = await fleetRolePolicyService.updateSimRole(2, {
      features: { OWNER_CONTACT_UNMASK: true },
    });
    expect(attemptedGrant.ok).toBe(false);
    expect(attemptedGrant.statusCode).toBe(400);

    const policy = await fleetRolePolicyService.getPolicyBySim('sim-2');
    expect(policy?.features.OWNER_CONTACT_UNMASK).toBe(false);
    expect(canSimExecuteFeature(policy, 'OWNER_CONTACT_UNMASK')).toEqual({
      allowed: false,
      reason: 'HUNTER_OWNER_UNMASK_FORBIDDEN',
    });

    await expect(
      fleetRolePolicyService.assertCanDispatch('sim-2', 'OWNER_CONTACT_UNMASK')
    ).rejects.toThrowError(/HUNTER_OWNER_UNMASK_FORBIDDEN/);

    const mockEngine = {
      config: { clientId: 'sim-2' },
      sessionActive: true,
      client: { sendMessage: vi.fn() },
    };
    await expect(
      sendMessageCore(mockEngine, '+971509998877', 'Unmask test', { ninaFeature: 'OWNER_CONTACT_UNMASK' })
    ).rejects.toThrowError(/POLICY_BLOCKED:HUNTER_OWNER_UNMASK_FORBIDDEN/);
    expect(mockEngine.client.sendMessage).not.toHaveBeenCalled();

    const governor = new SimRateGovernorService({
      load: async () => null,
      save: async () => undefined,
    });
    const elig = await governor.canDispatch('sim-2', 'HUNTER', DUBAI_DAYTIME, {
      ninaFeature: 'OWNER_CONTACT_UNMASK',
    });
    expect(elig.allowed).toBe(false);
    expect(elig.reason).toContain('HUNTER_OWNER_UNMASK_FORBIDDEN');
  });

  it('never allows non-sim-0 SIMs (MASTER_HELPER, SERVANT, HUNTER) to hold or execute FLEET_ADMIN_OVERRIDE', async () => {
    const tiers: Array<{ simIndex: number; phone: string; tier: 'MASTER_HELPER' | 'SERVANT' | 'HUNTER' }> = [
      { simIndex: 3, phone: '+971501110003', tier: 'MASTER_HELPER' },
      { simIndex: 4, phone: '+971501110004', tier: 'SERVANT' },
      { simIndex: 5, phone: '+971501110005', tier: 'HUNTER' },
    ];

    for (const t of tiers) {
      await seedSimWithStatus({
        simIndex: t.simIndex,
        rawPhone: t.phone,
        roleTier: t.tier,
        approvalStatus: 'APPROVED',
      });

      const rejected = await fleetRolePolicyService.updateSimRole(t.simIndex, {
        features: { FLEET_ADMIN_OVERRIDE: true },
      });
      expect(rejected.ok).toBe(false);
      expect(rejected.statusCode).toBe(400);

      const policy = await fleetRolePolicyService.getPolicyBySim(t.simIndex);
      expect(policy?.features.FLEET_ADMIN_OVERRIDE).toBe(false);
      expect(canSimExecuteFeature(policy, 'FLEET_ADMIN_OVERRIDE')).toEqual({
        allowed: false,
        reason: 'FLEET_ADMIN_OVERRIDE_MASTER_ONLY',
      });
      await expect(
        fleetRolePolicyService.assertCanDispatch(`sim-${t.simIndex}`, 'FLEET_ADMIN_OVERRIDE')
      ).rejects.toThrowError(/FLEET_ADMIN_OVERRIDE_MASTER_ONLY/);
    }
  });

  it('keeps SERVANT OWNER_CONTACT_UNMASK false by default, blocks implicit enable, allows explicit Admin toggle, and preserves it on partial updates', async () => {
    await seedSimWithStatus({
      simIndex: 6,
      rawPhone: '+971501110006',
      roleTier: 'SERVANT',
      approvalStatus: 'APPROVED',
    });

    const initial = await fleetRolePolicyService.getPolicyBySim(6);
    expect(initial?.features.OWNER_CONTACT_UNMASK).toBe(false);
    expect((await fleetRolePolicyService.canDispatchWithFeature(6, 'OWNER_CONTACT_UNMASK')).allowed).toBe(false);

    // Implicit update (explicitAdminToggle: false) must NOT enable OWNER_CONTACT_UNMASK
    const implicitRes = await fleetRolePolicyService.updateSimRole(
      6,
      { features: { OWNER_CONTACT_UNMASK: true }, explicitAdminToggle: false },
      'admin-1'
    );
    expect(implicitRes.ok).toBe(true);
    expect(implicitRes.data?.features.OWNER_CONTACT_UNMASK).toBe(false);

    // Explicit Admin toggle enables OWNER_CONTACT_UNMASK
    const explicitRes = await fleetRolePolicyService.updateSimRole(
      6,
      { features: { OWNER_CONTACT_UNMASK: true }, explicitAdminToggle: true },
      'admin-1'
    );
    expect(explicitRes.ok).toBe(true);
    expect(explicitRes.data?.features.OWNER_CONTACT_UNMASK).toBe(true);

    // Unrelated partial update preserves OWNER_CONTACT_UNMASK
    const partialRes = await fleetRolePolicyService.updateSimRole(
      6,
      { features: { DOCUMENT_COLLECTION: true } },
      'admin-1'
    );
    expect(partialRes.ok).toBe(true);
    expect(partialRes.data?.features.OWNER_CONTACT_UNMASK).toBe(true);
    expect(partialRes.data?.features.DOCUMENT_COLLECTION).toBe(true);

    // Now permitted for OWNER_CONTACT_UNMASK outbound execution
    await expect(fleetRolePolicyService.assertCanDispatch('sim-6', 'OWNER_CONTACT_UNMASK')).resolves.toMatchObject({
      simIndex: 6,
    });
  });

  it('blocks PENDING, SUSPENDED, and UNDER_REVIEW SIMs across policy, OutboundCore, RateGovernor, Dispatcher, and CampaignService', async () => {
    await fleetRolePolicyService.ensureBootstrapped();
    await fleetRolePolicyService.registerPairedSim({ simIndex: 7, rawPhone: '+971501110007', displayName: 'Pending Line' });
    await seedSimWithStatus({ simIndex: 8, rawPhone: '+971501110008', roleTier: 'HUNTER', approvalStatus: 'SUSPENDED' });
    await seedSimWithStatus({ simIndex: 11, rawPhone: '+971563616136', roleTier: 'HUNTER', approvalStatus: 'UNDER_REVIEW' });

    const blockedIds = [
      { id: 'sim-7', phone: '+971501110007', expected: 'PENDING' },
      { id: 'sim-8', phone: '+971501110008', expected: 'SUSPENDED' },
      { id: 'sim-11', phone: '+971563616136', expected: 'UNDER_REVIEW' },
    ];

    const sendSpy = vi.fn().mockResolvedValue({ id: { id: 'never' } });
    const governor = new SimRateGovernorService({ load: async () => null, save: async () => undefined });
    const dispatcher = new Dh2CampaignDispatcherService();

    for (const item of blockedIds) {
      const policy = await fleetRolePolicyService.getPolicyBySim(item.id);
      expect(canSimExecuteFeature(policy, 'COLD_LEAD_OUTREACH')).toEqual({
        allowed: false,
        reason: `APPROVAL_STATUS_BLOCKED:${item.expected}`,
      });
      await expect(fleetRolePolicyService.assertCanDispatch(item.id, 'COLD_LEAD_OUTREACH')).rejects.toThrowError(
        FleetPolicyError
      );

      // whatsAppOutboundCore
      await expect(
        sendMessageCore(
          { config: { clientId: item.id }, sessionActive: true, client: { sendMessage: sendSpy } },
          '+971509998877',
          'Blocked outreach',
          { isColdOutreach: true }
        )
      ).rejects.toThrowError(new RegExp(`POLICY_BLOCKED:APPROVAL_STATUS_BLOCKED:${item.expected}`));

      // simRateGovernor canDispatch & dispatchThreeBubbles
      const elig = await governor.canDispatch(item.id, 'HUNTER', DUBAI_DAYTIME, {
        phoneNumber: item.phone,
        ninaFeature: 'COLD_LEAD_OUTREACH',
      });
      expect(elig.allowed).toBe(false);
      const bubble = await governor.dispatchThreeBubbles({
        simId: item.id,
        tier: 'HUNTER',
        phoneNumber: item.phone,
        jid: '971509998877@c.us',
        ninaFeature: 'COLD_LEAD_OUTREACH',
        nowDubai: DUBAI_DAYTIME,
        payload: { leadName: 'Test', cluster: 'Pacifica', propertyInquiry: '3BR' },
        transport: {
          sendStateTyping: vi.fn(),
          sendMessage: sendSpy,
          hasLeadRepliedSince: async () => false,
        },
      });
      expect(bubble.completed).toBe(false);
      expect(bubble.bubblesSent).toBe(0);

      // dh2CampaignDispatcher selectEligibleSim & dispatchBatch
      const slots = [{ simId: item.id, status: 'READY' as const, remainingDailyQuota: 10, phoneNumber: item.phone }];
      expect(dispatcher.selectEligibleSim(slots, { enforceFleetPolicy: true })).toBeNull();
      const batchRes = await dispatcher.dispatchBatch(
        [{ leadId: 'lead-1', queueName: 'Pacifica', phone: '+971509998877', messageText: 'Hi owner' }],
        slots,
        { dryRun: false, batchSize: 1, nowUtc: DUBAI_DAYTIME, enforceFleetPolicy: true },
        async () => ({ ack: 1 })
      );
      expect(batchRes.dispatchedCount).toBe(0);
      expect(batchRes.skippedCount).toBe(1);

      // lindaCampaignService dispatchLindaCampaign
      await expect(dispatchLindaCampaign('camp-1', { simId: item.id })).rejects.toThrowError(/POLICY_BLOCKED/);
    }
    expect(sendSpy).not.toHaveBeenCalled();

    // Positive check: sim-0 passes dispatchLindaCampaign policy gate
    vi.spyOn(prisma.lindaBroadcastCampaign, 'findUnique').mockResolvedValueOnce(null as never);
    await expect(dispatchLindaCampaign('missing-camp', { simId: 'sim-0' })).rejects.toThrowError('Campaign not found');
  });

  it('blocks PENDING, SUSPENDED, and UNDER_REVIEW SIMs in Executor, Part1Runner, SequencesService, LeasingQueueWorker, Scheduler, and InboundAutoReply', async () => {
    await fleetRolePolicyService.ensureBootstrapped();
    // Use real NINA_HUNTER_FLEET phones so scheduler/part1 tests hit actual fleet entries
    await seedSimWithStatus({ simIndex: 2, rawPhone: '+971589969886', roleTier: 'HUNTER', approvalStatus: 'PENDING' });
    await seedSimWithStatus({ simIndex: 3, rawPhone: '+971559156636', roleTier: 'HUNTER', approvalStatus: 'SUSPENDED' });
    // Also mark remaining NINA_HUNTER_FLEET non-master phones as SUSPENDED so zero eligible hunters exist
    await seedSimWithStatus({ simIndex: 4, rawPhone: '+971553633595', roleTier: 'HUNTER', approvalStatus: 'SUSPENDED' });
    await seedSimWithStatus({ simIndex: 5, rawPhone: '+971503869886', roleTier: 'HUNTER', approvalStatus: 'SUSPENDED' });
    await seedSimWithStatus({ simIndex: 6, rawPhone: '+971505110636', roleTier: 'HUNTER', approvalStatus: 'SUSPENDED' });

    const mockSend = vi.fn().mockResolvedValue('never-sent');
    const poolAccounts = [
      { id: 'sim-2', phoneNumber: '+971589969886', sessionId: 'session-sim-2', displayName: 'Pending H', role: 'servant' as const, simTier: 'HUNTER_OUTREACH' as const, hourlyLimit: 18, isConnected: true, hourlySent: 0 },
      { id: 'sim-3', phoneNumber: '+971559156636', sessionId: 'session-sim-3', displayName: 'Suspended H', role: 'servant' as const, simTier: 'HUNTER_OUTREACH' as const, hourlyLimit: 18, isConnected: true, hourlySent: 0 },
      { id: 'sim-11', phoneNumber: '+971563616136', sessionId: 'session-sim-11', displayName: 'Review Line', role: 'servant' as const, simTier: 'HUNTER_OUTREACH' as const, hourlyLimit: 18, isConnected: true, hourlySent: 0 },
    ];
    const mockEngine = { isConnected: () => true, sendMessage: mockSend, phone: '+971589969886' };

    // 1. lindaCampaignExecutor
    const fakePool = {
      listPoolAccounts: () => poolAccounts,
      simErrorCooldownUntil: new Map<string, number>(),
      findAccount: (p: string) => poolAccounts.find(a => a.phoneNumber === p),
      getEngineForAccount: () => mockEngine,
      rotator: { recordSend: vi.fn() },
    };
    const execRes = await executeLindaOutreachHelper(fakePool, {
      recipients: [{ phone: '+971509998877', ownerName: 'Ali', cluster: 'Pacifica' }],
      dryRun: false,
      overrideQuietHours: true,
      skipSendDelay: true,
      enforceFleetPolicy: true,
      dbOverride: { followUpQueue: { findMany: async () => [] } },
      outboxOverride: { canDispatch: () => true, enqueue: () => undefined, transition: () => undefined } as never,
    });
    expect(execRes.sent).toBe(0);
    expect(execRes.plan[0]?.status).toBe('rate_capped');

    // 2. dh2Part1LiveRunner (isolated temp files)
    const part1Dir = makeTempDir('wc-part1-');
    const draftsPath = path.join(part1Dir, 'drafts.json');
    const sentLogPath = path.join(part1Dir, 'sent.json');
    fs.writeFileSync(
      draftsPath,
      JSON.stringify([
        {
          draftId: 'd-1',
          recipientPhone: '+971509998877',
          senderAccountPhone: '+971589969886',
          ownerName: 'Owner 1',
          cluster: 'Pacifica',
          lifecycleStage: 'STAGE_0',
          messageBody: 'Hello from DH2',
        },
      ]),
      'utf8'
    );
    const part1Res = await runDh2Part1Tick({
      draftsPath,
      sentLogPath,
      isPart1Running: () => true,
      nowDate: () => DUBAI_DAYTIME,
      getConnectedEngine: () => ({ phone: '+971589969886', sendMessage: mockSend }),
      isSessionRecovering: () => false,
      checkSuppressed: async () => false,
      updateCompletedCount: () => undefined,
      recordDelivery: async () => undefined,
      syncDailySummary: async () => true,
    });
    expect(part1Res.action).toBe('skipped_no_sim');

    // 3. dh2CampaignSequencesService (cold discovery)
    vi.spyOn(lindaMultiSimPool, 'listPoolAccounts').mockReturnValue(poolAccounts);
    vi.spyOn(lindaMultiSimPool, 'findAccount').mockImplementation(p => poolAccounts.find(a => a.phoneNumber === p));
    vi.spyOn(lindaMultiSimPool, 'getEngineForAccount').mockReturnValue(mockEngine as never);
    const seqRes = await launchWarmSequenceCampaign({
      sequenceKey: 'DH2_LANDLORD_DISCOVERY',
      dryRun: false,
      respectBusinessHours: false,
      recipientsOverride: [{ phone: '+971509998877', name: 'Ali', cluster: 'Pacifica', bedrooms: '3' }],
      dbOverride: { followUpQueue: { findMany: async () => [] } },
    });
    expect(seqRes.sentCount).toBe(0);
    expect(seqRes.deliveryLogs[0]?.status).toBe('no_connected_sim');

    // 4. leasingQueueWorkerService
    const updateManySpy = vi.fn().mockResolvedValue({ count: 0 });
    const fakeQueueDb = {
      followUpQueue: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'q-1',
            entityId: '971509998877',
            payload: {
              recipientPhone: '+971509998877',
              senderWhatsApp: '+971589969886',
              message: 'Follow-up reminder',
              stickySim: true,
            },
          },
        ]),
        updateMany: updateManySpy,
        update: vi.fn(),
      },
      lead: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const queueRes = await processDueQueueBatch(10, fakeQueueDb);
    expect(queueRes.processed).toBe(0);
    expect(queueRes.deferredOffline).toBe(1);

    // 5. ninaCampaignAntiBanScheduler excludes PENDING / SUSPENDED / UNDER_REVIEW
    const scheduler = new NinaCampaignAntiBanScheduler();
    const plan = await scheduler.planCampaignSchedule(
      [{ phone: '+971509998877', ownerName: 'Owner 1', cluster: 'Pacifica' }],
      '2026-12-20'
    );
    const day1Alloc = plan.days[0]?.allocationByAccount ?? {};
    expect(day1Alloc['+971589969886']).toBeUndefined();
    expect(day1Alloc['+971559156636']).toBeUndefined();
    expect(day1Alloc['+971563616136']).toBeUndefined();

    // 6. lindaInboundHandler auto-replies (IDENTITY_QUERY + BrokerIntel) blocked when SIM is PENDING/UNDER_REVIEW
    process.env.LINDA_COBROKE_AUTOREPLY_ENABLED = 'true';
    mockBrokerIntel.universalBrokerIntelInterceptor.interceptInboundMessage.mockResolvedValueOnce({
      isBrokerIntel: true,
      partnerAgentName: 'Partner X',
      extractedContactsCount: 1,
      responseReply: 'Thanks partner!',
    });
    await handleInboundWhatsAppMessage(
      poolAccounts[0],
      '+971508887766',
      'Owner contact 0501234567',
      '+971508887766',
      'msg-broker-pending'
    );
    await handleInboundWhatsAppMessage(
      poolAccounts[2],
      '+971508887767',
      'Who is this? How did you get my number?',
      '+971508887767',
      'msg-ident-review'
    );
    delete process.env.LINDA_COBROKE_AUTOREPLY_ENABLED;

    expect(mockSend).not.toHaveBeenCalled();
  });
});
