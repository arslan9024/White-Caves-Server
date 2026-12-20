// server/services/whatsapp/preOutreachGates.fp.ts (< 350 lines | AEG-042, AEG-043-P & AEG-046)
import type { ContactRole, FleetHistoryStatus } from '../leads/dh2ClusterLedger.fp';

export interface FiveGateCandidate {
  readonly phoneE164: string;
  readonly inGoogleSheet: boolean;
  readonly inGoogleContacts: boolean;
  readonly role: ContactRole;
  readonly community: string;
  readonly whatsappRegistered: boolean;
  readonly fleetHistory: FleetHistoryStatus;
  readonly onPrimaryMaster: boolean;
  readonly containsPrivateUnitIds: boolean;
}

export interface FiveGateVerdict {
  readonly allowed: boolean;
  readonly failedGates: readonly string[];
}

/**
 * Compute Dubai GST (UTC+4) hour [0..23].
 */
export function getDubaiGstHour(nowUtc: Date): number {
  return (nowUtc.getUTCHours() + 4) % 24;
}

/**
 * 5-Gate Pre-Outreach Validator:
 * 1. Sheet + Google Contacts synced
 * 2. Strictly LANDLORD in DAMAC Hills 2
 * 3. Active on WhatsApp (whatsappRegistered === true)
 * 4. Not already WARM/HOT on Primary Master (+971505760056)
 * 5. Dubai quiet hours (09:00-21:00 GST) & AEG-043-P privacy check
 */
export function validateFiveOutreachGates(
  candidate: FiveGateCandidate,
  nowUtc: Date = new Date(Date.now()),
): FiveGateVerdict {
  const failedGates: string[] = [];

  if (!candidate.inGoogleSheet || !candidate.inGoogleContacts) {
    failedGates.push('GATE_1_MISSING_SHEET_OR_CONTACTS');
  }
  if (
    candidate.role !== 'LANDLORD' ||
    !candidate.community.toLowerCase().includes('damac hills 2')
  ) {
    failedGates.push('GATE_2_NOT_DH2_LANDLORD');
  }
  if (!candidate.whatsappRegistered) {
    failedGates.push('GATE_3_WHATSAPP_UNREGISTERED');
  }
  if (candidate.onPrimaryMaster) {
    failedGates.push('GATE_4_ALREADY_ON_PRIMARY_MASTER');
  }
  const gstHour = getDubaiGstHour(nowUtc);
  if (gstHour < 9 || gstHour >= 21) {
    failedGates.push('GATE_5_DUBAI_QUIET_HOURS');
  }
  if (candidate.containsPrivateUnitIds) {
    failedGates.push('GATE_5_AEG_043_P_PRIVACY_VIOLATION');
  }

  return {
    allowed: failedGates.length === 0,
    failedGates,
  };
}
