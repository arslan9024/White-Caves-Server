import fs from 'node:fs';
import path from 'node:path';
import type { MultiAccountSwitcherManager } from './linda-core/imported/src/accounts/MultiAccountSwitcherManager.js';
import type { MultiSimAccountRotator } from './linda-core/imported/src/accounts/MultiSimAccountRotator.js';
import {
  computeCadenceGapMs,
  computeSimRemainingCooldownMs,
  DEFAULT_SIM_COOLDOWN_MS,
  isDubaiBusinessHours,
  isFridayPrayerPause,
} from './anti-ban/index.js';
import { PRIMARY_MASTER_PHONE } from './leasingSimOutreachFormula.js';
import { isPrimaryMasterAccount, normalizePhoneDigits, type PoolAccountConfig } from './lindaPoolAccountsConfig.js';
import { evaluateSimHeartbeat } from './simHeartbeatMonitor.fp.js';
import { simFleetOrchestrator } from './fleet/simFleetOrchestrator.service.js';
import type { WhatsAppEngine } from './WhatsAppEngine.js';
import type { PoolAccountLiveStatus } from './lindaPoolTypes.js';
import { LINDA_SESSIONS_PATH } from '../../config/env.js';
import { parseCanonicalSimIndex, resolveCanonicalAuthDir } from './fleet/fleetCanonicalIndex.fp.js';
import { CANONICAL_AUTH_ROOT_DIR, SOVEREIGN_MASTER_SIM_INDEX } from './fleet/fleetRoles.constants.js';

export type EngineLookup = (account: PoolAccountConfig) => WhatsAppEngine;

export function listPoolAccountsStatus(
  accounts: PoolAccountConfig[],
  switcher: MultiAccountSwitcherManager,
  rotator: MultiSimAccountRotator,
  getEngine: EngineLookup
): PoolAccountLiveStatus[] {
  const active = switcher.getActiveAccount();
  const sessionsBase = path.resolve(
    process.cwd(),
    process.env.LINDA_SESSIONS_PATH || LINDA_SESSIONS_PATH || './.linda-sessions'
  );
  const authRoot = path.resolve(
    process.cwd(),
    process.env.WWEBJS_AUTH_ROOT || CANONICAL_AUTH_ROOT_DIR
  );
  return accounts.map((account) => {
    const digits = normalizePhoneDigits(account.phoneNumber);
    const engine = getEngine(account);
    const stats = engine.getStats();
    const hourlySent = rotator.getHourlyCount(account.phoneNumber);
    const simIndex =
      account.simIndex ??
      parseCanonicalSimIndex(account.id) ??
      parseCanonicalSimIndex(account.sessionId) ??
      (isPrimaryMasterAccount(account) ? SOVEREIGN_MASTER_SIM_INDEX : null);
    const canonicalDirExists =
      simIndex !== null && fs.existsSync(resolveCanonicalAuthDir(authRoot, simIndex));
    const legacyDirExists =
      Boolean(digits) && fs.existsSync(path.join(sessionsBase, `session-${digits}`));
    const sessionDirExists = canonicalDirExists || legacyDirExists;
    const lastSentMs = (stats as { lastMessageTimestamp?: number }).lastMessageTimestamp;
    const cooldownRemainingMs = computeSimRemainingCooldownMs(lastSentMs, DEFAULT_SIM_COOLDOWN_MS);
    const cadence = computeCadenceGapMs({ consecutiveSent: hourlySent });
    const cooldownRemainingSeconds = Math.ceil(cooldownRemainingMs / 1000);
    const nextSendEtaSeconds = Math.ceil(Math.max(cooldownRemainingMs, cadence.delayMs) / 1000);
    return {
      ...account,
      digits,
      engineStatus: stats.status,
      isConnected: stats.isConnected,
      isActive: active?.id === account.id,
      qrAvailable: Boolean(engine.getQRCode()),
      sessionDirExists,
      hourlySent,
      hourlyRemaining: Math.max(0, account.hourlyLimit - hourlySent),
      messagesSent: stats.messagesSent,
      messagesReceived: stats.messagesReceived,
      cooldownRemainingSeconds,
      microBreakActive: cadence.isMicroBreak,
      nextSendEtaSeconds,
    };
  });
}

export function getPoolTelemetrySnapshot(
  accounts: PoolAccountLiveStatus[],
  switcher: MultiAccountSwitcherManager
) {
  const hunters = accounts.filter((a) => !isPrimaryMasterAccount(a));
  const totalHunterHourlyCapacity = hunters.reduce((sum, a) => sum + a.hourlyLimit, 0);
  const totalHunterHourlyUsed = hunters.reduce((sum, a) => sum + a.hourlySent, 0);
  return {
    poolSize: accounts.length,
    hunterPoolSize: hunters.length,
    primaryMasterPhone: PRIMARY_MASTER_PHONE,
    primaryMasterProtectedFromColdOutreach: true,
    connectedCount: accounts.filter((a) => a.isConnected).length,
    connectedHunterCount: hunters.filter((a) => a.isConnected).length,
    activeAccount: switcher.getActiveAccount(),
    antiBanPolicy: {
      pacingRangeSeconds: [35, 65],
      distribution: 'gaussian',
      perSimHourlyCap: 18,
      totalHourlyCapacity: totalHunterHourlyCapacity,
      totalHourlyUsed: totalHunterHourlyUsed,
      totalHourlyRemaining: Math.max(0, totalHunterHourlyCapacity - totalHunterHourlyUsed),
      dubaiBusinessHoursActive: isDubaiBusinessHours(),
      fridayPrayerPauseActive: isFridayPrayerPause(),
    },
    accounts,
    fleetHealth: simFleetOrchestrator.getSummary(),
    timestamp: new Date().toISOString(),
  };
}

export function getPoolHeartbeatAlerts(
  accounts: PoolAccountConfig[],
  getEngine: EngineLookup,
  nowMs = Date.now()
) {
  return accounts.map((acc) => {
    const eng = getEngine(acc);
    const isConnected = eng ? eng.isConnected() : false;
    return evaluateSimHeartbeat(acc.id, acc.phoneNumber, isConnected, nowMs);
  });
}
