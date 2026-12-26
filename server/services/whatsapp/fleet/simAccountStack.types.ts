import { FLEET_MASTER_PHONE_DIGITS } from '../fleet.constants.js';
/**
 * simAccountStack.types.ts — Types for the Sovereign SIM Account Stack (LIFO).
 * AEG-042 (types slice, <350 lines) | AEG-043-P (masked phone identity)
 */

export type SimAccountRoleTier =
  | 'SOVEREIGN_MASTER'
  | 'MASTER_HELPER'
  | 'SERVANT'
  | 'HUNTER';

export type SimAccountStatus =
  | 'READY'
  | 'AUTHENTICATING'
  | 'DISCONNECTED'
  | 'UNDER_REVIEW'
  | 'RATE_LIMITED';

export interface SimAccountNode {
  /** Canonical phone-derived key (e.g. FLEET_MASTER_PHONE_DIGITS — never "sim-0") */
  accountKey: string;
  /** Masked display ID (e.g. "***0056") */
  maskedPhone: string;
  displayName: string;
  roleTier: SimAccountRoleTier;
  status: SimAccountStatus;
  isPinnedMaster: boolean;
}

export interface SimAccountStackEntry extends SimAccountNode {
  /** 1-based stack depth (1 = bottom/Master, N = top) */
  stackPosition: number;
}
