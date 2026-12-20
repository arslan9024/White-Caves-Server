// server/controllers/shared/routeParams.fp.ts (< 350 lines | AEG-042)
import type { Request } from 'express';

export type RouteRequest = Request<Record<string, string>>;

/**
 * Normalizes an Express route param (`string | string[] | undefined`) to a trimmed
 * non-empty string, or `null` when missing/empty.
 */
export const routeParamToString = (value: string | string[] | undefined): string | null => {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value;
  }
  if (Array.isArray(value) && value.length > 0 && typeof value[0] === 'string') {
    const first = value[0].trim();
    return first.length > 0 ? first : null;
  }
  return null;
};
