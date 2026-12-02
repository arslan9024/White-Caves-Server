/**
 * waMediaHandler.service.ts — Inbound WhatsApp Media & OCR Handler (AEG-046)
 *
 * Captures inbound images/PDFs/voice notes, attaches AEG-043-P masked media
 * references to the lead record, and streams media badges to Socket.IO `feed:inbound`.
 */

import crypto from 'node:crypto';
import type { Server as SocketIOServer } from 'socket.io';

export type InboundMediaKind = 'image' | 'pdf' | 'voice' | 'document';

export interface InboundMediaPayload {
  leadId: string;
  senderMasked: string;
  kind: InboundMediaKind;
  mimeType: string;
  sizeBytes: number;
  ocrSummary?: string;
}

export interface MaskedMediaAttachment {
  mediaId: string;
  leadId: string;
  kind: InboundMediaKind;
  mimeType: string;
  sizeBytes: number;
  maskedRef: string;
  badgeLabel: string;
  ocrSummary?: string;
  receivedAt: string;
}

const BADGE_LABELS: Record<InboundMediaKind, string> = {
  image: 'IMG',
  pdf: 'PDF',
  voice: 'VOICE',
  document: 'DOC',
};

export class WaMediaHandlerService {
  private readonly attachments = new Map<string, MaskedMediaAttachment[]>();

  /**
   * Capture inbound media, mask reference per AEG-043-P, and emit to `feed:inbound`.
   */
  public handleInboundMedia(
    payload: InboundMediaPayload,
    io?: SocketIOServer,
  ): MaskedMediaAttachment {
    const mediaId = crypto.randomUUID();
    const maskedRef = `wa-media://${payload.kind}/${mediaId.slice(0, 12)}`;
    const attachment: MaskedMediaAttachment = {
      mediaId,
      leadId: payload.leadId,
      kind: payload.kind,
      mimeType: payload.mimeType,
      sizeBytes: payload.sizeBytes,
      maskedRef,
      badgeLabel: BADGE_LABELS[payload.kind],
      ocrSummary: payload.ocrSummary,
      receivedAt: new Date().toISOString(),
    };

    const existing = this.attachments.get(payload.leadId) ?? [];
    existing.push(attachment);
    this.attachments.set(payload.leadId, existing);

    if (io) {
      io.emit('feed:inbound', {
        type: 'MEDIA_ATTACHMENT',
        leadId: payload.leadId,
        senderMasked: payload.senderMasked,
        badge: attachment.badgeLabel,
        maskedRef: attachment.maskedRef,
        receivedAt: attachment.receivedAt,
      });
    }

    return attachment;
  }

  public getLeadMedia(leadId: string): MaskedMediaAttachment[] {
    return this.attachments.get(leadId) ?? [];
  }
}

export const waMediaHandlerService = new WaMediaHandlerService();
