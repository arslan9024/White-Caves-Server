/**
 * @file leadStatus.fp.ts
 * @description Pure functional Lead Status validators and transition helpers (AEG-046, AEG-047).
 */

import {
  ACTIVE_LEAD_STATUSES,
  LEAD_STATUS,
  TERMINAL_LEAD_STATUSES,
  type LeadStatus,
} from './leadStatus.constants.js';

const ALL_STATUSES = new Set<string>(Object.values(LEAD_STATUS));

export function isValidLeadStatus(value: string): value is LeadStatus {
  return ALL_STATUSES.has(value);
}

export function normalizeLeadStatus(value: string | null | undefined): LeadStatus {
  if (!value) {
    return LEAD_STATUS.NEW;
  }
  const normalized = value.trim().toUpperCase().replace(/[\s-]+/g, '_');
  return isValidLeadStatus(normalized) ? normalized : LEAD_STATUS.NEW;
}

export function isTerminalLeadStatus(status: LeadStatus): boolean {
  return TERMINAL_LEAD_STATUSES.includes(status);
}

export function isActiveLeadStatus(status: LeadStatus): boolean {
  return ACTIVE_LEAD_STATUSES.includes(status);
}
