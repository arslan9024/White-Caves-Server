import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CanonicalIndexError,
  assertCanonicalSimIndex,
  formatCanonicalSessionId,
  formatCanonicalSimId,
  hashMsisdnSha256,
  isDoublePrefixedSessionId,
  maskMsisdnAeg043p,
  parseCanonicalSimIndex,
  resolveCanonicalAuthDir,
  resolveCanonicalSimPaths,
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
  UNDER_REVIEW_LOCKED_REASON,
  UNDER_REVIEW_RESERVED_DIGITS,
} from './fleetRoles.constants.js';
import {
  isValidSessionId,
  normalizeSessionId,
  resolveCanonicalSimId,
  toClientId,
  toSessionDir,
} from '../sessionIdCodec.fp.js';
import {
  resolveCanonicalSessionId,
  SessionIdValidationError,
} from '../recovery/sessionIdCodec.fp.js';
import { LEGACY_WWEBJS_DIR, SESSION_ROOT_DIR, migrateLegacyWwebjsAuthDirs } from '../sessionPaths.service.js';
import { CANONICAL_10_SIM_FLEET, PRIMARY_MASTER_PHONE } from '../leasingSimOutreachFormula.js';
import {
  loadPoolAccountsConfig,
  removePoolAccountBySim,
  syncPoolAccountFromPolicy,
} from '../lindaPoolAccountsConfig.js';
import { getActiveDeduplicatedHunterAccounts, NINA_HUNTER_FLEET } from '../../nina/ninaHunterFleetConfig.js';
import { FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_SESSION_ID } from '../fleet.constants.js';

describe('M1: Canonical sim-0..N Codec, AEG-043-P Masking, Deduplication & Migration', () => {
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

    it('parses strict 0-based canonical sim-0..N indices and rejects malformed/double-prefixed IDs', () => {
      expect(parseCanonicalSimIndex(0)).toBe(0);
      expect(parseCanonicalSimIndex('0')).toBe(0);
      expect(parseCanonicalSimIndex('sim-0')).toBe(0);
      expect(parseCanonicalSimIndex('session-sim-0')).toBe(0);
      expect(parseCanonicalSimIndex('sim-14')).toBe(14);
      expect(parseCanonicalSimIndex('session-sim-14')).toBe(14);

      expect(parseCanonicalSimIndex(-1)).toBeNull();
      expect(parseCanonicalSimIndex('sim-01')).toBeNull();
      expect(parseCanonicalSimIndex('session-sim-01')).toBeNull();
      expect(parseCanonicalSimIndex('session-session-sim-0')).toBeNull();
      expect(isDoublePrefixedSessionId('session-session-971505760056')).toBe(true);

      expect(() => assertCanonicalSimIndex('session-session-sim-1')).toThrowError(CanonicalIndexError);
      try {
        assertCanonicalSimIndex('session-session-sim-1');
      } catch (err) {
        expect((err as CanonicalIndexError).code).toBe('DOUBLE_PREFIX_FORBIDDEN');
      }
    });

    it('strips single leading session- for LocalAuth clientId and resolves canonical paths', () => {
      expect(formatCanonicalSimId(0)).toBe('sim-0');
      expect(formatCanonicalSessionId(0)).toBe('session-sim-0');
      expect(toCanonicalLocalAuthClientId('session-sim-0')).toBe('sim-0');
      expect(toCanonicalLocalAuthClientId('sim-7')).toBe('sim-7');
      expect(() => toCanonicalLocalAuthClientId('session-session-sim-0')).toThrowError(/Double-prefixed/);
      expect(() => toCanonicalLocalAuthClientId('')).toThrowError(/empty/);

      const root = createTempDir('wc-canonical-paths-');
      const authRoot = path.join(root, '.wwebjs_auth');
      const backupsRoot = path.join(root, '.wwebjs_auth_backups');

      expect(resolveCanonicalAuthDir(authRoot, 0)).toBe(path.join(authRoot, 'session-sim-0'));
      expect(resolveCanonicalAuthDir(authRoot, 'sim-3')).toBe(path.join(authRoot, 'session-sim-3'));
      expect(() => resolveCanonicalAuthDir(authRoot, 'session-session-sim-3')).toThrowError(
        CanonicalIndexError,
      );

      const paths = resolveCanonicalSimPaths({
        simIndexOrId: 2,
        authRoot,
        backupsRoot,
        timestamp: 1700000000,
      });
      expect(paths.simIndex).toBe(2);
      expect(paths.simId).toBe('sim-2');
      expect(paths.sessionId).toBe('session-sim-2');
      expect(paths.localAuthClientId).toBe('sim-2');
      expect(paths.authDir).toBe(path.join(authRoot, 'session-sim-2'));
      expect(paths.archivePath).toBe(path.join(backupsRoot, 'sim-2.tar.gz'));
      expect(paths.sha256Path).toBe(path.join(backupsRoot, 'sim-2.tar.gz.sha256'));
      expect(paths.quarantineArchivePath).toBe(
        path.join(backupsRoot, '.quarantine', 'sim-2-1700000000.tar.gz'),
      );
      expect(paths.quarantineMetaPath).toBe(
        path.join(backupsRoot, '.quarantine', 'sim-2-1700000000.quarantine.json'),
      );
    });
  });

  describe('sessionIdCodec & sessionPaths alignment', () => {
    it('supports sim-0..N / session-sim-0..N and rejects session-session-* in both codecs', () => {
      expect(isValidSessionId('sim-0')).toBe(true);
      expect(isValidSessionId('session-sim-0')).toBe(true);
      expect(isValidSessionId('session-sim-12')).toBe(true);
      expect(isValidSessionId('session-sim-00')).toBe(false);
      expect(isValidSessionId('session-sim-01')).toBe(false);
      expect(isValidSessionId('sim-01')).toBe(false);
      expect(isValidSessionId('session-session-sim-0')).toBe(false);

      expect(normalizeSessionId('sim-0')).toBe('session-sim-0');
      expect(normalizeSessionId('session-sim-0')).toBe('session-sim-0');
      expect(toClientId('sim-0')).toBe('sim-0');
      expect(toClientId('session-sim-0')).toBe('sim-0');
      expect(toSessionDir('/tmp/.wwebjs_auth', 'sim-0')).toBe(path.join('/tmp/.wwebjs_auth', 'session-sim-0'));
      expect(() => normalizeSessionId('session-sim-01')).toThrowError(/Invalid sessionId format/);
      expect(() => normalizeSessionId('session-session-sim-0')).toThrowError(/DOUBLE_PREFIX_FORBIDDEN/);

      expect(resolveCanonicalSimId('sim-0', ['session-sim-0'])).toBe('session-sim-0');
      expect(resolveCanonicalSimId('session-sim-01', ['session-sim-1'])).toBeNull();
      expect(resolveCanonicalSimId('master', ['session-sim-0'])).toBe('session-sim-0');
      expect(resolveCanonicalSimId('***0056', ['session-sim-0'])).toBe('session-sim-0');
      expect(resolveCanonicalSimId(FLEET_MASTER_PHONE_DIGITS, ['session-sim-0'])).toBe('session-sim-0');
      expect(resolveCanonicalSimId('session-session-sim-0', ['session-sim-0'])).toBeNull();

      expect(resolveCanonicalSessionId('sim-0')).toBe('session-sim-0');
      expect(resolveCanonicalSessionId('session-sim-3')).toBe('session-sim-3');
      expect(() => resolveCanonicalSessionId('session-session-sim-0')).toThrowError(SessionIdValidationError);
    });

    it('keeps canonical session-sim-* and UNDER_REVIEW dirs in .wwebjs_auth during legacy migration', () => {
      const base = createTempDir('wc-paths-canonical-');
      const legacyAuth = path.join(base, LEGACY_WWEBJS_DIR);
      fs.mkdirSync(path.join(legacyAuth, 'session-sim-0'), { recursive: true });
      fs.mkdirSync(path.join(legacyAuth, `session-${UNDER_REVIEW_RESERVED_DIGITS[0]}`), {
        recursive: true,
      });
      fs.mkdirSync(path.join(legacyAuth, 'session-971589969886'), { recursive: true });

      const result = migrateLegacyWwebjsAuthDirs(base);
      expect(result.migratedSessions).toEqual(['session-971589969886']);
      expect(fs.existsSync(path.join(legacyAuth, 'session-sim-0'))).toBe(true);
      expect(fs.existsSync(path.join(legacyAuth, `session-${UNDER_REVIEW_RESERVED_DIGITS[0]}`))).toBe(true);
      expect(fs.existsSync(path.join(base, SESSION_ROOT_DIR, 'session-971589969886'))).toBe(true);
    });
  });

  describe('fleetCanonicalMigration.fp (isolated os.tmpdir)', () => {
    it('migrates master to sim-0, deduplicates legacy dirs to sim-1..N, retires double-prefix, isolates UNDER_REVIEW, and is idempotent', () => {
      const root = createTempDir('wc-fleet-migration-');
      const authRoot = path.join(root, '.wwebjs_auth');
      fs.mkdirSync(path.join(authRoot, `session-${SOVEREIGN_MASTER_DIGITS}`), { recursive: true });
      fs.mkdirSync(path.join(authRoot, `session-${UNDER_REVIEW_RESERVED_DIGITS[0]}`), { recursive: true });
      fs.mkdirSync(path.join(authRoot, 'session-971589969886'), { recursive: true });
      fs.mkdirSync(path.join(authRoot, 'session-session-971589969886'), { recursive: true });

      // Dry-run does not mutate disk
      const dryRunResult = executeCanonicalSessionMigration({
        authRoot,
        dryRun: true,
        legacyAccounts: [
          { id: 'sim-01-master', phoneNumber: '+971505760056', role: 'master' },
          { id: 'sim-03-hunter', phoneNumber: '+971505760056', role: 'servant' }, // duplicate master
          { id: 'sim-04-hunter', phoneNumber: '+971589969886', role: 'servant' },
        ],
      });
      expect(dryRunResult.dryRun).toBe(true);
      expect(dryRunResult.movedDirs).toEqual([]);
      expect(fs.existsSync(path.join(authRoot, `session-${SOVEREIGN_MASTER_DIGITS}`))).toBe(true);

      // Real run on isolated tmpdir
      const firstRun = executeCanonicalSessionMigration({
        authRoot,
        timestampMs: 1700000001,
        legacyAccounts: [
          { id: 'sim-01-master', phoneNumber: '+971505760056', role: 'master' },
          { id: 'sim-03-hunter', phoneNumber: '+971505760056', role: 'servant' },
          { id: 'sim-04-hunter', phoneNumber: '+971589969886', role: 'servant' },
        ],
      });

      const sim0 = firstRun.plan.policies.find((p) => p.simIndex === 0);
      expect(sim0).toBeDefined();
      expect(sim0?.simId).toBe('sim-0');
      expect(sim0?.sessionId).toBe('session-sim-0');
      expect(sim0?.roleTier).toBe('SOVEREIGN_MASTER');
      expect(sim0?.approvalStatus).toBe('APPROVED');
      expect(sim0?.isLocked).toBe(true);
      expect(sim0?.lockedReason).toBe(SOVEREIGN_MASTER_LOCKED_REASON);
      for (const feat of NINA_CAMPAIGN_FEATURES) {
        expect(sim0?.features[feat]).toBe(true);
      }

      const underReviewPolicy = firstRun.plan.policies.find((p) => p.maskedMsisdn === '***6136');
      expect(underReviewPolicy).toBeDefined();
      expect(underReviewPolicy?.approvalStatus).toBe('UNDER_REVIEW');
      expect(underReviewPolicy?.isLocked).toBe(true);
      expect(underReviewPolicy?.lockedReason).toBe(UNDER_REVIEW_LOCKED_REASON);
      for (const feat of NINA_CAMPAIGN_FEATURES) {
        expect(underReviewPolicy?.features[feat]).toBe(false);
      }

      // UNDER_REVIEW folder was NEVER moved or deleted
      expect(fs.existsSync(path.join(authRoot, `session-${UNDER_REVIEW_RESERVED_DIGITS[0]}`))).toBe(true);
      // Master and hunter moved to canonical session-sim-0 and session-sim-2 (or sequential non-colliding index)
      expect(fs.existsSync(path.join(authRoot, 'session-sim-0'))).toBe(true);
      expect(firstRun.retiredDirs).toEqual(['session-session-971589969886']);
      expect(fs.existsSync(path.join(authRoot, 'session-session-971589969886'))).toBe(false);

      // Idempotent second run (both with and without existingPolicies) moves nothing and creates no duplicate/phantom SIM
      const legacyArg = [
        { id: 'sim-01-master', phoneNumber: '+971505760056', role: 'master' as const },
        { id: 'sim-03-hunter', phoneNumber: '+971505760056', role: 'servant' as const },
        { id: 'sim-04-hunter', phoneNumber: '+971589969886', role: 'servant' as const },
      ];
      const secondRunWithExisting = executeCanonicalSessionMigration({
        authRoot,
        legacyAccounts: legacyArg,
        existingPolicies: firstRun.plan.policies,
      });
      expect(secondRunWithExisting.movedDirs).toEqual([]);
      expect(secondRunWithExisting.retiredDirs).toEqual([]);
      expect(secondRunWithExisting.plan.policies).toHaveLength(firstRun.plan.policies.length);

      const secondRunWithoutExisting = executeCanonicalSessionMigration({
        authRoot,
        legacyAccounts: legacyArg,
      });
      expect(secondRunWithoutExisting.movedDirs).toEqual([]);
      expect(secondRunWithoutExisting.plan.policies).toHaveLength(firstRun.plan.policies.length);
    });

    it('plans deduplicated sequential sim-1..N indices deterministically', () => {
      const plan = planCanonicalSessionMigration({
        authRoot: '/tmp/auth',
        dirEntries: [FLEET_MASTER_SESSION_ID, 'session-971503869886', 'session-971589969886'],
        legacyAccounts: [
          { id: 'sim-01-master', phoneNumber: '+971505760056', role: 'master' },
          { id: 'sim-02-hunter', phoneNumber: '+971503869886', role: 'servant' },
        ],
      });
      expect(plan.policies.map((p) => p.simId)).toEqual(['sim-0', 'sim-1', 'sim-2']);
      expect(plan.policies[1]?.approvalStatus).toBe('PENDING');
      expect(plan.policies[1]?.roleTier).toBe('HUNTER');
    });
  });

  describe('Legacy duplicate phone cleanup & PoolAccountConfig sync', () => {
    it('eliminates duplicate +971505760056 from CANONICAL_10_SIM_FLEET while keeping 10 lines', () => {
      expect(CANONICAL_10_SIM_FLEET).toHaveLength(10);
      const masterOccurrences = CANONICAL_10_SIM_FLEET.filter(
        (s) => s.phoneNumber === PRIMARY_MASTER_PHONE,
      );
      expect(masterOccurrences).toHaveLength(1);
      expect(masterOccurrences[0]?.id).toBe('sim-01-master');
    });

    it('deduplicates PoolAccountConfig and syncs add/update/delete to temp config file', () => {
      const root = createTempDir('wc-pool-sync-');
      const configPath = path.join(root, 'whatsapp-accounts.json');

      const defaults = loadPoolAccountsConfig(configPath);
      expect(defaults).toHaveLength(10);

      const added = syncPoolAccountFromPolicy(
        {
          simIndex: 11,
          simId: 'sim-11',
          sessionId: 'session-sim-11',
          displayName: 'Hunter SIM 11',
          roleTier: 'HUNTER',
        },
        { phoneNumber: '+971501112233', configPath },
      );
      expect(added.some((a) => a.id === 'sim-11' && a.sessionId === 'session-sim-11')).toBe(true);

      const afterDeleteMasterAttempt = removePoolAccountBySim('sim-0', { configPath });
      expect(afterDeleteMasterAttempt.some((a) => a.phoneNumber === PRIMARY_MASTER_PHONE)).toBe(true);

      const afterDeleteSim11 = removePoolAccountBySim('sim-11', { configPath });
      expect(afterDeleteSim11.some((a) => a.id === 'sim-11')).toBe(false);
    });

    it('preserves NINA_HUNTER_FLEET length 7 with zero duplicate +971505760056 while filtering UNDER_REVIEW in getActiveDeduplicatedHunterAccounts', () => {
      expect(NINA_HUNTER_FLEET).toHaveLength(7);
      expect(NINA_HUNTER_FLEET.filter((a) => a.phoneNumber === PRIMARY_MASTER_PHONE)).toHaveLength(1);
      expect(NINA_HUNTER_FLEET.find((a) => a.id === 'sim-03-hunter')?.phoneNumber).toBe('+971505110636');
      const active = getActiveDeduplicatedHunterAccounts();
      expect(active.some((a) => a.digits === '971563616136')).toBe(false);
      expect(active.filter((a) => a.digits === SOVEREIGN_MASTER_DIGITS)).toHaveLength(1);
      expect(active.find((a) => a.digits === SOVEREIGN_MASTER_DIGITS)?.isPrimaryMaster).toBe(true);
    });
  });
});
