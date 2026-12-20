/**
 * AEG-052: Entity vs. Collection Cardinality & RUP Action Binding
 * Shared canonical contract for White Caves ecosystem.
 */

export type CardinalityKind = 'SINGLE' | 'COLLECTION';

export interface Entity<T, TId extends string = string> {
  readonly kind: 'SINGLE';
  readonly id: TId;
  readonly record: T;
}

export interface EntityCollection<T, TId extends string = string> {
  readonly kind: 'COLLECTION';
  readonly items: readonly T[];
  readonly byId: ReadonlyMap<TId, T>;
  readonly count: number;
}

export type RUPActionTarget<T> = Entity<T> | EntityCollection<T>;

export interface RUPUnitAction<T, TResult> {
  readonly cardinality: 'SINGLE';
  readonly name: string;
  readonly execute: (target: Entity<T>) => TResult;
}

export interface RUPBatchAction<T, TResult> {
  readonly cardinality: 'COLLECTION';
  readonly name: string;
  readonly execute: (target: EntityCollection<T>) => TResult;
}

export type RUPAction<TTarget, TResult> =
  | RUPUnitAction<TTarget, TResult>
  | RUPBatchAction<TTarget, TResult>;

/** Wrap a single hydrated DB row/instance as an Entity<T>. */
export function toEntity<T, TId extends string = string>(
  id: TId,
  record: T,
): Entity<T, TId> {
  return { kind: 'SINGLE', id, record };
}

/** Wrap a multi-row query result or roster as an indexed EntityCollection<T>. */
export function toEntityCollection<T, TId extends string = string>(
  items: readonly T[],
  getId: (item: T) => TId,
): EntityCollection<T, TId> {
  const byId = new Map<TId, T>();
  for (const item of items) {
    byId.set(getId(item), item);
  }
  return {
    kind: 'COLLECTION',
    items,
    byId,
    count: items.length,
  };
}

/** Type guard for single Entity<T>. */
export function isSingleEntity<T>(
  target: RUPActionTarget<T>,
): target is Entity<T> {
  return target.kind === 'SINGLE';
}

/** Type guard for EntityCollection<T>. */
export function isEntityCollection<T>(
  target: RUPActionTarget<T>,
): target is EntityCollection<T> {
  return target.kind === 'COLLECTION';
}

/** Pure FP transform over an EntityCollection<T> without N+1 side effects. */
export function mapEntityCollection<T, U, TId extends string = string>(
  collection: EntityCollection<T, TId>,
  transform: (item: T) => U,
  getId: (item: U) => TId,
): EntityCollection<U, TId> {
  return toEntityCollection(collection.items.map(transform), getId);
}
