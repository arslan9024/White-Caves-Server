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
    const masked = maskFaultPayload('971501234567', '+971501234567', {
      faultCode: 'SESSION_INVALIDATED',
      message: 'Failed at C:\\Users\\test\\.wwebjs_auth\\session-971501234567 with Bearer secret123',
    });
    expect(masked.phoneDigits).toBe('971501234567');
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
      ['971505110636', { phoneDigits: '971505110636', lastHeartbeatMs: now - 5_000 }],
      ['971563616136', { phoneDigits: '971563616136', lastHeartbeatMs: now - 75_000 }],
    ]);
    expect(selectStaleSimsForProbe(sims, now)).toEqual(['971563616136']);
  });

  it('clears scoped LocalAuth locks and blocks concurrent initialize() via mutex', async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'wa-lock-test-'));
    const sessionDir = path.join(tmpRoot, 'session-971559156636');
    await fs.mkdir(sessionDir, { recursive: true });
    await fs.writeFile(path.join(sessionDir, 'SingletonLock'), '12345');

    const res = await clearScopedLocalAuthLocks(tmpRoot, '971559156636', {
      readLockPid: async () => 999999,
      isPidAlive: () => false,
    });
    expect(res.ok).toBe(true);
    expect(res.removedFiles).toContain('SingletonLock');

    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const first = withSimInitMutex('971559156636', () => gate);
    const second = await withSimInitMutex('971559156636', async () => {});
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

    const result = await orchestrator.recoverSim('971509998888', 'BROWSER_CRASH', '+971509998888');
    expect(result.ok).toBe(true);
    expect(relaunchClient).toHaveBeenCalledWith('971509998888');
    expect(emitSocket).toHaveBeenCalledWith(
      'whatsapp:fleet:recovered',
      expect.objectContaining({ phoneDigits: '971509998888', maskedPhone: '***8888', stage: 'READY' }),
    );
  });
});
