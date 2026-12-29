/**
 * ============================================================================
 * AEGIS V6.0 — ORPHANED SESSION QUARANTINE & CLEANUP SCRIPT
 * ============================================================================
 * Run dry-run first:  npx tsx scripts/cleanup-orphaned-sessions.ts
 * Execute cleanup:    npx tsx scripts/cleanup-orphaned-sessions.ts --apply
 *
 * Rules Enforced:
 *  - AEG-042   : Strictly < 350 lines, 12-Way separation (constants + fp + runner)
 *  - AEG-043-P : Never logs full MSISDNs (masks all phone numbers to ***XXXX)
 *  - Guardrail : Never touches UNDER_REVIEW policies, Master ***0056, or linda-outreach-control
 *  - Safety    : Quarantines orphaned .wwebjs_auth dirs instead of hard rmSync
 * ============================================================================
 */

import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { QUARANTINE_DIR_NAME } from '../server/services/whatsapp/sessionVaultIntegrity.service.js';
import {
  assertNotProtectedFleetTarget,
  buildProtectedTargetSet,
} from '../server/services/whatsapp/sovereignMasterGate.fp.js';
import {
  APPLY_FLAG,
  AUTH_BASE_DIR_NAME,
  SECRETS_ENV_RELATIVE_PATH,
} from './cleanupOrphanedSessions.constants.js';
import {
  collectProtectedSessionIds,
  isOrphanedAuthDirName,
  isOrphanedSessionRecord,
  maskPhone,
} from './cleanupOrphanedSessions.fp.js';

if (!process.env.DATABASE_URL) {
  dotenv.config({ path: path.resolve(process.cwd(), SECRETS_ENV_RELATIVE_PATH) });
}

async function run(): Promise<void> {
  const apply = process.argv.includes(APPLY_FLAG);
  const prisma = new PrismaClient();
  const authBaseDir = path.resolve(process.cwd(), AUTH_BASE_DIR_NAME);
  const quarantineDir = path.resolve(process.cwd(), QUARANTINE_DIR_NAME);

  console.log(`[session-cleanup] Mode: ${apply ? 'APPLY (LIVE)' : 'DRY-RUN (READ-ONLY)'}`);

  try {
    const [sessions, policies] = await Promise.all([
      prisma.whatsAppFleetSession.findMany({
        select: {
          id: true,
          phoneDigits: true,
          sessionId: true,
          state: true,
          authDirPath: true,
          sim: {
            select: {
              phoneDigits: true,
              phoneE164: true,
            },
          },
        },
      }),
      prisma.fleetSimPolicy.findMany({
        select: {
          phoneDigits: true,
          sessionId: true,
          maskedMsisdn: true,
          roleTier: true,
          approvalStatus: true,
          isLocked: true,
        },
      }),
    ]);

    const protectedSessionIds = collectProtectedSessionIds(
      policies,
      sessions,
      buildProtectedTargetSet(policies),
    );

    const orphaned = sessions.filter(
      (s) =>
        !protectedSessionIds.has(s.sessionId.trim().toLowerCase()) &&
        !(s.phoneDigits && protectedSessionIds.has(s.phoneDigits.trim().toLowerCase())) &&
        isOrphanedSessionRecord(s),
    );
    console.log(
      `[session-cleanup] Scanned ${sessions.length} DB session(s) (${policies.length} policy guard(s)); found ${orphaned.length} orphaned.`,
    );

    for (const record of orphaned) {
      assertNotProtectedFleetTarget(record.sessionId, policies, 'db-delete');
      if (record.phoneDigits) {
        assertNotProtectedFleetTarget(record.phoneDigits, policies, 'db-delete');
      }
      const masked = maskPhone(record.sim?.phoneE164 ?? record.phoneDigits);
      console.log(
        `  -> Target DB Record: id=${record.id} phone=${masked} sessionId="${record.sessionId}" state=${record.state}`,
      );

      if (apply) {
        const deletedEvents = await prisma.whatsAppSessionEventLog.deleteMany({
          where: { sessionId: record.sessionId },
        });
        await prisma.whatsAppFleetSession.delete({ where: { id: record.id } });
        console.log(
          `     [DELETED] Removed DB record ${record.id} and ${deletedEvents.count} event log(s)`,
        );
      }
    }

    let orphanedDirCount = 0;
    if (fs.existsSync(authBaseDir)) {
      const entries = fs.readdirSync(authBaseDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        if (!isOrphanedAuthDirName(entry.name, protectedSessionIds)) continue;

        assertNotProtectedFleetTarget(entry.name, policies, 'auth-dir-quarantine');
        orphanedDirCount += 1;
        const sourcePath = path.join(authBaseDir, entry.name);
        const targetPath = path.join(quarantineDir, `${entry.name}-${Date.now()}`);
        console.log(`  -> Target Auth Dir: ${entry.name} -> ${QUARANTINE_DIR_NAME}/`);

        if (apply) {
          fs.mkdirSync(quarantineDir, { recursive: true });
          fs.renameSync(sourcePath, targetPath);
          console.log(`     [QUARANTINED] Moved ${entry.name} to ${path.basename(targetPath)}`);
        }
      }
    }

    if (!apply && (orphaned.length > 0 || orphanedDirCount > 0)) {
      console.log(`\n[session-cleanup] Re-run with \`${APPLY_FLAG}\` to execute cleanup.`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

run().catch((err: unknown) => {
  console.error('[session-cleanup] Fatal error:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
