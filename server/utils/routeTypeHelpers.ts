/**
 * Shared TypeScript narrowing helpers for Express route handlers.
 */

/**
 * Safely extract an error message from an unknown caught value.
 */
export function getErrorMessage(error: unknown, fallback = 'Unknown error'): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return fallback;
}

/**
 * Narrow an Express req.query value to a single string if present.
 */
export function asQueryString(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  return undefined;
}

/**
 * Parse an integer from an Express req.query value with a safe fallback.
 */
export function asQueryInt(value: unknown, fallback: number): number {
  const str = asQueryString(value);
  if (!str) return fallback;
  const parsed = parseInt(str, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

/**
 * Narrow an Express req.params value to a single string.
 */
export function asParamString(value: string | string[] | undefined): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  return '';
}
