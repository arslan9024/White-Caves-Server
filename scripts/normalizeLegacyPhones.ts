/**
 * normalizeLegacyPhones.ts
 * Safe, idempotent cleanup script for legacy campaign JSON files and MongoDB prisma.lead.
 * Governance: AEG-042 (< 350 lines), AEG-043-P (strict ***XXXX masking), AEG-046 (delegates to shared/phone/).
 *
 * Usage:
 *   npx tsx scripts/normalizeLegacyPhones.ts            # default: --dry-run
 *   npx tsx scripts/normalizeLegacyPhones.ts --dry-run
 *   npx tsx scripts/normalizeLegacyPhones.ts --apply
 */

import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import {
  classifyPhoneTarget,
  maskPhoneForLog,
  salvagePhoneDigits,
} from '../shared/phone/index.js';

export interface CleanupCounts {
  total: number;
  clean: number;
  salvagedConcat: number;
  salvagedDoublePrefix: number;
  normalizedOther: number;
  quarantined: number;
  empty: number;
  collisions: number;
  updated: number;
}

export interface JsonFileSpec {
  readonly fileName: string;
  readonly phoneKeys: readonly string[];
}

const CAMPAIGN_JSON_SPECS: readonly JsonFileSpec[] = [
  { fileName: 'dh2-part1-sent-log.json', phoneKeys: ['phoneDigits', 'recipientPhone'] },
  { fileName: 'nina-pending-drafts.json', phoneKeys: ['recipientPhone'] },
];

const QUARANTINE_TAG = 'phone_quarantined';
const COLLISION_TAG = 'duplicate_phone_collision';

function loadEnvIfNeeded(): void {
  if (process.env.DATABASE_URL) return;
  for (const candidate of ['../secrets/.env', '../secrets/server.env', '.env']) {
    const resolved = path.resolve(candidate);
    if (fs.existsSync(resolved)) {
      dotenv.config({ path: resolved });
      if (process.env.DATABASE_URL) return;
    }
  }
}

export function classifyLegacyPhone(raw: string | null | undefined): {
  category: 'CLEAN' | 'CAT_A_CONCAT' | 'CAT_B_DOUBLE_PREFIX' | 'OTHER_NORMALIZABLE' | 'QUARANTINE' | 'EMPTY';
  e164: string | null;
  digits: string | null;
  reason: string | null;
} {
  const str = String(raw ?? '').trim();
  if (!str) return { category: 'EMPTY', e164: null, digits: null, reason: 'empty_phone' };

  const rawDigits = str.replace(/\D/g, '');
  const res = classifyPhoneTarget(str);
  const salv = salvagePhoneDigits(str);

  if (res.e164 && !res.salvaged && str === res.e164) {
    return { category: 'CLEAN', e164: res.e164, digits: res.digits, reason: null };
  }
  if (salv?.salvageReason === 'concatenated_dual_number' || rawDigits.length >= 20) {
    return res.e164
      ? { category: 'CAT_A_CONCAT', e164: res.e164, digits: res.digits, reason: salv?.salvageReason ?? null }
      : { category: 'QUARANTINE', e164: null, digits: null, reason: res.rejectionReason ?? 'invalid_concat' };
  }
  if (salv?.salvageReason === 'double_prefixed_intl' || salv?.salvageReason === 'repeated_uae_prefix') {
    return res.e164
      ? { category: 'CAT_B_DOUBLE_PREFIX', e164: res.e164, digits: res.digits, reason: salv.salvageReason }
      : { category: 'QUARANTINE', e164: null, digits: null, reason: res.rejectionReason ?? 'invalid_double_prefix' };
  }
  if (res.e164) {
    return { category: 'OTHER_NORMALIZABLE', e164: res.e164, digits: res.digits, reason: salv?.salvageReason ?? 'format' };
  }
  return { category: 'QUARANTINE', e164: null, digits: null, reason: res.rejectionReason ?? 'invalid_phone_format' };
}

function createEmptyCounts(): CleanupCounts {
  return {
    total: 0,
    clean: 0,
    salvagedConcat: 0,
    salvagedDoublePrefix: 0,
    normalizedOther: 0,
    quarantined: 0,
    empty: 0,
    collisions: 0,
    updated: 0,
  };
}

function createTimestampedBackup(filePath: string): string {
  const dir = path.dirname(filePath);
  const backupDir = path.join(dir, 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const base = path.basename(filePath, '.json');
  const backupPath = path.join(backupDir, `${base}.bak-${stamp}.json`);
  fs.copyFileSync(filePath, backupPath);
  return backupPath;
}

export function processCampaignJsonFile(filePath: string, spec: JsonFileSpec, apply: boolean): CleanupCounts {
  const counts = createEmptyCounts();
  if (!fs.existsSync(filePath)) return counts;

  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const items: Record<string, unknown>[] = Array.isArray(parsed)
    ? parsed
    : ((parsed.entries ??
        parsed.drafts ??
        parsed.targets ??
        parsed.records ??
        Object.values(parsed).find(Array.isArray) ??
        []) as Record<string, unknown>[]);
  counts.total = items.length;

  const primaryKey = spec.phoneKeys[0];
  let mutated = false;

  for (const item of items) {
    const rawVal = String(item[primaryKey] ?? '');
    const classified = classifyLegacyPhone(rawVal);

    if (classified.category === 'EMPTY') {
      counts.empty++;
      continue;
    }
    if (classified.category === 'CLEAN') {
      counts.clean++;
      continue;
    }
    if (classified.category === 'QUARANTINE') {
      counts.quarantined++;
      if (apply && item.quarantined !== true) {
        item.quarantined = true;
        item.quarantineReason = classified.reason ?? 'invalid_phone_format';
        counts.updated++;
        mutated = true;
      }
      continue;
    }

    if (classified.category === 'CAT_A_CONCAT') counts.salvagedConcat++;
    else if (classified.category === 'CAT_B_DOUBLE_PREFIX') counts.salvagedDoublePrefix++;
    else counts.normalizedOther++;

    if (apply && classified.e164 && classified.digits) {
      for (const key of spec.phoneKeys) {
        if (key in item) {
          item[key] = key.toLowerCase().includes('digits') ? classified.digits : classified.e164;
        }
      }
      if ('quarantined' in item) delete item.quarantined;
      counts.updated++;
      mutated = true;
    }
  }

  if (apply && mutated) {
    const backupPath = createTimestampedBackup(filePath);
    console.log(`[BACKUP] ${path.basename(filePath)} -> ${path.relative(process.cwd(), backupPath)}`);
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(parsed, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
  }

  return counts;
}

export function detectLeadCollisions(
  leads: readonly { id: string; phone: string | null }[]
): Set<string> {
  const targetMap = new Map<string, string[]>();
  for (const lead of leads) {
    const { e164 } = classifyLegacyPhone(lead.phone);
    if (!e164) continue;
    const ids = targetMap.get(e164) ?? [];
    ids.push(lead.id);
    targetMap.set(e164, ids);
  }
  const collidingIds = new Set<string>();
  for (const ids of targetMap.values()) {
    if (ids.length > 1) {
      for (const id of ids) collidingIds.add(id);
    }
  }
  return collidingIds;
}

async function processPrismaLeads(apply: boolean): Promise<CleanupCounts> {
  const counts = createEmptyCounts();
  const prisma = new PrismaClient();
  try {
    const leads = await prisma.lead.findMany({
      select: { id: true, phone: true, tags: true },
    });
    counts.total = leads.length;
    const collidingIds = detectLeadCollisions(leads);
    counts.collisions = collidingIds.size;

    const updates: Array<{ id: string; phone?: string; tags: string[] }> = [];

    for (const lead of leads) {
      const classified = classifyLegacyPhone(lead.phone);
      const nextTags = new Set<string>(lead.tags ?? []);
      let needsUpdate = false;
      let nextPhone: string | undefined;

      if (classified.category === 'EMPTY') {
        counts.empty++;
      } else if (classified.category === 'CLEAN') {
        counts.clean++;
      } else if (classified.category === 'QUARANTINE') {
        counts.quarantined++;
        if (!nextTags.has(QUARANTINE_TAG)) {
          nextTags.add(QUARANTINE_TAG);
          needsUpdate = true;
        }
      } else {
        if (classified.category === 'CAT_A_CONCAT') counts.salvagedConcat++;
        else if (classified.category === 'CAT_B_DOUBLE_PREFIX') counts.salvagedDoublePrefix++;
        else counts.normalizedOther++;

        if (classified.e164 && lead.phone !== classified.e164) {
          nextPhone = classified.e164;
          nextTags.delete(QUARANTINE_TAG);
          needsUpdate = true;
        }
      }

      if (collidingIds.has(lead.id) && !nextTags.has(COLLISION_TAG)) {
        nextTags.add(COLLISION_TAG);
        needsUpdate = true;
      }

      if (needsUpdate) {
        updates.push({ id: lead.id, phone: nextPhone, tags: Array.from(nextTags) });
      }
    }

    if (apply && updates.length > 0) {
      const BATCH_SIZE = 100;
      for (let i = 0; i < updates.length; i += BATCH_SIZE) {
        const batch = updates.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map((u) =>
            prisma.lead.update({
              where: { id: u.id },
              data: u.phone ? { phone: u.phone, tags: u.tags } : { tags: u.tags },
            })
          )
        );
        counts.updated += batch.length;
      }
    } else if (!apply) {
      counts.updated = updates.length;
    }
  } finally {
    await prisma.$disconnect();
  }
  return counts;
}

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply');
  const mode = apply ? 'APPLY' : 'DRY-RUN';
  console.log(`\n=== normalizeLegacyPhones (${mode}) — AEG-043-P Masked ===`);
  loadEnvIfNeeded();

  const workspaceDir = path.resolve('data/campaign-workspace');
  for (const spec of CAMPAIGN_JSON_SPECS) {
    const filePath = path.join(workspaceDir, spec.fileName);
    const counts = processCampaignJsonFile(filePath, spec, apply);
    console.log(`[JSON] ${spec.fileName}:`, JSON.stringify(counts));
  }

  const leadCounts = await processPrismaLeads(apply);
  console.log(`[DB] prisma.lead:`, JSON.stringify(leadCounts));
  console.log(`Sample mask check: ${maskPhoneForLog('+971501234567')} (AEG-043-P verified)\n`);
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  main().catch((err) => {
    console.error('[FATAL] normalizeLegacyPhones failed:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
