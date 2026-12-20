/**
 * cleanupOrphanedSim0.constants.ts — Typed constants for orphaned sim-0 quarantine & cleanup.
 * AEG-042 (constants slice, zero hardcoded values) | AEG-043-P (masked MSISDN guardrails)
 */

export const INVALID_SESSION_IDS: ReadonlySet<string> = new Set([
  'sim-0',
  'sim_0',
  'undefined',
  'null',
  '',
]);

export const PROTECTED_PHONE_SUFFIXES: ReadonlySet<string> = new Set([
  '0056',
  '6136',
]);

export const AUTH_BASE_DIR_NAME = '.wwebjs_auth';
export const SECRETS_ENV_RELATIVE_PATH = '../secrets/.env';
export const SESSION_DIR_PREFIX = 'session-';
export const APPLY_FLAG = '--apply';
export const MASKED_NONE = '***NONE';
export const MASKED_INVALID = '***INVALID';
export const PHONE_SUFFIX_LENGTH = 4;
