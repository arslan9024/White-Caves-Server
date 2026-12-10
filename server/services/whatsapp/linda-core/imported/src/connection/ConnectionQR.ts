import { QRAutoRegenerator } from './ConnectionEnhancements.js';

export interface ConnectionQRTarget {
  phoneNumber: string;
  lastQRTime: number;
  qrDebounceDelay: number;
  qrAttempts: number;
  qrTimer: ReturnType<typeof setTimeout> | null;
  qrRegenerator: QRAutoRegenerator | null;
  metrics: {
    qrCodesGenerated: number;
    qrRegenerationAttempts: number;
    qrRegenerationsFailed: number;
  };
  log: (msg: string, level?: string) => void;
  handleQRRegenerationFailed: () => void;
}

export function handleQRImpl(mgr: ConnectionQRTarget, _qrCode: string): boolean {
  const now = Date.now();
  if (now - mgr.lastQRTime < mgr.qrDebounceDelay) return false;

  mgr.lastQRTime = now;
  mgr.qrAttempts++;
  mgr.metrics.qrCodesGenerated++;
  mgr.log(`[${mgr.phoneNumber}] 📱 QR received (Attempt ${mgr.qrAttempts})`, 'info');

  if (!mgr.qrRegenerator) {
    mgr.qrRegenerator = new QRAutoRegenerator(mgr.log, mgr.phoneNumber);
    mgr.qrRegenerator.onFallback(() => {
      mgr.handleQRRegenerationFailed();
    });
  }

  mgr.qrRegenerator.startTracking((attemptNum: number) => {
    mgr.metrics.qrRegenerationAttempts++;
    mgr.log(`[${mgr.phoneNumber}] 🔄 QR regeneration attempt ${attemptNum}/3`, 'warn');
    try {
      mgr.log(`[${mgr.phoneNumber}] 💡 New QR will be generated on next scan attempt`, 'info');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      mgr.log(`[${mgr.phoneNumber}] QR regeneration error: ${msg}`, 'warn');
    }
  }, 120000);

  return true;
}

export function handleQRRegenerationFailedImpl(mgr: ConnectionQRTarget): void {
  mgr.metrics.qrRegenerationsFailed++;
  mgr.log(`[${mgr.phoneNumber}] ❌ QR regeneration failed after 3 attempts`, 'error');
  mgr.log(`[${mgr.phoneNumber}] 💡 FALLBACK: Using 6-digit pairing code`, 'info');
  mgr.log(`[${mgr.phoneNumber}] Instructions:`, 'info');
  mgr.log(`[${mgr.phoneNumber}]   1. Open WhatsApp on your phone`, 'info');
  mgr.log(`[${mgr.phoneNumber}]   2. Settings → Linked Devices → Link Device`, 'info');
  mgr.log(`[${mgr.phoneNumber}]   3. Select "Use 6-digit code"`, 'info');
  mgr.log(`[${mgr.phoneNumber}]   4. Request a new 6-digit code from the terminal`, 'info');
}

export function clearQRTimerImpl(mgr: ConnectionQRTarget): void {
  if (mgr.qrTimer) {
    clearTimeout(mgr.qrTimer);
    mgr.qrTimer = null;
  }
  if (mgr.qrRegenerator) {
    mgr.qrRegenerator.stopTracking();
    mgr.qrRegenerator = null;
  }
  mgr.qrAttempts = 0;
}
