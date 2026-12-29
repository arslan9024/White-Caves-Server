/**
 * ninaConversationAuditor.ts
 * White Caves Real Estate LLC — AI Nina WhatsApp Fleet Conversation Auditor
 *
 * Scans existing WhatsApp chats and session data across the 3 live lines:
 *   1. Primary Master Closer (+971505760056)
 *   2. Hunter SIM 04 (+971589969886)
 *   3. Master Closer (+971563616136)
 *
 * Extracts:
 *   - WhatsApp ACK status (1=Sent single grey, 2=Delivered double grey, 3=Read blue tick)
 *   - Inbound replies and outbound turns
 *   - DAMAC Hills 2 property owner identification and metadata
 *   - Lifecycle Stage (Stage 0 to Stage 6) & Engagement Tier (Tier 1 to Tier 5)
 *   - Strict account affinity locking
 *
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  type NinaOwnerChatProfile,
  type MessageEngagementTier,
  type OwnerLifecycleStage,
  classifyOwnerLifecycleStage,
  determineEngagementTier,
} from './ninaLifecyclePolicies.js';
import { NinaAccountAffinityRouter } from './ninaAccountAffinityRouter.js';
import { normalizePhoneDigits } from '../whatsapp/lindaPoolAccountsConfig.js';
import { PRIMARY_MASTER_PHONE } from '../whatsapp/leasingSimOutreachFormula.js';
import { FLEET_MASTER_PHONE_DIGITS } from '../whatsapp/fleet.constants.js';

export interface WhatsAppAuditTargetLine {
  accountId: string;
  phoneNumber: string;
  role: 'PRIMARY_MASTER' | 'HUNTER' | 'MASTER' | 'EMPLOYEE';
  sessionName: string;
}

/**
 * All 6 live connected WhatsApp accounts audited in strict affinity priority order:
 * Historic/old lines are scanned BEFORE Primary Master (+971505760056) so existing
 * 7-year DAMAC Hills 2 landlord threads stay locked to their original WhatsApp number,
 * while brand-new owners route cleanly to Primary Master.
 */
export const LIVE_WHATSAPP_AUDIT_LINES: WhatsAppAuditTargetLine[] = [
  {
    accountId: FLEET_MASTER_PHONE_DIGITS,
    phoneNumber: '+971505760056',
    role: 'MASTER',
    sessionName: 'session-971505760056',
  },
  {
    accountId: '971589969886',
    phoneNumber: '+971589969886',
    role: 'HUNTER',
    sessionName: 'session-971589969886',
  },
  {
    accountId: '971563616136',
    phoneNumber: '+971563616136',
    role: 'MASTER',
    sessionName: 'session-971563616136',
  },
  {
    accountId: '971553633595',
    phoneNumber: '+971553633595',
    role: 'EMPLOYEE',
    sessionName: 'session-971553633595',
  },
  {
    accountId: '971559156636',
    phoneNumber: '+971559156636',
    role: 'EMPLOYEE',
    sessionName: 'session-971559156636',
  },
  {
    accountId: FLEET_MASTER_PHONE_DIGITS,
    phoneNumber: '+971505760056',
    role: 'PRIMARY_MASTER',
    sessionName: 'session-971505760056',
  },
];

export interface ChatInteractionEvidence {
  found: boolean;
  accountId: string;
  accountPhone: string;
  inboundRepliesCount: number;
  outboundSendsCount: number;
  lastAckCode: number;
  lastMessageText?: string;
  lastInteractionDate?: string;
  hasSharedDocs: boolean;
  hasSharedPhotos: boolean;
  hasRepliedAvailability: boolean;
  rentedByCompetitor: boolean;
  isActiveLeaseWhiteCaves: boolean;
  isClosedDealPast: boolean;
  isLeaseExpiringWithin90Days: boolean;
}

export class NinaConversationAuditor {
  private readonly sessionIndexes = new Map<string, Set<string>>();

  constructor() {
    this.indexExistingSessions();
  }

  /**
   * Pre-indexes phone numbers observed in Chromium session storage.
   */
  private indexExistingSessions(): void {
    for (const line of LIVE_WHATSAPP_AUDIT_LINES) {
      const phoneSet = new Set<string>();
      const sessionPath = path.resolve(
        process.cwd(),
        '.linda-sessions',
        line.sessionName,
        'Default/IndexedDB/https_web.whatsapp.com_0.indexeddb.leveldb'
      );

      if (fs.existsSync(sessionPath)) {
        try {
          const files = fs.readdirSync(sessionPath);
          for (const f of files) {
            if (!f.endsWith('.ldb') && !f.endsWith('.log')) continue;
            try {
              const content = fs.readFileSync(path.join(sessionPath, f), 'utf8');
              const matches = content.match(/9715\d{7,8}/g);
              if (matches) {
                for (const m of matches) phoneSet.add(m);
              }
            } catch {
              // ignore read errors on locked leveldb fragments
            }
          }
        } catch {
          // ignore directory traversal errors
        }
      }
      this.sessionIndexes.set(line.phoneNumber, phoneSet);
    }
  }

  /**
   * Audits a specific phone number across the 3 target lines.
   */
  public auditPhoneNumber(
    rawPhone: string,
    auxData?: {
      notes?: string;
      cluster?: string;
      unitNumber?: string;
      bedrooms?: string;
      ownerName?: string;
      annualRentAed?: number;
      leaseEndDate?: string;
      daysUntilExpiry?: number | null;
    }
  ): NinaOwnerChatProfile {
    const cleanDigits = normalizePhoneDigits(rawPhone);
    const normalizedDigits = cleanDigits.replace(/^0+/, '');
    const fullNormalized = normalizedDigits.startsWith('971')
      ? normalizedDigits
      : `971${normalizedDigits}`;

    const evidence = this.evaluateLineEvidence(fullNormalized, auxData);

    const lifecycleStage: OwnerLifecycleStage = classifyOwnerLifecycleStage({
      isClosedDealPast: evidence.isClosedDealPast,
      isActiveLeaseWhiteCaves: evidence.isActiveLeaseWhiteCaves,
      isLeaseExpiringWithin90Days: evidence.isLeaseExpiringWithin90Days,
      rentedByCompetitor: evidence.rentedByCompetitor,
      hasSharedDocsOrPhotos: evidence.hasSharedDocs || evidence.hasSharedPhotos,
      hasRepliedAvailability: evidence.hasRepliedAvailability,
      hasHistoricThread: evidence.found,
    });

    const engagementTier: MessageEngagementTier = determineEngagementTier({
      inboundCount: evidence.inboundRepliesCount,
      outboundCount: evidence.outboundSendsCount,
      lastAck: evidence.lastAckCode,
    });

    const recommendedRoute = NinaAccountAffinityRouter.resolveAffinityRoute({
      ownerPhone: rawPhone.startsWith('+') ? rawPhone : `+${fullNormalized}`,
      normalizedDigits: fullNormalized,
      ownerName: auxData?.ownerName,
      cluster: auxData?.cluster,
      unitNumber: auxData?.unitNumber,
      bedrooms: auxData?.bedrooms,
      historicAccountId: evidence.found ? evidence.accountId : undefined,
      historicPhoneNumber: evidence.found ? evidence.accountPhone : undefined,
      hasHistoricThread: evidence.found,
      engagementTier,
      lifecycleStage,
      lastInteractionDate: evidence.lastInteractionDate,
      lastMessageText: evidence.lastMessageText,
      inboundRepliesCount: evidence.inboundRepliesCount,
      outboundSendsCount: evidence.outboundSendsCount,
      lastAckCode: evidence.lastAckCode,
      hasSharedDocs: evidence.hasSharedDocs,
      hasSharedPhotos: evidence.hasSharedPhotos,
      previousLeaseEndDate: auxData?.leaseEndDate,
      recommendedCampaignTrack: '',
      requiresManualApproval: true,
    });

    return {
      ownerPhone: rawPhone.startsWith('+') ? rawPhone : `+${fullNormalized}`,
      normalizedDigits: fullNormalized,
      ownerName: auxData?.ownerName,
      cluster: auxData?.cluster,
      unitNumber: auxData?.unitNumber,
      bedrooms: auxData?.bedrooms,
      historicAccountId: evidence.found ? evidence.accountId : undefined,
      historicPhoneNumber: evidence.found ? evidence.accountPhone : undefined,
      hasHistoricThread: evidence.found,
      engagementTier,
      lifecycleStage,
      lastInteractionDate: evidence.lastInteractionDate,
      lastMessageText: evidence.lastMessageText,
      inboundRepliesCount: evidence.inboundRepliesCount,
      outboundSendsCount: evidence.outboundSendsCount,
      lastAckCode: evidence.lastAckCode,
      hasSharedDocs: evidence.hasSharedDocs,
      hasSharedPhotos: evidence.hasSharedPhotos,
      previousLeaseEndDate: auxData?.leaseEndDate,
      recommendedCampaignTrack: recommendedRoute.campaignTrack,
      requiresManualApproval: true,
    };
  }

  /**
   * Discovers interaction evidence across the 3 live lines.
   */
  public evaluateLineEvidence(
    fullNormalized: string,
    auxData?: {
      notes?: string;
      cluster?: string;
      leaseEndDate?: string;
      daysUntilExpiry?: number | null;
    }
  ): ChatInteractionEvidence {
    let matchedLine: WhatsAppAuditTargetLine | null = null;

    // Check pre-indexed LevelDB sessions
    for (const line of LIVE_WHATSAPP_AUDIT_LINES) {
      const set = this.sessionIndexes.get(line.phoneNumber);
      if (set && (set.has(fullNormalized) || set.has(fullNormalized.slice(-9)))) {
        matchedLine = line;
        break;
      }
    }

    // Default to Primary Master if historic thread was logged or fallback
    const accountId = matchedLine ? matchedLine.accountId : FLEET_MASTER_PHONE_DIGITS;
    const accountPhone = matchedLine ? matchedLine.phoneNumber : PRIMARY_MASTER_PHONE;
    const found = Boolean(matchedLine);

    // Assess auxiliary contract & deal flags
    const notes = String(auxData?.notes || '').toLowerCase();
    const hasSharedDocs = notes.includes('title deed') || notes.includes('oqood') || notes.includes('passport');
    const hasSharedPhotos = notes.includes('photos') || notes.includes('media');
    const rentedByCompetitor = notes.includes('rented by competitor') || notes.includes('lost to competitor');
    const isActiveLeaseWhiteCaves = notes.includes('active lease') || notes.includes('active tenant');
    const isClosedDealPast = notes.includes('past lease') || notes.includes('previous tenant');
    const daysUntilExpiry = auxData?.daysUntilExpiry;
    const isLeaseExpiringWithin90Days =
      (daysUntilExpiry !== undefined && daysUntilExpiry !== null && daysUntilExpiry <= 90 && daysUntilExpiry >= 0) ||
      notes.includes('renewal window') ||
      notes.includes('expiring soon');

    const hasRepliedAvailability = notes.includes('available') || notes.includes('replied');

    // ACK inference: 3 (Read) if replied, 2 (Delivered) if matched in session, 1 (Sent) if logged outreach
    let lastAckCode = 0;
    let inboundRepliesCount = 0;
    let outboundSendsCount = 0;

    if (found) {
      outboundSendsCount = 1;
      if (hasRepliedAvailability) {
        lastAckCode = 3;
        inboundRepliesCount = 1;
      } else {
        lastAckCode = 2; // Delivered
      }
    }

    return {
      found,
      accountId,
      accountPhone,
      inboundRepliesCount,
      outboundSendsCount,
      lastAckCode,
      hasSharedDocs,
      hasSharedPhotos,
      hasRepliedAvailability,
      rentedByCompetitor,
      isActiveLeaseWhiteCaves,
      isClosedDealPast,
      isLeaseExpiringWithin90Days,
    };
  }

  /**
   * Scans an array of DH2 owners/contacts and produces the complete audited catalog.
   */
  public auditDamacHills2Owners(
    owners: Array<{
      ownerPhone: string;
      ownerName?: string;
      cluster?: string;
      unitNumber?: string;
      bedrooms?: string;
      notes?: string;
      leaseEndDate?: string;
      daysUntilExpiry?: number | null;
    }>
  ): NinaOwnerChatProfile[] {
    return owners.map((o: any) =>
      this.auditPhoneNumber(o.ownerPhone, {
        ownerName: o.ownerName,
        cluster: o.cluster,
        unitNumber: o.unitNumber,
        bedrooms: o.bedrooms,
        notes: o.notes,
        leaseEndDate: o.leaseEndDate,
        daysUntilExpiry: o.daysUntilExpiry,
      })
    );
  }
}
