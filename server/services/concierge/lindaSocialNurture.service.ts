import {
  buildQualificationReply,
  type QualificationStage,
  type SocialLeadContext,
} from './socialLeadQualifier.fp';

export interface NurtureSession {
  readonly sessionId: string;
  readonly prospectPhone: string;
  readonly prospectName: string;
  readonly userId: string;
  readonly propertyId: string;
  readonly agentId?: string;
  readonly stage: QualificationStage;
  readonly context: SocialLeadContext;
  readonly lastOutboundMessage: string;
  readonly qualificationScore: number;
  readonly viewingId?: string;
  readonly updatedAt: string;
}

export interface ServiceResult<T> {
  readonly ok: boolean;
  readonly status: string;
  readonly data?: T;
  readonly error?: string;
}

export interface NurturePrismaPort {
  viewing: {
    create: (args: {
      data: {
        scheduledAt: Date;
        userId: string;
        propertyId: string;
        agentId?: string;
        location?: string;
        notes?: string;
        status: string;
        type: string;
      };
    }) => Promise<{ id: string }>;
  };
  socialPost: {
    findUnique: (args: {
      where: { utmCampaign: string };
      include?: { metrics: boolean };
    }) => Promise<{
      id: string;
      metrics?: Array<{ id: string }>;
    } | null>;
  };
  socialCampaignMetric: {
    update: (args: {
      where: { id: string };
      data: { viewingsBooked: { increment: number } };
    }) => Promise<{ id: string; viewingsBooked: number }>;
    create: (args: {
      data: { socialPostId: string; viewingsBooked: number };
    }) => Promise<{ id: string; viewingsBooked: number }>;
  };
}

/**
 * 1.1 OOP Service: Linda Social Nurture State Machine (AEG-046)
 */
export class LindaSocialNurtureService {
  private readonly sessions = new Map<string, NurtureSession>();

  constructor(private readonly prisma: NurturePrismaPort) {}

  /**
   * 1.2 Start or advance a 3-step WhatsApp qualification session.
   */
  public advanceSession(input: {
    sessionId: string;
    prospectPhone: string;
    prospectName: string;
    userId: string;
    propertyId: string;
    agentId?: string;
    context: SocialLeadContext;
  }): ServiceResult<NurtureSession> {
    const existing = this.sessions.get(input.sessionId);
    const currentStage: QualificationStage =
      existing?.stage ?? 'STAGE_1_CLUSTER_PREFERENCE';

    const reply = buildQualificationReply(currentStage, input.context);
    const updated: NurtureSession = {
      sessionId: input.sessionId,
      prospectPhone: input.prospectPhone,
      prospectName: input.prospectName,
      userId: input.userId,
      propertyId: input.propertyId,
      agentId: input.agentId ?? existing?.agentId,
      stage: reply.nextStage,
      context: input.context,
      lastOutboundMessage: reply.message,
      qualificationScore: reply.qualificationScore,
      viewingId: existing?.viewingId,
      updatedAt: new Date().toISOString(),
    };

    this.sessions.set(input.sessionId, updated);
    return { ok: true, status: 'ADVANCED', data: updated };
  }

  /**
   * 1.3 Confirm a DAMAC Hills 2 viewing slot, create Viewing record,
   * and increment SocialCampaignMetric.viewingsBooked on the linked SocialPost.
   */
  public async confirmViewingSlot(input: {
    sessionId: string;
    scheduledAt: Date;
    selectedSlotLabel: string;
  }): Promise<ServiceResult<NurtureSession>> {
    const session = this.sessions.get(input.sessionId);
    if (!session) {
      return { ok: false, status: 'NOT_FOUND', error: 'Nurture session not found' };
    }

    const viewing = await this.prisma.viewing.create({
      data: {
        scheduledAt: input.scheduledAt,
        userId: session.userId,
        propertyId: session.propertyId,
        agentId: session.agentId,
        location: `${session.context.clusterName}, DAMAC Hills 2`,
        notes: `WhatsApp Linda social nurture (${session.context.utmCampaign})`,
        status: 'confirmed',
        type: 'in_person',
      },
    });

    const post = await this.prisma.socialPost.findUnique({
      where: { utmCampaign: session.context.utmCampaign },
      include: { metrics: true },
    });

    if (post) {
      const latestMetric = post.metrics?.[0];
      if (latestMetric) {
        await this.prisma.socialCampaignMetric.update({
          where: { id: latestMetric.id },
          data: { viewingsBooked: { increment: 1 } },
        });
      } else {
        await this.prisma.socialCampaignMetric.create({
          data: { socialPostId: post.id, viewingsBooked: 1 },
        });
      }
    }

    const reply = buildQualificationReply('CONFIRMED', {
      ...session.context,
      selectedSlot: input.selectedSlotLabel,
    });

    const confirmed: NurtureSession = {
      ...session,
      stage: 'CONFIRMED',
      viewingId: viewing.id,
      lastOutboundMessage: reply.message,
      updatedAt: new Date().toISOString(),
    };
    this.sessions.set(input.sessionId, confirmed);

    return { ok: true, status: 'VIEWING_CONFIRMED', data: confirmed };
  }

  /**
   * 1.4 1-click agent handoff from Floor 01 Concierge panel.
   */
  public handoffToAgent(
    sessionId: string,
    agentId: string,
  ): ServiceResult<NurtureSession> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return { ok: false, status: 'NOT_FOUND', error: 'Nurture session not found' };
    }
    const handedOff: NurtureSession = {
      ...session,
      agentId,
      stage: 'HANDED_OFF',
      updatedAt: new Date().toISOString(),
    };
    this.sessions.set(sessionId, handedOff);
    return { ok: true, status: 'HANDED_OFF', data: handedOff };
  }

  public listActiveSessions(): ServiceResult<readonly NurtureSession[]> {
    return {
      ok: true,
      status: 'OK',
      data: Array.from(this.sessions.values()),
    };
  }
}
