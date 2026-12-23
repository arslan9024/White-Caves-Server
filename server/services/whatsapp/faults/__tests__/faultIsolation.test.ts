import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { classifyDisconnectReason, maskFaultPayload } from '../faultTaxonomy.fp.js';
import {
  evaluateHeartbeatHealth,
  HEARTBEAT_STALE_THRESHOLD_MS,
  selectStaleSimsForProbe,
} from '../heartbeatWatchdog.fp.js';
import { clearScopedLocalAuthLocks, withSimInitMutex } from '../localAuthLockGuard.service.js';
import { FleetFaultOrchestratorService } from '../fleetFaultOrchestrator.service.js';

describe('WhatsApp Fleet Fault Isolation (Server)', () => {
  it('classifies all 4 canonical fault codes accurately', () => {
    expect(classifyDisconnectReason('LOGOUT')).toBe('SESSION_INVALIDATED');
    expect(classifyDisconnectReason('UNPAIRED')).toBe('SESSION_INVALIDATED');
    expect(classifyDisconnectReason('EPERM', new Error('SingletonLock EBUSY'))).toBe('LOCK_CONFLICT');
    expect(classifyDisconnectReason('STALE_HEARTBEAT')).toBe('STALE_HEARTBEAT');
    expect(classifyDisconnectReason('TargetCloseError')).toBe('BROWSER_CRASH');
  });

  it('masks phone numbers and redacts paths/tokens per AEG-043-P', () => {
    const masked = maskFaultPayload('sim-1', '+971501234567', {
      faultCode: 'SESSION_INVALIDATED',
      message: 'Failed at C:\\Users\\test\\.wwebjs_auth\\session-sim-1 with Bearer secret123',
    });
    expect(masked.maskedPhone).toBe('***4567');
    expect(masked.message).not.toContain('C:\\Users');
    expect(masked.message).not.toContain('secret123');
  });

  it('evaluates heartbeat health with >60,000 ms stale threshold', () => {
    const now = 1_000_000;
    expect(evaluateHeartbeatHealth(null, now)).toEqual({
      isStale: true,
      ageMs: null,
      severity: 'CRITICAL',
    });
    expect(evaluateHeartbeatHealth(now - HEARTBEAT_STALE_THRESHOLD_MS - 1, now).isStale).toBe(true);
    expect(evaluateHeartbeatHealth(now - 10_000, now)).toEqual({
      isStale: false,
      ageMs: 10_000,
      severity: 'HEALTHY',
    });

    const sims = new Map([
      ['sim-ok', { simId: 'sim-ok', lastHeartbeatMs: now - 5_000 }],
      ['sim-stale', { simId: 'sim-stale', lastHeartbeatMs: now - 75_000 }],
    ]);
    expect(selectStaleSimsForProbe(sims, now)).toEqual(['sim-stale']);
  });

  it('clears scoped LocalAuth locks and blocks concurrent initialize() via mutex', async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'wa-lock-test-'));
    const sessionDir = path.join(tmpRoot, 'session-sim-9');
    await fs.mkdir(sessionDir, { recursive: true });
    await fs.writeFile(path.join(sessionDir, 'SingletonLock'), '12345');

    const res = await clearScopedLocalAuthLocks(tmpRoot, 'sim-9', {
      readLockPid: async () => 999999,
      isPidAlive: () => false,
    });
    expect(res.ok).toBe(true);
    expect(res.removedFiles).toContain('SingletonLock');

    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const first = withSimInitMutex('sim-9', () => gate);
    const second = await withSimInitMutex('sim-9', async () => {});
    expect(second.ok).toBe(false);
    expect(second.status).toBe('CONCURRENT_LOCKED');
    release();
    await first;
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  it('orchestrates browser crash recovery and emits Socket.IO telemetry', async () => {
    const emitSocket = vi.fn();
    const relaunchClient = vi.fn().mockResolvedValue(undefined);
    const orchestrator = new FleetFaultOrchestratorService({
      relaunchClient,
      emitSocket,
    });

    const result = await orchestrator.recoverSim('sim-2', 'BROWSER_CRASH', '+971509998888');
    expect(result.ok).toBe(true);
    expect(relaunchClient).toHaveBeenCalledWith('sim-2');
    expect(emitSocket).toHaveBeenCalledWith(
      'whatsapp:fleet:recovered',
      expect.objectContaining({ simId: 'sim-2', maskedPhone: '***8888', stage: 'READY' }),
    );
  });
});
