export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export function formatStructuredLog(
  level: LogLevel,
  message: string,
  meta: Record<string, unknown> = {},
  minLevel: LogLevel = (process.env.LOG_LEVEL as LogLevel) || 'info',
): string | null {
  if ((LEVEL_RANK[level] ?? 20) < (LEVEL_RANK[minLevel] ?? 20)) return null;
  return JSON.stringify({
    ts: new Date().toISOString(),
    level,
    msg: message,
    ...meta,
  });
}
