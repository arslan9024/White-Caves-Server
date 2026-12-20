import { db } from '../../../db.js';
import { getSocketServer } from '../../socketServer.js';
import { createLogger } from '../../../utils/logger.js';

const log = createLogger('LeadTierPromotion');

export interface LeadTierPromotionResult {
  promoted: boolean;
  leadId?: string;
  previousTier?: string;
  newTier?: string;
}

/**
 * Pure helper: extracts the last 9 digits of a WhatsApp JID or phone string
 * for suffix matching against stored Lead phone numbers.
 */
export function extractPhoneSuffix(rawFrom: string): string | null {
  const digits = rawFrom.replace(/@.*$/, '').replace(/\D/g, '');
  if (digits.length < 7) return null;
  return digits.slice(-9);
}

/**
 * Automated Lead-Tier Promotion:
 * When an inbound reply arrives on `linda:message`, promotes `ICE_COLD` leads
 * to `COLD` and emits `linda:lead-tier-updated` to the `crm` Socket.io room.
 */
export async function promoteIceColdLeadOnReply(rawFrom: string): Promise<LeadTierPromotionResult> {
  try {
    const suffix = extractPhoneSuffix(rawFrom);
    if (!suffix) return { promoted: false };

    const lead = await (db as unknown as Record<string, any>).lead.findFirst({
      where: {
        phone: { endsWith: suffix },
      },
      select: { id: true, tier: true },
    });

    if (!lead || String(lead.tier ?? '').toUpperCase() !== 'ICE_COLD') {
      return { promoted: false };
    }

    const previousTier = 'ICE_COLD';
    const newTier = 'COLD';

    await (db as unknown as Record<string, any>).lead.update({
      where: { id: lead.id },
      data: { tier: newTier, previousTier },
    });

    getSocketServer()?.getIO().to('crm').emit('linda:lead-tier-updated', {
      leadId: lead.id,
      previousTier,
      newTier,
    });

    log.info(`Promoted lead ${lead.id} from ${previousTier} to ${newTier} on inbound reply`);
    return { promoted: true, leadId: lead.id, previousTier, newTier };
  } catch (err) {
    log.warn(`Lead-tier promotion skipped: ${err instanceof Error ? err.message : String(err)}`);
    return { promoted: false };
  }
}
