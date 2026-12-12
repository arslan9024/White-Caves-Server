import type { WhatsAppEngine } from './WhatsAppEngine.js';
import { normalizePhoneDigits, type PoolAccountConfig } from './lindaPoolAccountsConfig.js';
import { simFleetOrchestrator } from './fleet/simFleetOrchestrator.service.js';

export function isSimInCooldown(
  cooldownMap: Map<string, number>,
  phoneOrDigits: string,
  nowMs = Date.now()
): boolean {
  const digits = normalizePhoneDigits(phoneOrDigits);
  const until = cooldownMap.get(digits);
  if (!until) return false;
  if (nowMs >= until) {
    cooldownMap.delete(digits);
    return false;
  }
  return true;
}

export function markSimErrorCooldown(
  cooldownMap: Map<string, number>,
  phoneOrDigits: string,
  durationMs = 5 * 60_000
): void {
  const digits = normalizePhoneDigits(phoneOrDigits);
  cooldownMap.set(digits, Date.now() + Math.max(1000, durationMs));
}

export function clearSimErrorCooldown(
  cooldownMap: Map<string, number>,
  phoneOrDigits: string
): void {
  cooldownMap.delete(normalizePhoneDigits(phoneOrDigits));
}

export function selectBestConnectedEngine(params: {
  accounts: PoolAccountConfig[];
  primaryAccount: PoolAccountConfig;
  preferredAccount?: string;
  findAccount: (idOrPhone: string) => PoolAccountConfig | undefined;
  getEngine: (account: PoolAccountConfig) => WhatsAppEngine;
  cooldownMap: Map<string, number>;
  getHourlyUsed?: (phoneNumber: string) => number;
  nowMs?: number;
}): { account: PoolAccountConfig; engine: WhatsAppEngine } | null {
  const nowMs = params.nowMs ?? Date.now();
  const isAvailable = (acc: PoolAccountConfig) => {
    const eng = params.getEngine(acc);
    return eng.isConnected() && !isSimInCooldown(params.cooldownMap, acc.phoneNumber, nowMs)
      ? { account: acc, engine: eng }
      : null;
  };

  if (params.preferredAccount) {
    const matched = params.findAccount(params.preferredAccount);
    if (matched) {
      const hit = isAvailable(matched);
      if (hit) return hit;
    }
  }

  // Smart fleet scoring across all connected, non-cooldown SIMs
  let bestHit: { account: PoolAccountConfig; engine: WhatsAppEngine; score: number } | null = null;
  for (const acc of params.accounts) {
    const eng = params.getEngine(acc);
    const inCooldown = isSimInCooldown(params.cooldownMap, acc.phoneNumber, nowMs);
    const hourlyUsed = params.getHourlyUsed ? params.getHourlyUsed(acc.phoneNumber) : 0;
    const candidate = simFleetOrchestrator.scoreCandidate({
      phoneOrDigits: acc.phoneNumber,
      isConnected: eng.isConnected(),
      inCooldown,
      hourlyUsed,
      hourlyLimit: acc.hourlyLimit,
      nowMs,
    });
    if (candidate.eligible && (!bestHit || candidate.compositeScore > bestHit.score)) {
      bestHit = { account: acc, engine: eng, score: candidate.compositeScore };
    }
  }
  if (bestHit) return { account: bestHit.account, engine: bestHit.engine };

  const primaryHit = isAvailable(params.primaryAccount);
  if (primaryHit) return primaryHit;

  // Fallback to any connected engine if all connected SIMs are in cooldown
  for (const acc of params.accounts) {
    const eng = params.getEngine(acc);
    if (eng.isConnected()) return { account: acc, engine: eng };
  }

  return null;
}
