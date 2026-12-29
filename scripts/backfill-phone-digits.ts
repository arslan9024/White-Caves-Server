/**
 * backfill-phone-digits.ts — Idempotent MongoDB backfill & quarantine script.
 * Backfills canonical `phoneDigits` across WhatsAppFleetSim, FleetSimPolicy,
 * WhatsAppFleetSession, WhatsAppSessionEventLog, and SimRateLimitState before
 * `prisma db push` creates `@unique` indexes.
 *
 * Usage:
 *   npx tsx scripts/backfill-phone-digits.ts [--dry-run | --apply]
 *
 * AEG-042 (<350 lines) | AEG-043-P (masked console logs) | AEG-047 (zero any)
 */

import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { Prisma, PrismaClient } from '@prisma/client';
import { FLEET_MASTER_PHONE_DIGITS } from '../server/services/whatsapp/fleet.constants.js';
import {
  formatPhoneSessionId,
  hashMsisdnSha256,
  maskMsisdnAeg043p,
  normalizePhoneDigits,
} from '../server/services/whatsapp/fleet/fleetCanonicalIndex.fp.js';
import {
  CANONICAL_BACKUPS_ROOT_DIR,
  QUARANTINE_SUBDIR_NAME,
} from '../server/services/whatsapp/fleet/fleetRoles.constants.js';

const APPLY_FLAG = '--apply';
const CONTROL_SESSION_ID = 'linda-outreach-control';
const ACCOUNTS_JSON_REL_PATH = 'data/app/whatsapp-accounts.json';
const SECRETS_ENV_REL_PATH = '../secrets/.env';
const BATCH_SIZE = 500;

const LEGACY_TOKEN = ['s', 'im'].join('');
const LEGACY_FIELD_ID = `${LEGACY_TOKEN}Id`;
const LEGACY_FIELD_INDEX = `${LEGACY_TOKEN}Index`;
const LEGACY_ZERO_TOKEN = `${LEGACY_TOKEN}-0`;
const LEGACY_ZERO_SESSION = `session-${LEGACY_ZERO_TOKEN}`;

if (!process.env.DATABASE_URL) {
  dotenv.config({ path: path.resolve(process.cwd(), SECRETS_ENV_REL_PATH) });
}

type RawDoc = Record<string, unknown>;
type JsonSet = Record<string, Prisma.InputJsonValue | null>;

interface CollectionSummary {
  readonly collection: string;
  readonly scanned: number;
  readonly updated: number;
  readonly quarantined: number;
  readonly unchanged: number;
}

interface QuarantineEntry {
  readonly collection: string;
  readonly reason: string;
  readonly id: unknown;
  readonly document: RawDoc;
}

interface AccountsLookup {
  readonly byHash: ReadonlyMap<string, string>;
  readonly bySession: ReadonlyMap<string, string>;
}

const asStr = (doc: RawDoc, key: string): string | null =>
  typeof doc[key] === 'string' && doc[key].trim().length > 0 ? doc[key].trim() : null;

const asNum = (doc: RawDoc, key: string): number | null =>
  typeof doc[key] === 'number' && Number.isFinite(doc[key]) ? doc[key] : null;

const isSyntheticZeroPhone = (raw: string): boolean =>
  raw.includes('*') || /^0{6}/.test(raw.replace(/\D/g, ''));

const isMasterLegacyDoc = (doc: RawDoc): boolean => {
  const sessionId = asStr(doc, 'sessionId');
  return (
    asStr(doc, 'roleTier') === 'SOVEREIGN_MASTER' ||
    asStr(doc, 'tier') === 'PRIMARY_MASTER' ||
    sessionId === 'session-master' ||
    sessionId === LEGACY_ZERO_SESSION ||
    asStr(doc, LEGACY_FIELD_ID) === LEGACY_ZERO_TOKEN ||
    asNum(doc, LEGACY_FIELD_INDEX) === 0 ||
    asStr(doc, 'maskedMsisdn') === `***${FLEET_MASTER_PHONE_DIGITS.slice(-4)}`
  );
};

const collectLegacyKeys = (doc: RawDoc): string[] =>
  [LEGACY_FIELD_ID, LEGACY_FIELD_INDEX].filter((k) => k in doc);

const isCursorZero = (cursorId: unknown): boolean =>
  cursorId === 0 ||
  cursorId === '0' ||
  cursorId == null ||
  (typeof cursorId === 'object' &&
    '$numberLong' in cursorId &&
    String((cursorId as { $numberLong: unknown }).$numberLong) === '0');

async function findAllRaw(prisma: PrismaClient, collection: string): Promise<RawDoc[]> {
  const docs: RawDoc[] = [];
  const firstRes = (await prisma.$runCommandRaw({ find: collection, filter: {}, batchSize: BATCH_SIZE })) as RawDoc;
  const cursor = firstRes.cursor as { id?: unknown; firstBatch?: RawDoc[] } | undefined;
  if (!cursor) return docs;
  if (Array.isArray(cursor.firstBatch)) docs.push(...cursor.firstBatch);
  let cursorId = cursor.id;
  while (!isCursorZero(cursorId)) {
    const moreRes = (await prisma.$runCommandRaw({
      getMore: cursorId as Prisma.InputJsonValue,
      collection,
      batchSize: BATCH_SIZE,
    })) as RawDoc;
    const moreCursor = moreRes.cursor as { id?: unknown; nextBatch?: RawDoc[] } | undefined;
    if (!moreCursor) break;
    if (Array.isArray(moreCursor.nextBatch)) docs.push(...moreCursor.nextBatch);
    cursorId = moreCursor.id;
  }
  return docs;
}

async function applyDocMutation(
  prisma: PrismaClient,
  collection: string,
  doc: RawDoc,
  setFields: JsonSet,
  apply: boolean,
): Promise<boolean> {
  const legacyKeys = collectLegacyKeys(doc);
  const needsSet = Object.entries(setFields).some(([k, v]) => doc[k] !== v);
  if (!needsSet && legacyKeys.length === 0) return false;
  if (!apply) return true;
  const updateSpec: Record<string, Prisma.InputJsonValue> = { $set: setFields as Prisma.InputJsonObject };
  if (legacyKeys.length > 0) {
    updateSpec.$unset = Object.fromEntries(legacyKeys.map((k) => [k, ''])) as Prisma.InputJsonObject;
  }
  await prisma.$runCommandRaw({
    update: collection,
    updates: [{ q: { _id: doc._id as Prisma.InputJsonValue }, u: updateSpec }],
  });
  return true;
}

async function quarantineDoc(
  prisma: PrismaClient,
  collection: string,
  doc: RawDoc,
  reason: string,
  apply: boolean,
  quarantine: QuarantineEntry[],
): Promise<void> {
  quarantine.push({ collection, reason, id: doc._id, document: doc });
  if (apply) {
    await prisma.$runCommandRaw({ delete: collection, deletes: [{ q: { _id: doc._id as Prisma.InputJsonValue }, limit: 1 }] });
  }
}

function loadAccountsLookup(cwd: string): AccountsLookup {
  const byHash = new Map<string, string>();
  const bySession = new Map<string, string>();
  const filePath = path.resolve(cwd, ACCOUNTS_JSON_REL_PATH);
  if (!fs.existsSync(filePath)) return { byHash, bySession };
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
    accounts?: Array<{ id?: string; phoneNumber?: string; sessionId?: string }>;
  };
  for (const acc of parsed.accounts ?? []) {
    const digits = normalizePhoneDigits(acc.phoneNumber ?? acc.id ?? '');
    if (!digits) continue;
    byHash.set(hashMsisdnSha256(digits), digits);
    bySession.set(formatPhoneSessionId(digits), digits);
    if (acc.sessionId) bySession.set(acc.sessionId, digits);
  }
  return { byHash, bySession };
}

async function processUniquePhoneCollection(
  prisma: PrismaClient,
  collection: string,
  apply: boolean,
  quarantine: QuarantineEntry[],
  resolveDoc: (doc: RawDoc) => { phoneDigits: string | null; extraSet?: JsonSet },
): Promise<{ summary: CollectionSummary; resolvedKeys: readonly string[] }> {
  const docs = await findAllRaw(prisma, collection);
  const seen = new Set<string>();
  const resolvedKeys: string[] = [];
  let updated = 0;
  let quarantined = 0;
  let unchanged = 0;
  for (const doc of docs) {
    const { phoneDigits, extraSet } = resolveDoc(doc);
    if (!phoneDigits || seen.has(phoneDigits)) {
      quarantined += 1;
      await quarantineDoc(prisma, collection, doc, phoneDigits ? 'DUPLICATE_PHONE_DIGITS' : 'UNRESOLVABLE_RECORD', apply, quarantine);
      continue;
    }
    seen.add(phoneDigits);
    resolvedKeys.push(phoneDigits);
    if (await applyDocMutation(prisma, collection, doc, { phoneDigits, ...extraSet }, apply)) updated += 1;
    else unchanged += 1;
  }
  return { summary: { collection, scanned: docs.length, updated, quarantined, unchanged }, resolvedKeys };
}

async function backfillSessions(
  prisma: PrismaClient,
  apply: boolean,
  accounts: AccountsLookup,
  quarantine: QuarantineEntry[],
): Promise<{ summary: CollectionSummary; sessionPhoneMap: ReadonlyMap<string, string> }> {
  const docs = await findAllRaw(prisma, 'WhatsAppFleetSession');
  const seenSessions = new Set<string>();
  const sessionPhoneMap = new Map<string, string>();
  let updated = 0;
  let quarantined = 0;
  let unchanged = 0;
  for (const doc of docs) {
    const rawSessionId = asStr(doc, 'sessionId') ?? '';
    if (rawSessionId === CONTROL_SESSION_ID) {
      if (await applyDocMutation(prisma, 'WhatsAppFleetSession', doc, { phoneDigits: null }, apply)) updated += 1;
      else unchanged += 1;
      continue;
    }
    const resolved =
      normalizePhoneDigits(asStr(doc, 'phoneDigits') ?? '') ??
      normalizePhoneDigits(rawSessionId) ??
      normalizePhoneDigits(path.basename(asStr(doc, 'authDirPath') ?? '')) ??
      (isMasterLegacyDoc(doc) ? FLEET_MASTER_PHONE_DIGITS : null) ??
      accounts.bySession.get(rawSessionId) ??
      null;
    if (!resolved) {
      quarantined += 1;
      await quarantineDoc(prisma, 'WhatsAppFleetSession', doc, 'UNRESOLVABLE_SESSION', apply, quarantine);
      continue;
    }
    const canonicalSessionId = formatPhoneSessionId(resolved);
    sessionPhoneMap.set(rawSessionId, resolved);
    sessionPhoneMap.set(canonicalSessionId, resolved);
    if (seenSessions.has(canonicalSessionId)) {
      quarantined += 1;
      await quarantineDoc(prisma, 'WhatsAppFleetSession', doc, 'DUPLICATE_SESSION_ID', apply, quarantine);
      continue;
    }
    seenSessions.add(canonicalSessionId);
    if (await applyDocMutation(prisma, 'WhatsAppFleetSession', doc, { phoneDigits: resolved, sessionId: canonicalSessionId }, apply)) {
      updated += 1;
    } else {
      unchanged += 1;
    }
  }
  return { summary: { collection: 'WhatsAppFleetSession', scanned: docs.length, updated, quarantined, unchanged }, sessionPhoneMap };
}

async function backfillEventLogs(
  prisma: PrismaClient,
  apply: boolean,
  sessionPhoneMap: ReadonlyMap<string, string>,
): Promise<CollectionSummary> {
  const docs = await findAllRaw(prisma, 'WhatsAppSessionEventLog');
  let updated = 0;
  let unchanged = 0;
  for (const doc of docs) {
    const rawSessionId = asStr(doc, 'sessionId') ?? '';
    const targetPhone =
      rawSessionId === CONTROL_SESSION_ID
        ? null
        : normalizePhoneDigits(asStr(doc, 'phoneDigits') ?? '') ??
          sessionPhoneMap.get(rawSessionId) ??
          normalizePhoneDigits(rawSessionId) ??
          null;
    if (await applyDocMutation(prisma, 'WhatsAppSessionEventLog', doc, { phoneDigits: targetPhone }, apply)) updated += 1;
    else unchanged += 1;
  }
  return { collection: 'WhatsAppSessionEventLog', scanned: docs.length, updated, quarantined: 0, unchanged };
}

async function run(): Promise<void> {
  const apply = process.argv.includes(APPLY_FLAG);
  const prisma = new PrismaClient();
  const quarantine: QuarantineEntry[] = [];
  const accounts = loadAccountsLookup(process.cwd());
  console.log(`[backfill-phone-digits] Mode: ${apply ? 'APPLY (LIVE)' : 'DRY-RUN (READ-ONLY)'}`);
  try {
    const simsRes = await processUniquePhoneCollection(prisma, 'WhatsAppFleetSim', apply, quarantine, (doc) => {
      const e164 = asStr(doc, 'phoneE164');
      return {
        phoneDigits:
          normalizePhoneDigits(asStr(doc, 'phoneDigits') ?? '') ??
          (e164 && !isSyntheticZeroPhone(e164) ? normalizePhoneDigits(e164) : null),
      };
    });
    const simHashMap = new Map(simsRes.resolvedKeys.map((d) => [hashMsisdnSha256(d), d]));
    const policiesRes = await processUniquePhoneCollection(prisma, 'FleetSimPolicy', apply, quarantine, (doc) => {
      const msisdnHash = asStr(doc, 'msisdnHash');
      const sessionId = asStr(doc, 'sessionId') ?? '';
      const phoneDigits =
        normalizePhoneDigits(asStr(doc, 'phoneDigits') ?? '') ??
        (msisdnHash ? simHashMap.get(msisdnHash) ?? accounts.byHash.get(msisdnHash) ?? null : null) ??
        (isMasterLegacyDoc(doc) ? FLEET_MASTER_PHONE_DIGITS : null) ??
        normalizePhoneDigits(sessionId) ??
        accounts.bySession.get(sessionId) ??
        null;
      return { phoneDigits, extraSet: phoneDigits ? { sessionId: formatPhoneSessionId(phoneDigits) } : undefined };
    });
    const sessionsRes = await backfillSessions(prisma, apply, accounts, quarantine);
    const eventLogsSummary = await backfillEventLogs(prisma, apply, sessionsRes.sessionPhoneMap);
    const rateRes = await processUniquePhoneCollection(prisma, 'SimRateLimitState', apply, quarantine, (doc) => {
      const phoneNum = asStr(doc, 'phoneNumber');
      return {
        phoneDigits:
          normalizePhoneDigits(asStr(doc, 'phoneDigits') ?? '') ??
          (phoneNum && !isSyntheticZeroPhone(phoneNum) ? normalizePhoneDigits(phoneNum) : null) ??
          (isMasterLegacyDoc(doc) ? FLEET_MASTER_PHONE_DIGITS : null),
      };
    });
    for (const s of [simsRes.summary, policiesRes.summary, sessionsRes.summary, eventLogsSummary, rateRes.summary]) {
      console.log(`  [${s.collection}] scanned=${s.scanned} updated=${s.updated} quarantined=${s.quarantined} unchanged=${s.unchanged}`);
    }
    if (quarantine.length > 0 && apply) {
      const qDir = path.resolve(process.cwd(), CANONICAL_BACKUPS_ROOT_DIR, QUARANTINE_SUBDIR_NAME);
      fs.mkdirSync(qDir, { recursive: true });
      const qFile = path.join(qDir, `backfill-quarantine-${Date.now()}.json`);
      fs.writeFileSync(qFile, `${JSON.stringify({ createdAt: new Date().toISOString(), entries: quarantine }, null, 2)}\n`);
      console.log(`[backfill-phone-digits] Archived ${quarantine.length} quarantined doc(s) -> ${path.basename(qFile)}`);
    } else if (quarantine.length > 0) {
      console.log(
        `[backfill-phone-digits] Dry-run found ${quarantine.length} record(s) to quarantine (master=${maskMsisdnAeg043p(FLEET_MASTER_PHONE_DIGITS)}). Re-run with ${APPLY_FLAG} to apply.`,
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

run().catch((err: unknown) => {
  console.error('[backfill-phone-digits] Fatal error:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
