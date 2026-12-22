import { FLEET_INDEX_ERROR_CODES } from './fleetRoles.constants.js';

export type CanonicalIndexErrorCode =
  (typeof FLEET_INDEX_ERROR_CODES)[keyof typeof FLEET_INDEX_ERROR_CODES];

export class CanonicalIndexError extends Error {
  public readonly code: CanonicalIndexErrorCode;

  constructor(code: CanonicalIndexErrorCode, message: string) {
    super(message);
    this.name = 'CanonicalIndexError';
    this.code = code;
  }
}
