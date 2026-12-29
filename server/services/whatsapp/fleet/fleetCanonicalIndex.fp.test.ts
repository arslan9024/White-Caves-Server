import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CanonicalIndexError,
  assertCanonicalPhoneDigits,
  formatPhoneSessionId,
  hashMsisdnSha256,
  isDoublePrefixedSessionId,
  isSovereignMasterPhone,
  isValidPhoneDigits,
  maskMsisdnAeg043p,
  normalizePhoneDigits,
  resolveCanonicalAuthDir,
  resolveCanonicalSimPaths,
  resolveSimSlotIndex,
  sortFleetByPhoneDigits,
  toCanonicalLocalAuthClientId,
} from './fleetCanonicalIndex.fp.js';
import {
  executeCanonicalSessionMigration,
  planCanonicalSessionMigration,
} from './fleetCanonicalMigration.service.js';
import {
  NINA_CAMPAIGN_FEATURES,
  SOVEREIGN_MASTER_DIGITS,
  SOVEREIGN_MASTER_LOCKED_REASON,
} from './fleetRoles.constants.js';
import {
  isValidSessionId,
  normalizeSessionId,
  resolveCanonicalPhoneDigits,
  toClientId,
  toPhoneDigitsClientId,
  toSessionDir,
} from '../sessionIdCodec.fp.js';
import { FLEET_MASTER_DISK_SESSION_ID, FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_SESSION_ID } from '../fleet.constants.js';

describe('M1: Canonical phoneDigits Codec, AEG-043-P Masking, Slot Ordering & Migration', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  function createTempDir(prefix: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  }

  describe('fleetCanonicalIndex.fp', () => {
    it('masks MSISDNs per AEG-043-P and hashes deterministically', () => {
      expect(maskMsisdnAeg043p('+971505760056')).toBe('***0056');
      expect(maskMsisdnAeg043p('971563616136')).toBe('***6136');
      expect(maskMsisdnAeg043p('12')).toBe('***0000');
      expect(maskMsisdnAeg043p('')).toBe('***0000');

      const hashA = hashMsisdnSha256('+971-50-576-0056');
      const hashB = hashMsisdnSha256(FLEET_MASTER_PHONE_DIGITS);
      expect(hashA).toHaveLength(64);
      expect(hashA).toBe(hashB);
    });

    it('normalizes canonical phoneDigits and rejects malformed/double-prefixed IDs', () => {
      expect(isValidPhoneDigits(FLEET_MASTER_PHONE_DIGITS)).toBe(true);
      expect(isValidPhoneDigits('0123456')).toBe(false);
      expect(normalizePhoneDigits('+971505760056')).toBe(FLEET_MASTER_PHONE_DIGITS);
      expect(normalizePhoneDigits('0505760056')).toBe(FLEET_MASTER_PHONE_DIGITS);
      expect(normalizePhoneDigits('session-master')).toBe(FLEET_MASTER_PHONE_DIGITS);
      expect(normalizePhoneDigits('***0056')).toBe(FLEET_MASTER_PHONE_DIGITS);
      expect(normalizePhoneDigits('***9999')).toBeNull();
      expect(normalizePhoneDigits('session-session-971505760056')).toBeNull();
      expect(isDoublePrefixedSessionId('session-session-971505760056')).toBe(true);
      expect(isSovereignMasterPhone(FLEET_MASTER_PHONE_DIGITS)).toBe(true);
      expect(isSovereignMasterPhone('971501112233')).toBe(false);

      expect(() => assertCanonicalPhoneDigits('session-session-971505760056')).toThrowError(CanonicalIndexError);
      try {
        assertCanonicalPhoneDigits('session-session-971505760056');
      } catch (err) {
        expect((err as CanonicalIndexError).code).toBe('DOUBLE_PREFIX_FORBIDDEN');
      }
    });

    it('strips single leading session- for LocalAuth clientId and resolves canonical paths', () => {
      expect(formatPhoneSessionId(FLEET_MASTER_PHONE_DIGITS)).toBe(FLEET_MASTER_DISK_SESSION_ID);
      expect(toCanonicalLocalAuthClientId(FLEET_MASTER_DISK_SESSION_ID)).toBe(FLEET_MASTER_PHONE_DIGITS);
      expect(toCanonicalLocalAuthClientId('session-971501234567')).toBe('971501234567');
      expect(() => toCanonicalLocalAuthClientId('session-session-971505760056')).toThrowError(/Double-prefixed/);
      expect(() => toCanonicalLocalAuthClientId('')).toThrowError(/empty/);

      const root = createTempDir('wc-canonical-paths-');
      const authRoot = path.join(root, '.wwebjs_auth');
      const backupsRoot = path.join(root, '.wwebjs_auth_backups');

      expect(resolveCanonicalAuthDir(authRoot, FLEET_MASTER_PHONE_DIGITS)).toBe(
        path.join(authRoot, FLEET_MASTER_DISK_SESSION_ID),
      );
      expect(resolveCanonicalAuthDir(authRoot, '971501112233')).toBe(
        path.join(authRoot, 'session-971501112233'),
      );
      expect(() => resolveCanonicalAuthDir(authRoot, 'session-session-971501112233')).toThrowError(
        CanonicalIndexError,
      );

      const paths = resolveCanonicalSimPaths({
        phoneDigits: '971501112233',
        authRoot,
        backupsRoot,
        timestamp: 1700000000,
      });
      expect(paths.phoneDigits).toBe('971501112233');
      expect(paths.sessionId).toBe('session-971501112233');
      expect(paths.localAuthClientId).toBe('971501112233');
      expect(paths.authDir).toBe(path.join(authRoot, 'session-971501112233'));
      expect(paths.archivePath).toBe(path.join(backupsRoot, '971501112233.tar.gz'));
      expect(paths.sha256Path).toBe(path.join(backupsRoot, '971501112233.tar.gz.sha256'));
      expect(paths.quarantineArchivePath).toBe(
        path.join(backupsRoot, '.quarantine', '971501112233-1700000000.tar.gz'),
      );
      expect(paths.quarantineMetaPath).toBe(
        path.join(backupsRoot, '.quarantine', '971501112233-1700000000.quarantine.json'),
      );
    });

    it('sorts Master first and derives dynamic slot index via findIndex(phoneDigits)', () => {
      const sorted = sortFleetByPhoneDigits([
        { phoneDigits: '971589969886', roleTier: 'HUNTER' },
        { phoneDigits: '971501112233', roleTier: 'SERVANT' },
        { phoneDigits: FLEET_MASTER_PHONE_DIGITS, roleTier: 'SOVEREIGN_MASTER' },
      ]);
      expect(sorted.map((s) => s.phoneDigits)).toEqual([
        FLEET_MASTER_PHONE_DIGITS,
        '971501112233',
        '971589969886',
      ]);
      expect(resolveSimSlotIndex(sorted, FLEET_MASTER_PHONE_DIGITS)).toBe(0);
      expect(resolveSimSlotIndex(sorted, '971501112233')).toBe(1);
      expect(resolveSimSlotIndex(sorted, '971589969886')).toBe(2);
    });
  });

  describe('sessionIdCodec alignment', () => {
    it('supports phoneDigits / session-master and rejects session-session-*', () => {
      expect(isValidSessionId(FLEET_MASTER_SESSION_ID)).toBe(true);
      expect(isValidSessionId(FLEET_MASTER_DISK_SESSION_ID)).toBe(true);
      expect(isValidSessionId('session-971501234567')).toBe(true);
      expect(isValidSessionId('session-session-971505760056')).toBe(false);

      expect(normalizeSessionId('master')).toBe(FLEET_MASTER_DISK_SESSION_ID);
      expect(normalizeSessionId(FLEET_MASTER_SESSION_ID)).toBe(FLEET_MASTER_DISK_SESSION_ID);
      expect(toClientId(FLEET_MASTER_SESSION_ID)).toBe(FLEET_MASTER_PHONE_DIGITS);
      expect(toPhoneDigitsClientId('+971501234567')).toBe('971501234567');
      expect(toSessionDir('/tmp/.wwebjs_auth', FLEET_MASTER_PHONE_DIGITS)).toBe(
        path.join('/tmp/.wwebjs_auth', FLEET_MASTER_DISK_SESSION_ID),
      );
      expect(() => normalizeSessionId('session-session-971505760056')).toThrowError(/DOUBLE_PREFIX_FORBIDDEN/);

      expect(resolveCanonicalPhoneDigits('master', [FLEET_MASTER_PHONE_DIGITS])).toBe(FLEET_MASTER_PHONE_DIGITS);
      expect(resolveCanonicalPhoneDigits('***0056', [FLEET_MASTER_PHONE_DIGITS])).toBe(FLEET_MASTER_PHONE_DIGITS);
      expect(resolveCanonicalPhoneDigits('***9886', ['971589969886'])).toBe('971589969886');
      expect(resolveCanonicalPhoneDigits('session-session-971505760056', [FLEET_MASTER_PHONE_DIGITS])).toBeNull();
    });
  });

  describe('fleetCanonicalMigration.service (isolated os.tmpdir)', () => {
    it('migrates master alias to session-<phoneDigits>, retires double-prefix, and is idempotent', () => {
      const root = createTempDir('wc-fleet-migration-');
      const authRoot = path.join(root, '.wwebjs_auth');
      fs.mkdirSync(path.join(authRoot, FLEET_MASTER_SESSION_ID), { recursive: true });
      fs.mkdirSync(path.join(authRoot, 'session-971589969886'), { recursive: true });
      fs.mkdirSync(path.join(authRoot, 'session-session-971589969886'), { recursive: true });

      const legacyAccounts = [
        { id: FLEET_MASTER_PHONE_DIGITS, phoneNumber: '+971505760056', role: 'master' },
        { id: '971505760056-dup', phoneNumber: '+971505760056', role: 'servant' },
        { id: '971589969886', phoneNumber: '+971589969886', role: 'servant' },
      ];

      const dryRunResult = executeCanonicalSessionMigration({
        authRoot,
        dryRun: true,
        legacyAccounts,
      });
      expect(dryRunResult.dryRun).toBe(true);
      expect(dryRunResult.movedDirs).toEqual([]);
      expect(fs.existsSync(path.join(authRoot, FLEET_MASTER_SESSION_ID))).toBe(true);

      const firstRun = executeCanonicalSessionMigration({
        authRoot,
        timestampMs: 1700000001,
        legacyAccounts,
      });

      const master = firstRun.plan.policies.find((p) => p.phoneDigits === SOVEREIGN_MASTER_DIGITS);
      expect(master).toBeDefined();
      expect(master?.sessionId).toBe(FLEET_MASTER_DISK_SESSION_ID);
      expect(master?.roleTier).toBe('SOVEREIGN_MASTER');
      expect(master?.approvalStatus).toBe('APPROVED');
      expect(master?.isLocked).toBe(true);
      expect(master?.lockedReason).toBe(SOVEREIGN_MASTER_LOCKED_REASON);
      for (const feat of NINA_CAMPAIGN_FEATURES) {
        expect(master?.features[feat]).toBe(true);
      }

      expect(fs.existsSync(path.join(authRoot, FLEET_MASTER_DISK_SESSION_ID))).toBe(true);
      expect(firstRun.retiredDirs).toEqual(['session-session-971589969886']);
      expect(fs.existsSync(path.join(authRoot, 'session-session-971589969886'))).toBe(false);

      const secondRun = executeCanonicalSessionMigration({
        authRoot,
        legacyAccounts,
        existingPolicies: firstRun.plan.policies,
      });
      expect(secondRun.movedDirs).toEqual([]);
      expect(secondRun.retiredDirs).toEqual([]);
      expect(secondRun.plan.policies).toHaveLength(firstRun.plan.policies.length);
    });

    it('plans deduplicated phoneDigits ordering deterministically (Master first)', () => {
      const plan = planCanonicalSessionMigration({
        authRoot: '/tmp/auth',
        dirEntries: [FLEET_MASTER_SESSION_ID, 'session-971589969886', 'session-971503869886'],
        legacyAccounts: [
          { phoneNumber: '+971505760056', role: 'master' },
          { phoneNumber: '+971503869886', role: 'servant' },
        ],
      });
      expect(plan.policies.map((p) => p.phoneDigits)).toEqual([
        SOVEREIGN_MASTER_DIGITS,
        '971503869886',
        '971589969886',
      ]);
      expect(plan.policies[1]?.approvalStatus).toBe('PENDING');
      expect(plan.policies[1]?.roleTier).toBe('HUNTER');
    });
  });
});
