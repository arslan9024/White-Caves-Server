/**
 * V7 Point 97: Slow Query Threshold Alert (>250ms).
 * Wraps Prisma query execution or timing callbacks to log structured warnings
 * whenever a database operation exceeds the configured threshold.
 */

export const DEFAULT_SLOW_QUERY_THRESHOLD_MS = 250;

export interface SlowQueryEvent {
  model?: string;
  operation: string;
  durationMs: number;
  thresholdMs: number;
}

export type SlowQueryLogger = (event: SlowQueryEvent) => void;

export function defaultSlowQueryLogger(event: SlowQueryEvent): void {
  console.warn(
    JSON.stringify({
      event: 'PRISMA_SLOW_QUERY',
      model: event.model ?? 'raw',
      operation: event.operation,
      durationMs: Math.round(event.durationMs),
      thresholdMs: event.thresholdMs,
    })
  );
}

/**
 * Measures an async query function and invokes `onSlowQuery` if duration >= thresholdMs.
 */
export async function measurePrismaQuery<T>(
  operation: string,
  fn: () => Promise<T>,
  options?: {
    model?: string;
    thresholdMs?: number;
    onSlowQuery?: SlowQueryLogger;
  }
): Promise<T> {
  const thresholdMs = options?.thresholdMs ?? DEFAULT_SLOW_QUERY_THRESHOLD_MS;
  const onSlowQuery = options?.onSlowQuery ?? defaultSlowQueryLogger;
  const start = performance.now();
  try {
    return await fn();
  } finally {
    const durationMs = performance.now() - start;
    if (durationMs >= thresholdMs) {
      onSlowQuery({
        model: options?.model,
        operation,
        durationMs,
        thresholdMs,
      });
    }
  }
}
