import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createInitialSimHealthRecord,
  getDubaiDayKey,
  recordSimAck,
  recordSimSendFailure,
  recordSimSendSuccess,
  scoreSimCandidate,
  summarizeFleetHealth,
} from '../fleet/simHealthTelemetry.fp.js';
import { verifyAuthBackupSnapshot } from '../recovery/authBackupVerifier.service.js';

describe('simHealthTelemetry.fp', () => {
  it('scores eligible SIMs higher when they have more hourly/daily headroom and higher health', () => {
    const healthyIdle = createInitialSimHealthRecord('971501111111');
    const busySim = { ...createInitialSimHealthRecord('971502222222'), sentToday: 90, healthScore: 70 };

    const s1 = scoreSimCandidate({
      record: healthyIdle,
      isConnected: true,
      inCooldown: false,
      hourlyUsed: 1,
      hourlyLimit: 18,
    });
    const s2 = scoreSimCandidate({
      record: busySim,
      isConnected: true,
      inCooldown: false,
      hourlyUsed: 15,
      hourlyLimit: 18,
    });

    expect(s1.eligible).toBe(true);
    expect(s2.eligible).toBe(true);
    expect(s1.compositeScore).toBeGreaterThan(s2.compositeScore);
  });

  it('marks SIM ineligible when daily cap or consecutive error threshold is reached', () => {
    let rec = createInitialSimHealthRecord('971503333333');
    rec = recordSimSendFailure(rec, 'socket timeout');
    rec = recordSimSendFailure(rec, 'socket timeout');
    rec = recordSimSendFailure(rec, 'socket timeout');
    rec = recordSimSendFailure(rec, 'socket timeout');

    const scored = scoreSimCandidate({
      record: rec,
      isConnected: true,
      inCooldown: false,
      hourlyUsed: 0,
      hourlyLimit: 18,
    });
    expect(scored.eligible).toBe(false);
    expect(scored.ineligibleReason).toBe('degraded_health');
  });

  it('recovers health score on ack and summarizes fleet health', () => {
    let rec = createInitialSimHealthRecord('971504444444');
    rec = recordSimSendFailure(rec, 'No LID for user');
    rec = recordSimSendSuccess(rec);
    rec = recordSimAck(rec);

    expect(rec.noLidErrorsToday).toBe(1);
    expect(rec.sentToday).toBe(1);
    expect(rec.ackedToday).toBe(1);
    expect(rec.healthScore).toBe(99);

    const summary = summarizeFleetHealth([rec]);
    expect(summary.totalTracked).toBe(1);
    expect(summary.healthyCount).toBe(1);
    expect(summary.averageHealthScore).toBe(99);
    expect(getDubaiDayKey(Date.UTC(2026, 11, 12, 21, 0, 0))).toBe('2026-12-13');
  });
});

describe('authBackupVerifier.service', () => {
  it('verifies missing and existing .wwebjs_auth_backups directories', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-auth-backup-'));
    try {
      const missing = verifyAuthBackupSnapshot('session-971500000000', tmpRoot);
      expect(missing.exists).toBe(false);

      const target = path.join(tmpRoot, 'session-971500000000');
      fs.mkdirSync(target, { recursive: true });
      fs.writeFileSync(path.join(target, 'backup-manifest.json'), '{}', 'utf-8');

      const present = verifyAuthBackupSnapshot('session-971500000000', tmpRoot);
      expect(present.exists).toBe(true);
      expect(present.hasManifest).toBe(true);
      expect(present.fileCount).toBe(1);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
