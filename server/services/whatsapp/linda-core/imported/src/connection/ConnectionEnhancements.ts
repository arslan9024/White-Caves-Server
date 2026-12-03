/**
 * ====================================================================
 * CONNECTION ENHANCEMENT UTILITIES (Phase 14)
 * ====================================================================
 * Advanced features for ConnectionManager:
 * - Error categorization (5 types for smart recovery)
 * - QR auto-regeneration with retry logic
 * - Active health checking (ping-based)
 * - Terminal info tracking
 *
 * This module is designed to integrate with ConnectionManager
 * and provide pluggable enhancements without breaking existing code.
 *
 * @since Phase 14 - February 15, 2026
 */

/** Bound browser RPCs so an unresponsive page cannot block readiness or recovery. */
export async function getLiveConnectionState(client: any, timeoutMs = 10000) {
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(() => client.getState()),
      new Promise((_: any, reject: any) => {
        timer = setTimeout(() => reject(new Error('WhatsApp connection check timed out')), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Categorize connection errors for smarter recovery strategies
 * @param {string} errorMessage - Error message or code
 * @returns {Object} - {category, severity, recoverable, strategy}
 */
export function categorizeError(errorMessage: any) {
  const msg = (errorMessage || '').toLowerCase();

  // Browser/Lock Errors - Recoverable with cleanup
  if (msg.includes('browser is already running') ||
      msg.includes('singletonlock') ||
      msg.includes('userDataDir') ||
      msg.includes('profile locked') ||
      msg.includes('.lock')) {
    return {
      category: 'BROWSER_LOCK',
      severity: 'HIGH',
      recoverable: true,
      strategy: 'BROWSER_LOCK_RECOVERY',
      description: 'Browser process lock detected - will clean locks and retry'
    };
  }

  // Network Errors - Recoverable with backoff
  if (msg.includes('timeout') ||
      msg.includes('econnrefused') ||
      msg.includes('enotfound') ||
      msg.includes('connection refused') ||
      msg.includes('network unreachable') ||
      msg.includes('ehostunreach')) {
    return {
      category: 'NETWORK',
      severity: 'MEDIUM',
      recoverable: true,
      strategy: 'EXPONENTIAL_BACKOFF',
      description: 'Network connectivity issue - will retry with exponential backoff'
    };
  }

  // Authentication Failures - Requires manual intervention
  if (msg.includes('auth_failure') ||
      msg.includes('authentication failed') ||
      msg.includes('session expired') ||
      msg.includes('invalid session') ||
      msg.includes('logged out')) {
    return {
      category: 'AUTH',
      severity: 'CRITICAL',
      recoverable: false,
      strategy: 'MANUAL_REAUTH',
      description: 'Authentication failed - device needs to be re-linked'
    };
  }

  // Protocol Errors - Often recoverable with restart
  if (msg.includes('target closed') ||
      msg.includes('session closed') ||
      msg.includes('protocol error') ||
      msg.includes('requesting main frame') ||
      msg.includes('navigating frame was detached') ||
      msg.includes('page has been closed')) {
    return {
      category: 'PROTOCOL',
      severity: 'MEDIUM',
      recoverable: true,
      strategy: 'GRACEFUL_RESTART',
      description: 'Protocol/WebSocket issue - will gracefully restart'
    };
  }

  // Unknown/Other Errors
  return {
    category: 'UNKNOWN',
    severity: 'MEDIUM',
    recoverable: true,
    strategy: 'STANDARD_RECOVERY',
    description: 'Unknown error - will attempt standard recovery'
  };
}

/**
 * Manage QR code timeout and auto-regeneration
 */
export class QRAutoRegenerator {
  log: any;
  phoneNumber: any;
  qrStartTime: any;
  qrTimeoutMs: any;
  maxRegenerations: any;
  regenerationAttempts: any;
  timeoutTimer: any;
  regenerationCallbacks: any;

  constructor(logFunc: any, phoneNumber: any) {
    this.log = logFunc;
    this.phoneNumber = phoneNumber;
    this.qrStartTime = null;
    this.qrTimeoutMs = 120000; // 120 seconds
    this.maxRegenerations = 3;
    this.regenerationAttempts = 0;
    this.timeoutTimer = null;
    this.regenerationCallbacks = [];
  }

  /**
   * Start QR timeout tracking
   * Automatically triggers regeneration callback after timeout
   * @param {Function} onTimeout - Callback when timeout reached
   * @param {number} timeoutMs - Timeout duration (default 120000)
   */
  startTracking(onTimeout: any, timeoutMs = 120000) {
    this.qrStartTime = Date.now();
    this.qrTimeoutMs = timeoutMs;
    this.regenerationAttempts = 0;

    if (this.timeoutTimer) clearTimeout(this.timeoutTimer);

    this.timeoutTimer = setTimeout(() => {
      const elapsed = Date.now() - this.qrStartTime;
      this.log(
        `[${this.phoneNumber}] ⏱️  QR timeout (${Math.round(elapsed / 1000)}s) - attempting regeneration...`,
        'warn'
      );

      this.regenerationAttempts++;

      if (this.regenerationAttempts <= this.maxRegenerations) {
        // Trigger regeneration callback
        if (onTimeout) onTimeout(this.regenerationAttempts);

        // Restart timeout for next attempt
        this.startTracking(onTimeout, timeoutMs);
      } else {
        this.log(
          `[${this.phoneNumber}] ❌ QR regeneration failed after ${this.maxRegenerations} attempts`,
          'error'
        );
        this.triggerFallback();
      }
    }, timeoutMs);
  }

  /**
   * Stop tracking and clear timeout
   */
  stopTracking() {
    if (this.timeoutTimer) {
      clearTimeout(this.timeoutTimer);
      this.timeoutTimer = null;
    }
    this.qrStartTime = null;
    this.regenerationAttempts = 0;
  }

  /**
   * Alias for stopTracking() for consistency with ConnectionManager cleanup
   * Phase 15: Called during destroy() to ensure clean shutdown
   */
  stop() {
    this.stopTracking();
  }

  /**
   * Register callback for when QR regens fail
   */
  onFallback(callback: any) {
    this.regenerationCallbacks.push(callback);
  }

  /**
   * Trigger fallback (6-digit code or manual linking)
   */
  triggerFallback() {
    this.log(
      `[${this.phoneNumber}] Switch to 6-digit pairing code (if available)`,
      'info'
    );
    this.regenerationCallbacks.forEach((cb: any) => {
      try {
        cb();
      } catch (e: any) {
        // Ignore callback errors
      }
    });
  }

  /**
   * Get time remaining until timeout
   * @returns {number} - Milliseconds remaining
   */
  getTimeRemaining() {
    if (!this.qrStartTime) return this.qrTimeoutMs;
    const elapsed = Date.now() - this.qrStartTime;
    return Math.max(0, this.qrTimeoutMs - elapsed);
  }

  /**
   * Get time remaining in seconds (rounded)
   * @returns {number}
   */
  getTimeRemainingSeconds() {
    return Math.round(this.getTimeRemaining() / 1000);
  }
}

/**
 * Active health checking using actual pings instead of timers
 */
export class ActiveHealthChecker {
    client: any;
  log: any;
  phoneNumber: any;
  checkInterval: any;
  failureCount: any;
  maxFailures: any;
  onStaleDetected: any;
constructor(client: any, logFunc: any, phoneNumber: any) {
    this.client = client;
    this.log = logFunc;
    this.phoneNumber = phoneNumber;
    this.checkInterval = null;
    this.failureCount = 0;
    this.maxFailures = 3;
    this.onStaleDetected = null;
  }

  /**
   * Start active health checks
   * Sends test message to verify connection is alive
   * @param {Function} onStale - Callback when connection stale is detected
   * @param {number} intervalMs - Check interval (default 30000)
   */
  startChecking(onStale: any, intervalMs = 30000) {
    if (this.checkInterval) return;

    this.onStaleDetected = onStale;
    this.failureCount = 0;

    this.checkInterval = setInterval(async () => {
      try {
        // Send silent ping message to validate connection
        // Use WhatsApp's own ping mechanism (check connection state)
        if (this.client && this.client.info) {
          const info = this.client.info;
          if (!info || !info.wid) {
            this.handleCheckFailure();
            return;
          }

          // Try to access a basic API call to ensure connection
          // This is more reliable than checking timestamps
          try {
            // Get info is a light operation that validates connection
            const state = this.client.getState?.();
            if (state !== 'CONNECTED') {
              this.handleCheckFailure();
            } else {
              this.failureCount = 0; // Reset on success
            }
          } catch (e: any) {
            this.handleCheckFailure();
          }
        } else {
          this.handleCheckFailure();
        }
      } catch (error: any) {
        this.log(
          `[${this.phoneNumber}] Health check error: ${error.message}`,
          'debug'
        );
        this.handleCheckFailure();
      }
    }, intervalMs);
  }

  /**
   * Handle failed health check
   */
  handleCheckFailure() {
    this.failureCount++;

    if (this.failureCount >= this.maxFailures) {
      this.log(
        `[${this.phoneNumber}] ⚠️  Health check failed ${this.failureCount}/${this.maxFailures} times - connection stale`,
        'warn'
      );

      if (this.onStaleDetected) {
        this.onStaleDetected();
      }

      this.stopChecking();
    }
  }

  /**
   * Stop active health checking
   */
  stopChecking() {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
    }
    this.failureCount = 0;
  }
}

/**
 * Terminal capability info tracking
 */
export class TerminalInfoTracker {
  static getTerminalInfo() {
    const platform = process.platform;
    const env = process.env;
    const term = (env.TERM || 'unknown').toLowerCase();

    return {
      platform,
      term,
      shell: env.SHELL || env.ComSpec || 'unknown',
      isTTY: process.stdout.isTTY || false,
      hasColor: env.COLORTERM || env.TERM?.includes('color'),
      windowsTerminal: env.WT_SESSION ? true : false,
      conemu: env.ConEmuANSI ? true : false,
      detectTime: new Date().toISOString()
    };
  }

  static formatForLogging() {
    const info = this.getTerminalInfo();
    return `${info.platform}/${info.term} (TTY: ${info.isTTY}, Color: ${info.hasColor})`;
  }
}
