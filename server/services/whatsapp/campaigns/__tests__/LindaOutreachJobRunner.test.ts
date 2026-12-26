import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VaultSnapshotRestoreService } from '../../session/vaultSnapshotRestore.service.js';
import { LindaOutreachJobRunner } from '../LindaOutreachJobRunner.js';
import { FLEET_MASTER_DISK_SESSION_ID, FLEET_MASTER_SESSION_ID } from '../../fleet.constants.js';

const tempDirs: string[] = [];

function makeTempEnv() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'linda-runner-test-'));
  tempDirs.push(root);
  const vaultBaseDir = path.join(root, '.linda-vault');
  const sessionsBaseDir = path.join(root, '.linda-sessions');
  fs.mkdirSync(vaultBaseDir, { recursive: true });
  fs.mkdirSync(sessionsBaseDir, { recursive: true });
  return { vaultBaseDir, sessionsBaseDir };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('LindaOutreachJobRunner', () => {
  it('enforces single-flight auto-reconnect mutex for concurrent ***0056 calls', async () => {
    const { vaultBaseDir, sessionsBaseDir } = makeTempEnv();
    const vault = new VaultSnapshotRestoreService(vaultBaseDir, sessionsBaseDir);
    vault.seedWarmupSnapshot(FLEET_MASTER_DISK_SESSION_ID, Buffer.from('auth-payload'));

    const connectSession = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 25));
    });

    const runner = new LindaOutreachJobRunner({
      sessionsBaseDir,
      vaultBaseDir,
      isSessionReady: () => false,
      connectSession,
    });

    const activeTime = new Date('2026-12-17T06:00:00.000Z'); // 10:00 GST
    const [r1, r2] = await Promise.all([
      runner.ensureMasterConnected('***0056', activeTime),
      runner.ensureMasterConnected(FLEET_MASTER_SESSION_ID, activeTime),
    ]);

    expect(connectSession).toHaveBeenCalledTimes(1);
    expect(r1.canonicalSessionId).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(r2.maskedId).toBe('***0056');
    expect(r1.state).toBe('READY');
  });

  it('gates outbound outreach jobs using Asia/Dubai schedule guard', async () => {
    const { vaultBaseDir, sessionsBaseDir } = makeTempEnv();
    const runner = new LindaOutreachJobRunner({
      sessionsBaseDir,
      vaultBaseDir,
      isSessionReady: () => true,
      connectSession: async () => {},
    });

    const jobFn = vi.fn(async () => 'dispatched');

    const paused = await runner.runScheduledOutreach(
      jobFn,
      new Date('2026-12-17T10:00:00.000Z') // 14:00 GST midday break
    );
    expect(paused.executed).toBe(false);
    expect(jobFn).not.toHaveBeenCalled();

    const active = await runner.runScheduledOutreach(
      jobFn,
      new Date('2026-12-17T06:00:00.000Z') // 10:00 GST active
    );
    expect(active.executed).toBe(true);
    expect(active.result).toBe('dispatched');
    expect(jobFn).toHaveBeenCalledTimes(1);
  });
});
