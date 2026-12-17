/**
 * masterSchedule.fp.ts — Pure Asia/Dubai (UTC+4) schedule & vault-snapshot guard.
 * AEG-042 (<350 lines) | AEG-046 (pure FP) | AEG-001 (strict TypeScript)
 */

export type ScheduleWindow =
  | 'ACTIVE_WORK'
  | 'DAY_BREAK'
  | 'NIGHT_REST'
  | 'TRANSITION_BUFFER';

export interface ScheduleEvaluation {
  readonly currentWindow: ScheduleWindow;
  readonly outboundAllowed: boolean;
  readonly autoReplyImmediate: boolean;
  readonly shouldQueueInbound: boolean;
  readonly gstHour: number;
  readonly gstMinute: number;
}

const GST_OFFSET_MS = 4 * 60 * 60 * 1000;

export function evaluateMasterScheduleGst(nowMs: number): ScheduleEvaluation {
  const gst = new Date(nowMs + GST_OFFSET_MS);
  const gstHour = gst.getUTCHours();
  const gstMinute = gst.getUTCMinutes();
  const totalMinutes = gstHour * 60 + gstMinute;

  // Night Rest: 23:00 – 07:30 GST (1380..1439 or 0..449)
  if (totalMinutes >= 23 * 60 || totalMinutes < 7 * 60 + 30) {
    return {
      currentWindow: 'NIGHT_REST',
      outboundAllowed: false,
      autoReplyImmediate: false,
      shouldQueueInbound: true,
      gstHour,
      gstMinute,
    };
  }

  // Day Break: 13:30 – 15:00 GST (810..899)
  if (totalMinutes >= 13 * 60 + 30 && totalMinutes < 15 * 60) {
    return {
      currentWindow: 'DAY_BREAK',
      outboundAllowed: false,
      autoReplyImmediate: false,
      shouldQueueInbound: true,
      gstHour,
      gstMinute,
    };
  }

  // Active Working Hours: 08:00 – 20:00 GST (480..1199, excluding Day Break)
  if (totalMinutes >= 8 * 60 && totalMinutes < 20 * 60) {
    return {
      currentWindow: 'ACTIVE_WORK',
      outboundAllowed: true,
      autoReplyImmediate: true,
      shouldQueueInbound: false,
      gstHour,
      gstMinute,
    };
  }

  // Transition Buffer: 07:30 – 08:00 (450..479) & 20:00 – 23:00 (1200..1379)
  return {
    currentWindow: 'TRANSITION_BUFFER',
    outboundAllowed: false,
    autoReplyImmediate: false,
    shouldQueueInbound: true,
    gstHour,
    gstMinute,
  };
}

/**
 * Strict Guard: Never overwrite an existing READY vault snapshot when a session
 * is in NEEDS_PAIRING, QR_READY, or QUARANTINED state.
 */
export function canCaptureVaultSnapshot(
  status: string,
  quarantined: boolean,
): boolean {
  if (quarantined) return false;
  return status.toUpperCase() === 'READY';
}
