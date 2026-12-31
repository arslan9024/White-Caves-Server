import type { ServerDataClassification } from './dataClassification.js';
import {
  DATA_CLASSIFICATION_MATRIX,
  DEFAULT_UNREGISTERED_CLASSIFICATION,
} from './dataClassification.data.js';

/**
 * 2. Pure resolver: matches (method, path) against DATA_CLASSIFICATION_MATRIX.
 * Fails closed to DEFAULT_UNREGISTERED_CLASSIFICATION ('INTERNAL') when no rule matches.
 */
export function resolveDataClassification(
  method: string,
  path: string,
): ServerDataClassification {
  const normalizedMethod = method.toUpperCase();
  const normalizedPath = path.split('?')[0] ?? path;

  const matched = DATA_CLASSIFICATION_MATRIX.find((rule) => {
    const prefixMatch =
      normalizedPath === rule.routePrefix ||
      normalizedPath.startsWith(`${rule.routePrefix}/`);
    const methodMatch =
      rule.methods.includes('*') || rule.methods.includes(normalizedMethod);
    return prefixMatch && methodMatch;
  });

  return matched ? matched.classification : DEFAULT_UNREGISTERED_CLASSIFICATION;
}

export type ClassificationAllowlist<T extends Record<string, unknown>> = Record<
  ServerDataClassification,
  readonly (keyof T)[]
>;

/**
 * 3. Fail-closed field-level DTO projection (AEG-051):
 * Projects an entity through the allowlist for the resolved classification tier.
 */
export function projectByClassification<T extends Record<string, unknown>>(
  entity: T,
  classification: ServerDataClassification,
  allowlist: ClassificationAllowlist<T>,
): Partial<T> {
  const allowedKeys = allowlist[classification] ?? [];
  const projected: Partial<T> = {};
  for (const key of allowedKeys) {
    if (Object.prototype.hasOwnProperty.call(entity, key)) {
      projected[key] = entity[key];
    }
  }
  return projected;
}
