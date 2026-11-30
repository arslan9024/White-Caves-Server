import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { runDh2Part1Tick } from './dh2Part1LiveRunner.js';

function createTempFiles(drafts: any[]) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dh2-p1-runner-'));
  const draftsPath = path.join(dir, 'drafts.json');
  const sentLogPath = path.join(dir, 'sent-log.json');
  fs.writeFileSync(draftsPath, JSON.stringify({ batchId: 'b1', drafts }), 'utf8');
  return { dir, draftsPath, sentLogPath };
}

describe('dh2Part1LiveRunner — Live MD-Approved Part 1 Dispatch & Google Sheets Sync', () => {
  // Monday 11:30 AM Dubai GST = 07:30 UTC
  const dubaiDaytime = () => new Date('2026-11-30T07:30:00.000Z');

  it('does not send anything when Part 1 status is paused', async () => {
    const { dir, draftsPath, sentLogPath } = createTempFiles([]);
    try {
      const sendSpy = vi.fn();
      const res = await runDh2Part1Tick({
        draftsPath,
        sentLogPath,
        isPart1Running: () => false,
        getConnectedEngine: () => ({ phone: '+971505760056', sendMessage: sendSpy }),
        nowDate: dubaiDaytime,
      });
      expect(res.action).toBe('skipped_paused');
      expect(sendSpy).not.toHaveBeenCalled();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('sends 1 message via locked affinity SIM, persists sent ledger, logs to Sheets & prevents duplicate re-sends', async () => {
    const { dir, draftsPath, sentLogPath } = createTempFiles([
      {
        draftId: 'd-bad-seed',
        recipientPhone: '+9715041240775', // Malformed 13-digit synthetic UAE seed number — must be skipped!
        ownerName: 'Synthetic Seed',
        cluster: 'Clivia',
        senderAccountPhone: '+971505760056',
        senderAccountId: 'sim-01-master',
        lifecycleStage: 'STAGE_0_DISCOVERY',
        engagementTier: 'TIER_5_CLEAN_NEW',
        campaignTrack: 'TRACK_DISCOVERY',
        messageBody: 'Hi, good morning! May I kindly ask if your property is available for rent or sale?',
      },
      {
        draftId: 'd1',
        recipientPhone: '+971501112233',
        ownerName: 'Ahmed',
        cluster: 'Camelia',
        senderAccountPhone: '+971589969886',
        senderAccountId: 'sim-04-hunter',
        lifecycleStage: 'STAGE_1_AVAILABILITY_CHECK',
        engagementTier: 'TIER_2_READ_NO_REPLY',
        campaignTrack: 'TRACK_AVAILABILITY',
        messageBody: 'Hi, good morning! May I kindly ask if your property is available for rent or sale?',
      },
    ]);

    try {
      const sendSpy = vi.fn().mockResolvedValue({ ok: true });
      const recordDelivery = vi.fn().mockResolvedValue(undefined);
      const syncDailySummary = vi.fn().mockResolvedValue(true);
      const updateCompletedCount = vi.fn();

      const res1 = await runDh2Part1Tick({
        draftsPath,
        sentLogPath,
        isPart1Running: () => true,
        getConnectedEngine: (ph) => (ph === '+971589969886' ? { phone: ph, sendMessage: sendSpy } : null),
        checkSuppressed: async () => false,
        inspectLiveHistory: async (_p, sim) => ({
          approved: true,
          decision: 'APPROVE_SEND',
          shouldSuppressGlobally: false,
          recommendedSenderSim: sim,
          historicLineFound: null,
          totalPriorMessages: 0,
          reason: 'Nina Approved: Clean prospect',
        }),
        recordDelivery,
        syncDailySummary,
        updateCompletedCount,
        nowDate: dubaiDaytime,
      });

      expect(res1.action).toBe('sent');
      expect(res1.senderSim).toBe('+971589969886');
      expect(res1.todaySentCount).toBe(1);
      expect(sendSpy).toHaveBeenCalledTimes(1);
      expect(recordDelivery).toHaveBeenCalledTimes(1);
      expect(syncDailySummary).toHaveBeenCalledTimes(1);
      expect(updateCompletedCount).toHaveBeenCalledWith(1);

      // Second tick must skip the already-sent phone (idempotent)
      const res2 = await runDh2Part1Tick({
        draftsPath,
        sentLogPath,
        isPart1Running: () => true,
        getConnectedEngine: (ph) => ({ phone: ph, sendMessage: sendSpy }),
        checkSuppressed: async () => false,
        recordDelivery,
        syncDailySummary,
        nowDate: dubaiDaytime,
      });
      expect(res2.action).toBe('skipped_no_sim');
      expect(sendSpy).toHaveBeenCalledTimes(1);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('blocks & auto-suppresses an owner who previously replied STOP in live WhatsApp history (e.g. +971557045588)', async () => {
    const { dir, draftsPath, sentLogPath } = createTempFiles([
      {
        draftId: 'd-tanya',
        recipientPhone: '+971557045588',
        ownerName: 'TANYA CARL HARRINGTON',
        cluster: 'Vardon',
        senderAccountPhone: '+971505760056',
        senderAccountId: 'sim-01-master',
        lifecycleStage: 'STAGE_0_DISCOVERY',
        engagementTier: 'TIER_5_CLEAN_NEW',
        campaignTrack: 'TRACK_DISCOVERY',
        messageBody: 'Hi, good morning! May I kindly ask if your property is available for rent or sale?',
      },
    ]);
    try {
      const sendSpy = vi.fn();
      const suppressSpy = vi.fn().mockResolvedValue({});
      const recordDelivery = vi.fn().mockResolvedValue(undefined);
      const res = await runDh2Part1Tick({
        draftsPath,
        sentLogPath,
        isPart1Running: () => true,
        getConnectedEngine: (ph) => ({ phone: ph, sendMessage: sendSpy }),
        checkSuppressed: async () => false,
        suppressOptOut: suppressSpy,
        inspectLiveHistory: async () => ({
          approved: false,
          decision: 'BLOCK_DNC_OPT_OUT',
          shouldSuppressGlobally: true,
          recommendedSenderSim: '+971505760056',
          historicLineFound: '+971505760056',
          matchedPhrase: 'stop',
          totalPriorMessages: 3,
          reason: 'Nina History Block (DNC): Owner previously replied "stop" on +971505760056',
        }),
        recordDelivery,
        nowDate: dubaiDaytime,
      });

      expect(res.action).toBe('skipped_no_sim');
      expect(sendSpy).not.toHaveBeenCalled();
      expect(suppressSpy).toHaveBeenCalledWith(
        '971557045588',
        expect.stringContaining('stop'),
        { ownerName: 'TANYA CARL HARRINGTON', cluster: 'Vardon' }
      );
      expect(recordDelivery).toHaveBeenCalledWith(expect.objectContaining({ status: 'dnc_suppressed' }));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('blocks sends outside Dubai daytime curfew (09:30–19:30 GST)', async () => {
    const { dir, draftsPath, sentLogPath } = createTempFiles([]);
    try {
      const res = await runDh2Part1Tick({
        draftsPath,
        sentLogPath,
        isPart1Running: () => true,
        nowDate: () => new Date('2026-11-30T19:00:00.000Z'), // 23:00 GST
      });
      expect(res.action).toBe('skipped_curfew');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
