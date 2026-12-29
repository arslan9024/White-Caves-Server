/**
 * leasingQueueWorkerService.ts
 * White Caves Real Estate LLC — Background Worker for FollowUpQueue Messaging
 *
 * Processes due WhatsApp messages and notifications (e.g. stage care updates,
 * viewing reminders, T-7d PDC cheque alerts, 90-day RERA renewal notices, Hunter touches).
 * Preserves pending queue items whenever the target SIM is offline instead of silently dropping them.
 */

import { prisma } from '../../database.js';
import { createLogger } from '../../utils/logger.js';
import { lindaMultiSimPool } from '../whatsapp/LindaMultiSimPoolService.js';
import { isPhoneSuppressed } from '../whatsapp/dh2OutreachGovernanceService.js';
import { PRIMARY_MASTER_PHONE } from '../whatsapp/leasingSimOutreachFormula.js';
import { isDubaiBusinessHours, isFridayPrayerPause } from '../whatsapp/anti-ban/index.js';
import { sanitizeOutboundWhatsAppText } from '../whatsapp/outboundPrivacySanitizer.fp.js';
import { fleetRolePolicyService } from '../whatsapp/fleet/fleetRolePolicy.service.js';

const log = createLogger('LeasingQueueWorker');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const defaultDb = prisma as unknown as Record<string, any>;
const MAX_DELIVERY_RETRIES = 5;
const SIM_BACKOFF_BASE_MS = 60_000;
const SIM_BACKOFF_MAX_MS = 15 * 60_000;

interface SimBackoffEntry {
  consecutiveOffline: number;
  nextRetryAt: number;
}

const simBackoffMap = new Map<string, SimBackoffEntry>();

export function resetSimBackoff(): void {
  simBackoffMap.clear();
}

function maskSimPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) return phone;
  return `***${digits.slice(-4)}`;
}

export function formatQueueSendError(err: unknown): {
  message: string;
  retryable: boolean;
} {
  let rawMessage = '';
  let code = '';

  if (err instanceof Error) {
    rawMessage = err.message || err.name;
    const errObj = err as { code?: unknown; statusCode?: unknown };
    code = String(errObj.code || errObj.statusCode || '');
  } else if (typeof err === 'object' && err !== null) {
    const obj = err as Record<string, unknown>;
    rawMessage = String(obj.message || obj.error || obj.reason || '');
    code = String(obj.code || obj.statusCode || '');
    if (!rawMessage || rawMessage.length < 3) {
      try {
        rawMessage = JSON.stringify(obj);
      } catch {
        rawMessage = Object.prototype.toString.call(obj);
      }
    }
  } else {
    rawMessage = String(err ?? 'unknown_error');
  }

  const trimmed = rawMessage.trim();
  const normalized =
    !trimmed || trimmed.length < 3
      ? `whatsapp_send_error(raw=${JSON.stringify(trimmed)}${code ? `, code=${code}` : ''})`
      : code
        ? `[${code}] ${trimmed}`
        : trimmed;

  const lower = normalized.toLowerCase();
  const nonRetryable =
    lower.includes('not registered') ||
    lower.includes('invalid number') ||
    lower.includes('invalid_number') ||
    lower.includes('unregistered') ||
    lower.includes('blocked');

  return { message: normalized, retryable: !nonRetryable };
}

async function batchUpdateStatus(
  db: any,
  ids: string[],
  status: string,
  processedAt: Date
): Promise<void> {
  if (ids.length === 0) return;
  if (typeof db.followUpQueue?.updateMany === 'function') {
    await db.followUpQueue.updateMany({
      where: { id: { in: ids } },
      data: { status, processedAt },
    });
    return;
  }
  await Promise.all(
    ids.map((id) =>
      db.followUpQueue.update({
        where: { id },
        data: { status, processedAt },
      })
    )
  );
}

let schedulerHandle: ReturnType<typeof setInterval> | null = null;
let workerTickRunning = false;

export async function processDueQueueBatch(limit = 25, dbOverride?: any) {
  const db = dbOverride || defaultDb;
  const now = new Date();

  if (!isDubaiBusinessHours(now) || isFridayPrayerPause(now)) {
    return {
      processed: 0,
      deferredOffline: 0,
      failed: 0,
      totalChecked: 0,
      reason: 'outside_business_hours_or_friday_pause',
    };
  }

  let items: any[] = [];
  try {
    items =
      (await db.followUpQueue?.findMany?.({
        where: {
          status: 'pending',
          scheduledAt: { lte: now },
        },
        select: {
          id: true,
          entityId: true,
          payload: true,
        },
        orderBy: { scheduledAt: 'asc' },
        take: limit,
      })) || [];
  } catch (err: any) {
    log.warn('Failed querying FollowUpQueue:', err);
    return {
      processed: 0,
      deferredOffline: 0,
      failed: 0,
      totalChecked: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  let processedCount = 0;
  let deferredOffline = 0;
  let failedCount = 0;
  const nowMs = now.getTime();
  const processedIds: string[] = [];
  const failedIds: string[] = [];
  const suppressedIds: string[] = [];
  const offlineSimCounts = new Map<string, number>();
  const backoffUpdatedSims = new Set<string>();

  for (const item of items) {
    const payload = (item.payload || {}) as Record<string, any>;
    const recipientPhone =
      payload.tenantPhone || payload.landlordPhone || payload.recipientPhone || item.entityId;

    if (!recipientPhone) {
      failedIds.push(item.id);
      failedCount++;
      continue;
    }

    if (await isPhoneSuppressed(recipientPhone, db)) {
      suppressedIds.push(item.id);
      continue;
    }

    const message = payload.message || payload.whatsappMessage;
    if (!message) {
      processedIds.push(item.id);
      processedCount++;
      continue;
    }

    const senderSimPhone = payload.senderWhatsApp || payload.hunterSimPhone || PRIMARY_MASTER_PHONE;
    const backoff = simBackoffMap.get(senderSimPhone);
    if (backoff && nowMs < backoff.nextRetryAt) {
      deferredOffline++;
      offlineSimCounts.set(senderSimPhone, (offlineSimCounts.get(senderSimPhone) || 0) + 1);
      continue;
    }

    let account = lindaMultiSimPool.findAccount(senderSimPhone);
    let engine = account ? lindaMultiSimPool.getEngineForAccount(account) : null;
    const primaryPolicyOk = (await fleetRolePolicyService.canDispatchWithFeature(senderSimPhone, 'WARM_NURTURE_FOLLOWUP')).allowed;
    if (!primaryPolicyOk) {
      account = undefined;
      engine = null;
    }

    if ((!engine || !engine.isConnected()) && !payload.stickySim) {
      type PoolAccount = NonNullable<typeof account>;
      const poolWithList = lindaMultiSimPool as unknown as { getAccounts?: () => PoolAccount[]; listAccounts?: () => PoolAccount[] };
      const allAccounts: PoolAccount[] = poolWithList.getAccounts?.() || poolWithList.listAccounts?.() || [];
      const connectedAccounts: PoolAccount[] = [];
      for (const a of allAccounts) {
        const acc = a as { phoneNumber?: string; phone?: string; id: string };
        const targetPhoneDigits = acc.phoneNumber || acc.phone || acc.id;
        if (lindaMultiSimPool.getEngineForAccount(a)?.isConnected() && (await fleetRolePolicyService.canDispatchWithFeature(targetPhoneDigits, 'WARM_NURTURE_FOLLOWUP')).allowed) {
          connectedAccounts.push(a);
        }
      }
      const failoverAccount =
        connectedAccounts.find((a: any) => a.phone?.endsWith('6636') || a.phone?.endsWith('9886')) ||
        connectedAccounts[0];
      if (failoverAccount) {
        const failoverEngine = lindaMultiSimPool.getEngineForAccount(failoverAccount);
        if (failoverEngine?.isConnected()) {
          account = failoverAccount;
          engine = failoverEngine;
        }
      }
    }

    const accRecord = account as { phoneNumber?: string; phone?: string; id?: string } | null | undefined;
    const activePhoneDigits = accRecord?.phoneNumber || accRecord?.phone || (primaryPolicyOk ? senderSimPhone : accRecord?.id);
    if (!engine || !engine.isConnected() || !activePhoneDigits || !(await fleetRolePolicyService.canDispatchWithFeature(activePhoneDigits, 'WARM_NURTURE_FOLLOWUP')).allowed) {
      deferredOffline++;
      const prev = simBackoffMap.get(senderSimPhone);
      const consecutiveOffline = (prev?.consecutiveOffline || 0) + 1;
      const delayMs = Math.min(
        SIM_BACKOFF_MAX_MS,
        SIM_BACKOFF_BASE_MS * Math.pow(2, consecutiveOffline - 1)
      );
      simBackoffMap.set(senderSimPhone, {
        consecutiveOffline,
        nextRetryAt: nowMs + delayMs,
      });
      backoffUpdatedSims.add(senderSimPhone);
      offlineSimCounts.set(senderSimPhone, (offlineSimCounts.get(senderSimPhone) || 0) + 1);
      continue;
    }

    if (backoff) {
      simBackoffMap.delete(senderSimPhone);
    }

    try {
      const sanitized = sanitizeOutboundWhatsAppText(String(message));
      if (sanitized.redactedFields.length > 0) {
        log.warn(`AEG-043-P redacted ${sanitized.redactedFields.join(', ')} on FollowUpQueue item ${item.id}`);
      }
      await engine.sendMessage(String(recipientPhone), sanitized.safeText);
      processedIds.push(item.id);
      processedCount++;
    } catch (sendErr: any) {
      const retries = Number(payload.retryCount || 0) + 1;
      const { message: errMsg, retryable } = formatQueueSendError(sendErr);
      const isDeadLetter = !retryable || retries >= MAX_DELIVERY_RETRIES;
      log.warn(
        `Failed sending queued message ${item.id} (attempt ${retries}/${MAX_DELIVERY_RETRIES}, retryable=${retryable}): ${errMsg}`
      );
      const retryDelayMs = Math.min(15 * 60_000, 60_000 * Math.pow(2, retries - 1));
      await db.followUpQueue.update({
        where: { id: item.id },
        data: {
          status: isDeadLetter ? 'failed' : 'pending',
          processedAt: isDeadLetter ? now : undefined,
          scheduledAt: isDeadLetter ? undefined : new Date(nowMs + retryDelayMs),
          payload: { ...payload, retryCount: retries, lastError: errMsg },
        },
      });
      if (isDeadLetter) failedCount++;
    }
  }

  for (const [simPhone, count] of offlineSimCounts.entries()) {
    if (!backoffUpdatedSims.has(simPhone)) continue;
    const entry = simBackoffMap.get(simPhone);
    const waitSec = entry ? Math.max(0, Math.round((entry.nextRetryAt - nowMs) / 1000)) : 60;
    log.warn(`SIM ${maskSimPhone(simPhone)} offline — deferred ${count} item(s), next check in ${waitSec}s.`);
  }

  await Promise.all([
    batchUpdateStatus(db, processedIds, 'processed', now),
    batchUpdateStatus(db, failedIds, 'failed', now),
    batchUpdateStatus(db, suppressedIds, 'suppressed_dnc', now),
  ]);

  return {
    processed: processedCount,
    deferredOffline,
    failed: failedCount,
    totalChecked: items.length,
  };
}

/**
 * Starts the 60-second background worker loop for FollowUpQueue delivery.
 */
export function startLeasingQueueScheduler(intervalMs = 60_000): void {
  if (process.env.NODE_ENV === 'test' || process.env.VITEST === 'true') return;
  if (schedulerHandle) return;

  schedulerHandle = setInterval(() => {
    if (workerTickRunning) return;
    workerTickRunning = true;
    void processDueQueueBatch(20)
      .catch((err: any) => log.warn('Scheduled FollowUpQueue tick failed:', err))
      .finally(() => {
        workerTickRunning = false;
      });
  }, intervalMs);

  log.info(`Leasing FollowUpQueue scheduler active (every ${Math.round(intervalMs / 1000)}s).`);
}

export function stopLeasingQueueScheduler(): void {
  if (schedulerHandle) {
    clearInterval(schedulerHandle);
    schedulerHandle = null;
  }
}
