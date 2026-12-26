import { GOOGLE_CONTACTS_READONLY_SCOPES } from './ninaPreSendHistoryGate.constants.js';
/**
 * ninaPreSendHistoryGate.ts
 * White Caves Real Estate LLC — AI Nina Pre-Send Conversation History Gate
 *
 * Before ANY campaign message is dispatched to a property owner, this gate:
 *
 *  1. CHECK GORAHA CONTACTS — Is phone saved in arslanmalikgoraha@gmail.com Google Contacts?
 *     If YES → owner is known, treat as STAGE_1+ (not cold)
 *
 *  2. CHECK LEVELDB SESSION INDEX — Does any active WhatsApp account have a prior chat?
 *     If YES → that exact account must be reused (affinity lock)
 *     If NO  → owner is clean, freely assign to any hunter in today's rotation
 *
 *  3. CHECK GLOBAL DNC — Is phone on the opt-out / suppression list?
 *     If YES → SKIP entirely, no draft generated
 *
 *  4. DETERMINE SCENARIO:
 *     SCENARIO_A: Historic conversation exists → Continue on same account, upgrade lifecycle stage
 *     SCENARIO_B: Saved in Goraha but no WhatsApp history → Treat as Stage 1, assign to Primary Master
 *     SCENARIO_C: Completely fresh → Assign to next available hunter (round-robin, anti-ban caps)
 *
 *  5. STAGE 2 HANDOFF RULE:
 *     Once owner confirms availability OR shares docs/photos →
 *     ALL further conversation moves to Primary Master ONLY (+971505760056)
 *
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

import fs from 'node:fs';
import path from 'node:path';
import { google } from 'googleapis';
import { normalizePhoneDigits } from '../whatsapp/lindaPoolAccountsConfig.js';
import { NINA_HUNTER_FLEET, PRIMARY_MASTER_ACCOUNT, type HunterAccount } from './ninaHunterFleetConfig.js';

export type PreSendScenario =
  | 'SCENARIO_A_HISTORIC_THREAD'    // Prior WhatsApp chat exists → use same account
  | 'SCENARIO_B_GORAHA_KNOWN'       // In Google Contacts, no WhatsApp hist → Primary Master
  | 'SCENARIO_C_CLEAN_PROSPECT'     // Completely fresh → round-robin hunter
  | 'SKIP_DNC_SUPPRESSED';          // Opt-out → do not send

export interface PreSendDecision {
  phone: string;
  scenario: PreSendScenario;
  assignedAccount: HunterAccount | null;
  goraha: { isSaved: boolean; contactName?: string };
  hasWhatsAppHistory: boolean;
  historicAccountId: string | null;
  lifecycleStageHint: 'STAGE_0_DISCOVERY' | 'STAGE_1_AVAILABILITY_CHECK' | 'STAGE_2_DOCS_PHOTOS_SHARED';
  skipReason?: string;
}

/** In-memory session index — built once at startup */
let sessionPhoneIndex: Map<string, string> | null = null; // phone digits → account id

function buildSessionIndex(): Map<string, string> {
  const index = new Map<string, string>();
  for (const account of NINA_HUNTER_FLEET) {
    const ldb = path.resolve(
      process.cwd(),
      '.linda-sessions',
      account.sessionName,
      'Default/IndexedDB/https_web.whatsapp.com_0.indexeddb.leveldb'
    );
    if (!fs.existsSync(ldb)) continue;
    try {
      const files = fs.readdirSync(ldb);
      for (const f of files) {
        if (!f.endsWith('.ldb') && !f.endsWith('.log')) continue;
        try {
          const content = fs.readFileSync(path.join(ldb, f), 'utf8');
          const matches = content.match(/9715\d{7,8}/g);
          if (matches) {
            for (const digits of matches) {
              if (!index.has(digits)) index.set(digits, account.id);
            }
          }
        } catch { /* locked fragment — skip */ }
      }
    } catch { /* dir error — skip */ }
  }
  return index;
}

function getSessionIndex(): Map<string, string> {
  if (!sessionPhoneIndex) sessionPhoneIndex = buildSessionIndex();
  return sessionPhoneIndex;
}

/** Invalidates the index (call after adding new sessions) */
export function invalidateSessionIndex(): void {
  sessionPhoneIndex = null;
}

/** Goraha Google Contacts check using the service-account key from secrets vault */
async function checkGorahaContacts(digits: string): Promise<{ isSaved: boolean; contactName?: string }> {
  const keyPaths = [
    path.resolve(process.cwd(), '..', 'secrets', 'google', 'goraha-key.json'),
    path.resolve(process.cwd(), '..', 'secrets', 'goraha-key.json'),
  ];
  const keyPath = keyPaths.find((p: any) => fs.existsSync(p));

  // If no key on disk, fall back to env var
  let credentials: Record<string, unknown> | null = null;
  if (keyPath) {
    try { credentials = JSON.parse(fs.readFileSync(keyPath, 'utf8')); } catch { /* skip */ }
  }
  if (!credentials) {
    const raw = process.env.GOOGLE_ACCOUNT_GORAHA_KEYS_BASE64;
    if (raw) {
      try { credentials = JSON.parse(Buffer.from(raw.trim(), 'base64').toString('utf8')); } catch { /* skip */ }
    }
  }
  if (!credentials) return { isSaved: false };

  try {
    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: [...GOOGLE_CONTACTS_READONLY_SCOPES],
    });
    const people = google.people({ version: 'v1', auth });
    const queries = Array.from(new Set([digits, `+${digits}`, digits.slice(-9)]));

    for (const q of queries) {
      const res = await people.people.searchContacts({ query: q, readMask: 'names,phoneNumbers' });
      const results = res.data.results || [];
      for (const entry of results) {
        const phones = entry.person?.phoneNumbers || [];
        for (const ph of phones) {
          const candidate = String(ph.value || '').replace(/\D/g, '');
          const matches = candidate === digits || candidate.slice(-9) === digits.slice(-9);
          if (matches) {
            const name = entry.person?.names?.[0]?.displayName ?? undefined;
            return { isSaved: true, contactName: name };
          }
        }
      }
    }
  } catch { /* network error or quota — treat as not found */ }

  return { isSaved: false };
}

/** Lightweight in-memory DNC cache (phone → true) */
const dncCache = new Set<string>();
export function addDncPhone(digits: string): void { dncCache.add(digits); }
export function isDncSuppressed(digits: string): boolean { return dncCache.has(digits); }

/**
 * Main pre-send gate: evaluates a phone number and returns the dispatch decision.
 * Optional `skipGorahaCheck` for batch mode (reduces API calls).
 */
export async function evaluatePreSend(
  rawPhone: string,
  options?: { skipGorahaCheck?: boolean }
): Promise<PreSendDecision> {
  const digits = normalizePhoneDigits(rawPhone).replace(/^0+/, '');
  const fullDigits = digits.startsWith('971') ? digits : `971${digits}`;

  // 1. DNC check
  if (isDncSuppressed(fullDigits)) {
    return {
      phone: rawPhone,
      scenario: 'SKIP_DNC_SUPPRESSED',
      assignedAccount: null,
      goraha: { isSaved: false },
      hasWhatsAppHistory: false,
      historicAccountId: null,
      lifecycleStageHint: 'STAGE_0_DISCOVERY',
      skipReason: 'Phone is on the global DNC / opt-out list',
    };
  }

  // 2. WhatsApp session history check
  const idx = getSessionIndex();
  const historicAccountId = idx.get(fullDigits) || idx.get(fullDigits.slice(-9)) || null;
  const hasWhatsAppHistory = Boolean(historicAccountId);

  // 3. Goraha contacts check (skip for batch perf unless explicitly needed)
  let goraha: { isSaved: boolean; contactName?: string } = { isSaved: false };
  if (!options?.skipGorahaCheck) {
    goraha = await checkGorahaContacts(fullDigits);
  }

  // 4. Determine scenario and assigned account
  if (hasWhatsAppHistory && historicAccountId) {
    const account = NINA_HUNTER_FLEET.find((a: any) => a.id === historicAccountId) || PRIMARY_MASTER_ACCOUNT;
    return {
      phone: rawPhone,
      scenario: 'SCENARIO_A_HISTORIC_THREAD',
      assignedAccount: account,
      goraha,
      hasWhatsAppHistory: true,
      historicAccountId,
      lifecycleStageHint: 'STAGE_1_AVAILABILITY_CHECK',
    };
  }

  if (goraha.isSaved) {
    return {
      phone: rawPhone,
      scenario: 'SCENARIO_B_GORAHA_KNOWN',
      assignedAccount: PRIMARY_MASTER_ACCOUNT,
      goraha,
      hasWhatsAppHistory: false,
      historicAccountId: null,
      lifecycleStageHint: 'STAGE_1_AVAILABILITY_CHECK',
    };
  }

  // Clean prospect — caller assigns via round-robin
  return {
    phone: rawPhone,
    scenario: 'SCENARIO_C_CLEAN_PROSPECT',
    assignedAccount: null, // Caller assigns via round-robin from fleet
    goraha,
    hasWhatsAppHistory: false,
    historicAccountId: null,
    lifecycleStageHint: 'STAGE_0_DISCOVERY',
  };
}

/** Stage-2 handoff: forces all further conversation to Primary Master */
export function applyStage2Handoff(decision: PreSendDecision): PreSendDecision {
  return {
    ...decision,
    assignedAccount: PRIMARY_MASTER_ACCOUNT,
    lifecycleStageHint: 'STAGE_2_DOCS_PHOTOS_SHARED',
  };
}
