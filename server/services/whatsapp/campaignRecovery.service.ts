import logger from '../../utils/logger.js';
import { diagnoseDh2Parts, type Dh2PartNumber } from './dh2Diagnostics.service.js';
import { campaignTelemetryCollector } from './campaignTelemetryCollector.service.js';

export interface CampaignRecoveryReport {
  recoveredAt: string;
  connectedSimsCount: number;
  globalOutreachPaused: boolean;
  parts: Array<{
    part: Dh2PartNumber;
    campaignId: string;
    previousStatus: string;
    recoveredStatus: 'RUNNING' | 'PAUSED' | 'STALLED' | 'IDLE';
    queued: number;
    sent: number;
    failed: number;
  }>;
}

export class CampaignRecoveryService {
  async recoverOnStartup(parts: Dh2PartNumber[] = ['1', '6']): Promise<CampaignRecoveryReport> {
    const diag = await diagnoseDh2Parts(parts);
    campaignTelemetryCollector.setWhatsappConnected(diag.connectedSimsCount > 0);

    const recoveredParts: CampaignRecoveryReport['parts'] = [];

    for (const part of parts) {
      const key = `part${part}`;
      const info = diag.parts[key];
      if (!info) continue;

      let recoveredStatus: 'RUNNING' | 'PAUSED' | 'STALLED' | 'IDLE' = 'IDLE';
      if (diag.globalOutreachPaused || info.status === 'paused') {
        recoveredStatus = 'PAUSED';
      } else if (info.status === 'stalled' || (info.queued > 0 && diag.connectedSimsCount === 0)) {
        recoveredStatus = 'STALLED';
      } else if (info.status === 'active' || info.queued > 0) {
        recoveredStatus = 'RUNNING';
      }

      campaignTelemetryCollector.updatePart(key, {
        partId: info.partId,
        campaignId: info.campaignId,
        status: recoveredStatus,
        total: info.sent + info.queued + info.failed,
        queued: info.queued,
        sent: info.sent,
        delivered: info.sent,
        failed: info.failed,
        skippedInvalidJid: info.skippedInvalidJid,
        lastSentAt: info.lastSentAt,
        nextSendEtaSec: info.nextSendEta ? 35 : null,
        lastError: info.lastError,
      });

      recoveredParts.push({
        part,
        campaignId: info.campaignId,
        previousStatus: info.status,
        recoveredStatus,
        queued: info.queued,
        sent: info.sent,
        failed: info.failed,
      });
    }

    logger.info(
      `[CampaignRecovery] Startup recovery complete: SIMs=${diag.connectedSimsCount}/${diag.totalSimsCount}, ` +
        recoveredParts.map((p: any) => `Part${p.part}=${p.recoveredStatus}(sent=${p.sent},queued=${p.queued})`).join(' | ')
    );

    return {
      recoveredAt: new Date().toISOString(),
      connectedSimsCount: diag.connectedSimsCount,
      globalOutreachPaused: diag.globalOutreachPaused,
      parts: recoveredParts,
    };
  }
}

export const campaignRecoveryService = new CampaignRecoveryService();
