// src/aicc-sanctum/council/aurora/aurora.schema.ts (< 350 lines | AEG-042)
import type { ViewingRoutePoint } from './aurora.types';

export function validateViewingPoints(input: unknown): readonly ViewingRoutePoint[] {
  if (!Array.isArray(input)) {
    throw new Error('AURORA_SCHEMA_ERR:POINTS_MUST_BE_ARRAY');
  }
  return input.map((item, idx) => {
    if (
      typeof item !== 'object' ||
      item === null ||
      typeof (item as ViewingRoutePoint).id !== 'string' ||
      typeof (item as ViewingRoutePoint).lat !== 'number' ||
      typeof (item as ViewingRoutePoint).lng !== 'number'
    ) {
      throw new Error(`AURORA_SCHEMA_ERR:INVALID_POINT_AT_${idx}`);
    }
    return item as ViewingRoutePoint;
  });
}
