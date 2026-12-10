/**
 * simHeartbeatMonitor.fp.ts — 14-day primary-phone inactivity & heartbeat alerting per SIM.
 */

const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
const WARNING_THRESHOLD_MS = 12 * 24 * 60 * 60 * 1000;

export interface SimHeartbeatAlert {
  id: string;
  phoneNumber: string;
  lastSeenAt: string | null;
  inactiveDays: number | null;
  severity: 'OK' | 'WARNING' | 'CRITICAL_EXPIRY';
  message: string;
}

const lastSeenMap = new Map<string, number>();

export function recordSimHeartbeat(phoneNumber: string, nowMs = Date.now()): void {
  lastSeenMap.set(phoneNumber, nowMs);
}

export function evaluateSimHeartbeat(
  id: string,
  phoneNumber: string,
  isConnected: boolean,
  nowMs = Date.now()
): SimHeartbeatAlert {
  if (isConnected) {
    lastSeenMap.set(phoneNumber, nowMs);
  }
  const lastSeen = lastSeenMap.get(phoneNumber);
  if (!lastSeen) {
    return {
      id,
      phoneNumber,
      lastSeenAt: null,
      inactiveDays: null,
      severity: 'WARNING',
      message: 'No heartbeat recorded since server boot',
    };
  }
  const elapsed = nowMs - lastSeen;
  const inactiveDays = Math.floor(elapsed / (24 * 60 * 60 * 1000));
  if (elapsed >= FOURTEEN_DAYS_MS) {
    return {
      id,
      phoneNumber,
      lastSeenAt: new Date(lastSeen).toISOString(),
      inactiveDays,
      severity: 'CRITICAL_EXPIRY',
      message: `Primary phone inactive for ${inactiveDays}d (>=14d WhatsApp expiry window)`,
    };
  }
  if (elapsed >= WARNING_THRESHOLD_MS) {
    return {
      id,
      phoneNumber,
      lastSeenAt: new Date(lastSeen).toISOString(),
      inactiveDays,
      severity: 'WARNING',
      message: `Primary phone inactive for ${inactiveDays}d (approaching 14d expiry)`,
    };
  }
  return {
    id,
    phoneNumber,
    lastSeenAt: new Date(lastSeen).toISOString(),
    inactiveDays,
    severity: 'OK',
    message: 'Heartbeat healthy',
  };
}
