/**
 * dianaEmailFallbackQueue.ts
 * White Caves Real Estate LLC — AI Diana (SUP-02-6-01-1) Email Fallback Queue
 *
 * Routes owners who have no WhatsApp presence (NO_WHATSAPP / No LID) to Diana's
 * email outreach queue for personal landlord introduction emails.
 *
 * Chain: DIR-02 Olivia -> MGR-02-6 Celine -> AMGR-02-6-01 Rania -> SUP-02-6-01-1 Diana
 *
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

import fs from 'node:fs';
import path from 'node:path';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('DianaEmailFallbackQueue');

export interface DianaEmailFallbackEntry {
  phone: string;
  ownerName: string;
  cluster: string;
  source: 'no_whatsapp' | 'failed_whatsapp' | 'manual_referral';
  referredFrom: string;
  referredAt: string;
  emailStatus: 'queued' | 'email_found' | 'email_sent' | 'no_email_found';
  emailAddress?: string;
  notes?: string;
}

export interface DianaEmailFallbackQueue {
  updatedAt: string;
  entries: DianaEmailFallbackEntry[];
}

const DEFAULT_QUEUE_PATH = () =>
  path.resolve(process.cwd(), 'data/campaign-workspace/diana-email-fallback-queue.json');

export function loadEmailFallbackQueue(filePath = DEFAULT_QUEUE_PATH()): DianaEmailFallbackQueue {
  if (!fs.existsSync(filePath)) return { updatedAt: new Date().toISOString(), entries: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as DianaEmailFallbackQueue;
    return {
      updatedAt: parsed.updatedAt || new Date().toISOString(),
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
    };
  } catch {
    return { updatedAt: new Date().toISOString(), entries: [] };
  }
}

export function saveEmailFallbackQueue(
  queue: DianaEmailFallbackQueue,
  filePath = DEFAULT_QUEUE_PATH()
): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  queue.updatedAt = new Date().toISOString();
  fs.writeFileSync(filePath, JSON.stringify(queue, null, 2), 'utf8');
}

/**
 * Routes NO_WHATSAPP / failed owners from the DH2 sent ledger to Diana's email queue.
 * Deduplicates by phone number.
 */
export function routeNoWhatsappOwnersToDiana(
  entries: Array<{
    recipientPhone: string;
    ownerName: string;
    cluster: string;
    status: string;
    error?: string;
  }>
): { added: number; skipped: number; total: number } {
  const queue = loadEmailFallbackQueue();
  const existing = new Set(queue.entries.map((e: any) => e.phone));
  let added = 0;
  let skipped = 0;

  for (const entry of entries) {
    const phone = entry.recipientPhone;
    if (existing.has(phone)) {
      skipped++;
      continue;
    }

    const source: DianaEmailFallbackEntry['source'] =
      entry.status === 'no_whatsapp' ? 'no_whatsapp' : 'failed_whatsapp';

    queue.entries.push({
      phone,
      ownerName: entry.ownerName,
      cluster: entry.cluster,
      source,
      referredFrom: 'AI Nina DH2 Part 1 Campaign (no WhatsApp presence)',
      referredAt: new Date().toISOString(),
      emailStatus: 'queued',
      notes: entry.error || undefined,
    });

    existing.add(phone);
    added++;
  }

  saveEmailFallbackQueue(queue);
  log.info(
    `[Diana Email Fallback] Routed ${added} owners (skipped ${skipped} duplicates). Queue total: ${queue.entries.length}`
  );

  return { added, skipped, total: queue.entries.length };
}
