import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createCanonicalSimSnapshot,
  parseSha256DigestFile,
  verifyAndRestoreCanonicalSimSnapshot,
} from './fleetCanonicalSnapshot.service.js';
import { fleetRolePolicyService } from './fleetRolePolicy.service.js';
import { FleetSessionQuarantineService } from './fleetSessionQuarantine.service.js';
import { fleetSimCrudService } from './fleetSimCrud.service.js';
import { FLEET_MASTER_DISK_SESSION_ID, FLEET_MASTER_PHONE_DIGITS } from '../fleet.constants.js';

describe('M3: Atomic .sha256 Snapshots, Quarantine, CRUD & UNDER_REVIEW Isolation', () => {
  const tempDirs: string[] = [];

  beforeEach(async () => {
    fleetRolePolicyService.resetForTests();
    await fleetRolePolicyService.ensureBootstrapped();
  });

  afterEach(() => {
    fleetRolePolicyService.setPoolConfigPathForTests(undefined);
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  function makeTmpRoots(): { root: string; authRoot: string; backupsRoot: string; configPath: string } {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-m3-'));
    tempDirs.push(root);
    const authRoot = path.join(root, '.wwebjs_auth');
    const backupsRoot = path.join(root, '.wwebjs_auth_backups');
    const configPath = path.join(root, 'whatsapp-accounts.json');
    fs.mkdirSync(authRoot, { recursive: true });
    fs.mkdirSync(backupsRoot, { recursive: true });
    fleetRolePolicyService.setPoolConfigPathForTests(configPath);
    return { root, authRoot, backupsRoot, configPath };
  }

  it('creates atomic .tar.gz + .tar.gz.sha256 excluding locks/caches and restores cleanly', () => {
    const { authRoot, backupsRoot } = makeTmpRoots();
    const simDir = path.join(authRoot, FLEET_MASTER_DISK_SESSION_ID);
    fs.mkdirSync(path.join(simDir, 'Default', 'Local Storage'), { recursive: true });
    fs.mkdirSync(path.join(simDir, 'Default', 'Cache'), { recursive: true });
    fs.writeFileSync(path.join(simDir, 'Default', 'Local Storage', 'level.ldb'), 'auth-data');
    fs.writeFileSync(path.join(simDir, 'Default', 'Cache', 'junk.bin'), 'cache-junk');
    fs.writeFileSync(path.join(simDir, 'SingletonLock'), 'stale-lock');

    const res = createCanonicalSimSnapshot({
      phoneDigits: FLEET_MASTER_PHONE_DIGITS,
      authRoot,
      backupsRoot,
    });
    expect(res.ok).toBe(true);
    expect(res.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(fs.existsSync(path.join(backupsRoot, `${FLEET_MASTER_PHONE_DIGITS}.tar.gz`))).toBe(true);
    expect(fs.existsSync(path.join(backupsRoot, `${FLEET_MASTER_PHONE_DIGITS}.tar.gz.sha256`))).toBe(true);
    expect(fs.existsSync(path.join(backupsRoot, `${FLEET_MASTER_PHONE_DIGITS}.tar.gz.tmp`))).toBe(false);

    const sidecar = fs.readFileSync(path.join(backupsRoot, `${FLEET_MASTER_PHONE_DIGITS}.tar.gz.sha256`), 'utf8');
    expect(parseSha256DigestFile(sidecar)).toBe(res.sha256);

    fs.rmSync(simDir, { recursive: true, force: true });
    const restored = verifyAndRestoreCanonicalSimSnapshot({
      phoneDigits: FLEET_MASTER_PHONE_DIGITS,
      authRoot,
      backupsRoot,
    });
    expect(restored.status).toBe('RESTORED');
    expect(restored.restored).toBe(true);
    expect(fs.existsSync(path.join(simDir, 'Default', 'Local Storage', 'level.ldb'))).toBe(true);
    expect(fs.existsSync(path.join(simDir, 'SingletonLock'))).toBe(false);
    expect(fs.existsSync(path.join(simDir, 'Default', 'Cache', 'junk.bin'))).toBe(false);
  });

  it('quarantines mismatched or missing .sha256 archives before extraction with zero retries', () => {
    const { authRoot, backupsRoot } = makeTmpRoots();
    const digits = '971501112233';
    const simDir = path.join(authRoot, `session-${digits}`);
    fs.mkdirSync(path.join(simDir, 'Default'), { recursive: true });
    fs.writeFileSync(path.join(simDir, 'Default', 'creds.json'), '{"ok":true}');

    const created = createCanonicalSimSnapshot({ phoneDigits: digits, authRoot, backupsRoot });
    expect(created.ok).toBe(true);

    fs.writeFileSync(path.join(backupsRoot, `${digits}.tar.gz.sha256`), `${'0'.repeat(64)}  ${digits}.tar.gz\n`);
    fs.rmSync(simDir, { recursive: true, force: true });

    const events: Array<{ phoneDigits: string; maskedPhone: string; tier: string; detail: string }> = [];
    const restoreRes = verifyAndRestoreCanonicalSimSnapshot({
      phoneDigits: digits,
      authRoot,
      backupsRoot,
      nowMs: 1700000123,
      onRecoveryEvent: (ev) => events.push(ev),
    });

    expect(restoreRes.status).toBe('QUARANTINED');
    expect(restoreRes.restored).toBe(false);
    expect(fs.existsSync(simDir)).toBe(false);
    expect(fs.existsSync(path.join(backupsRoot, `${digits}.tar.gz`))).toBe(false);
    expect(fs.existsSync(path.join(backupsRoot, '.quarantine', `${digits}-1700000123.tar.gz`))).toBe(true);
    expect(fs.existsSync(path.join(backupsRoot, '.quarantine', `${digits}-1700000123.tar.gz.sha256`))).toBe(true);
    expect(fs.existsSync(path.join(backupsRoot, '.quarantine', `${digits}-1700000123.quarantine.json`))).toBe(true);
    expect(events).toEqual([
      { phoneDigits: digits, maskedPhone: '***2233', tier: 'FAILED', detail: 'SHA256_MISMATCH_QUARANTINED' },
    ]);
  });

  it('keeps UNDER_REVIEW SIMs strictly read-only across snapshot, restore, and quarantine', async () => {
    const { authRoot, backupsRoot } = makeTmpRoots();
    const reviewDigits = '971563616136';
    await fleetRolePolicyService.registerPairedSim({
      phoneDigits: reviewDigits,
      isUnderReview: true,
    });
    const reviewDir = path.join(authRoot, `session-${reviewDigits}`);
    fs.mkdirSync(reviewDir, { recursive: true });
    fs.writeFileSync(path.join(reviewDir, 'sentinel.txt'), 'preserve-me');

    const snapSkip = createCanonicalSimSnapshot({
      phoneDigits: reviewDigits,
      authRoot,
      backupsRoot,
    });
    expect(snapSkip.skipped).toBe(true);
    expect(snapSkip.reason).toBe('UNDER_REVIEW_READ_ONLY');
    expect(fs.existsSync(path.join(backupsRoot, `${reviewDigits}.tar.gz`))).toBe(false);

    const restoreSkip = verifyAndRestoreCanonicalSimSnapshot({
      phoneDigits: reviewDigits,
      authRoot,
      backupsRoot,
    });
    expect(restoreSkip.status).toBe('SKIPPED_UNDER_REVIEW');
    expect(restoreSkip.restored).toBe(false);

    const quarantine = new FleetSessionQuarantineService(authRoot, undefined, backupsRoot);
    const qRes = await quarantine.quarantineExpiredSession(reviewDigits, 'expired');
    expect(qRes.quarantined).toBe(false);
    expect(qRes.reason).toBe('UNDER_REVIEW_READ_ONLY');
    expect(fs.existsSync(path.join(reviewDir, 'sentinel.txt'))).toBe(true);
  });

  it('quarantines corrupt tar.gz with matching sha256 and keys new SIMs directly by phoneDigits in FleetSimCrudService', async () => {
    const { authRoot, backupsRoot, configPath } = makeTmpRoots();
    const digits = '971507778899';
    const corruptBytes = Buffer.from('CORRUPT_ARCHIVE_BYTES');
    const corruptSha = createHash('sha256').update(corruptBytes).digest('hex');
    fs.writeFileSync(path.join(backupsRoot, `${digits}.tar.gz`), corruptBytes);
    fs.writeFileSync(path.join(backupsRoot, `${digits}.tar.gz.sha256`), `${corruptSha}  ${digits}.tar.gz\n`);

    const restoreCorrupt = verifyAndRestoreCanonicalSimSnapshot({
      phoneDigits: digits,
      authRoot,
      backupsRoot,
      nowMs: 1700000999,
    });
    expect(restoreCorrupt.status).toBe('QUARANTINED');
    expect(restoreCorrupt.reason).toBe('CORRUPT_ARCHIVE_EXTRACTION_FAILED');
    expect(fs.existsSync(path.join(backupsRoot, '.quarantine', `${digits}-1700000999.tar.gz`))).toBe(true);

    const added = await fleetSimCrudService.addSimAsync(
      { phoneNumber: '+971501111112', label: 'Sync Hunter' },
      { authRoot, backupsRoot, configPath },
    );
    expect(added.ok).toBe(true);
    expect(added.data?.id).toBe('971501111112');
    expect(added.data?.sessionId).toBe('session-971501111112');
    expect(fs.existsSync(path.join(authRoot, 'session-971501111112'))).toBe(true);

    const delMaster = await fleetSimCrudService.deleteSim(FLEET_MASTER_PHONE_DIGITS, { authRoot, backupsRoot, configPath });
    expect(delMaster.statusCode).toBe(403);
    expect(delMaster.code).toBe('SOVEREIGN_MASTER_LOCKED');
  });
});
