/**
 * cleanupOrphanedSessions.constants.ts — Typed constants for orphaned session quarantine & cleanup.
 * AEG-042 (constants slice, zero hardcoded values) | AEG-043-P (masked MSISDN guardrails)
 */

import { FLEET_MASTER_PHONE_DIGITS } from '../server/services/whatsapp/fleet.constants.js';

export const INVALID_SESSION_IDS: ReadonlySet<string> = new Set([
  'undefined',
  'null',
  '',
]);

export const CONTROL_SESSION_ID = 'linda-outreach-control' as const;
export const UNDER_REVIEW_STATUS = 'UNDER_REVIEW' as const;

export const PROTECTED_PHONE_SUFFIXES: ReadonlySet<string> = new Set([
  FLEET_MASTER_PHONE_DIGITS.slice(-4),
  '6136',
]);

export const AUTH_BASE_DIR_NAME = '.wwebjs_auth';
export const SECRETS_ENV_RELATIVE_PATH = '../secrets/.env';
export const SESSION_DIR_PREFIX = 'session-';
export const APPLY_FLAG = '--apply';
export const MASKED_NONE = '***NONE';
export const MASKED_INVALID = '***INVALID';
export const PHONE_SUFFIX_LENGTH = 4;
