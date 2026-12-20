/**
 * SafeLogger - Fallback Logger for Module Initialization
 * 
 * Provides safe logging with fallback to console if main logger unavailable
 * Used by Phase 7 modules during early initialization before logger is ready
 * 
 * Version: 1.0
 * Created: February 14, 2026
 * Status: Production Ready
 */

class SafeLogger {
  context: any;
  useGlobalLogger: any;

  constructor(context = 'Linda') {
    this.context = context;
    this.useGlobalLogger = false;
  }

  /**
   * Try to use global logger, fallback to console
   */
  log(level: any, message: any, ...args: any[]) {
    const formattedMessage = args.length
      ? `${message} ${args.map((a: any) => (a instanceof Error ? a.message : typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ')}`
      : message;
    try {
      // Try to use global logger if available
      const g = global as unknown as Record<string, any>;
      if (typeof global !== 'undefined' && g.logger && typeof g.logger[level.toLowerCase()] === 'function') {
        this.useGlobalLogger = true;
        g.logger[level.toLowerCase()](formattedMessage);
        return;
      }
    } catch (e: any) {
      // Ignore - will fallback to console
    }

    // Fallback to console
    const timestamp = new Date().toLocaleTimeString();
    const prefixMap: Record<string, string> = {
      'ERROR': '❌',
      'WARN': '⚠️ ',
      'INFO': 'ℹ️ ',
      'DEBUG': '🔍',
      'TRACE': '📍'
    };
    const prefix = prefixMap[String(level)] || 'ℹ️ ';

    console.log(`[${timestamp}] ${prefix} [${this.context}] ${formattedMessage}`);
  }

  error(msg: any, ...args: any[]) {
    this.log('ERROR', msg, ...args);
  }

  warn(msg: any, ...args: any[]) {
    this.log('WARN', msg, ...args);
  }

  info(msg: any, ...args: any[]) {
    this.log('INFO', msg, ...args);
  }

  debug(msg: any, ...args: any[]) {
    this.log('DEBUG', msg, ...args);
  }

  trace(msg: any, ...args: any[]) {
    this.log('TRACE', msg, ...args);
  }
}

/**
 * Factory function to create safe logger
 */
function getSafeLogger(context = 'Linda') {
  return new SafeLogger(context);
}

export { SafeLogger, getSafeLogger };
export default getSafeLogger;
