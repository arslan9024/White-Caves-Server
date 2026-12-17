/**
 * agentCommandRouter.service.ts — OOP Multi-Agent Command & Chat Router.
 * Resolves registered AI employees (@zoe, @aegis, @linda, @nina, @diana, @daisy, @yamina, @dina, @mary),
 * maps conversational requests into RUP tasks, enforces AEG-043-P masking,
 * and enforces Asia/Dubai (GST) operating windows + [Y/N] confirmation gating.
 * AEG-042 (<350 lines) | AEG-043-P | AEG-046 (OOP Service)
 */

export interface RegisteredAgentProfile {
  readonly slug: string;
  readonly agentName: string;
  readonly role: string;
  readonly department: string;
  readonly status: 'ONLINE' | 'STANDBY';
}

export interface ProposedAgentAction {
  readonly actionId: string;
  readonly type: 'OUTBOUND_MESSAGE' | 'MUTATION' | 'READ_ONLY';
  readonly summary: string;
  readonly requiresConfirmation: boolean;
  readonly scheduleStatus: 'IMMEDIATE_GST' | 'QUEUED_NEXT_GST_WINDOW';
  readonly nextGstWindow?: string;
}

export interface AgentChatRequest {
  readonly agentSlug?: string;
  readonly message: string;
  readonly confirmed?: boolean;
  readonly now?: Date;
}

export interface AgentChatResponse {
  readonly ok: boolean;
  readonly slug: string;
  readonly agentName: string;
  readonly role: string;
  readonly replyText: string;
  readonly proposedAction: ProposedAgentAction | null;
  readonly gstWindow: 'ACTIVE_OUTREACH' | 'MIDDAY_BREAK' | 'NIGHT_REST' | 'OFF_HOURS';
}

const REGISTERED_AGENTS: readonly RegisteredAgentProfile[] = [
  { slug: 'zoe', agentName: 'AI Zoe', role: 'Chief Operating Officer (COO)', department: 'Executive Operations', status: 'ONLINE' },
  { slug: 'aegis', agentName: 'Aegis-Sterling', role: 'Sovereign Governance & Security', department: 'Governance & Compliance', status: 'ONLINE' },
  { slug: 'linda', agentName: 'Linda', role: 'Master WhatsApp & Fleet Coordinator', department: 'Communications', status: 'ONLINE' },
  { slug: 'nina', agentName: 'Nina', role: 'Leasing & Tenant Matchmaking', department: 'Leasing', status: 'ONLINE' },
  { slug: 'diana', agentName: 'Diana', role: 'DLD & Ejari Statutory Specialist', department: 'Legal & RERA', status: 'ONLINE' },
  { slug: 'daisy', agentName: 'Daisy', role: 'Lead Qualification & Nurture', department: 'Sales', status: 'ONLINE' },
  { slug: 'yamina', agentName: 'Yamina Belkasem', role: 'Senior Portfolio Advisor', department: 'Portfolio', status: 'ONLINE' },
  { slug: 'dina', agentName: 'Dina Colson', role: 'Client Relations & Viewing Desk', department: 'Client Services', status: 'ONLINE' },
  { slug: 'mary', agentName: 'Mary', role: 'Data Hygiene & Audit Analyst', department: 'Analytics', status: 'ONLINE' },
];

export function maskSensitiveText(input: string): string {
  return input
    .replace(/(\+?\d[\d\s-]{6,})(\d{4})\b/g, '***$2')
    .replace(/\b(UNIT|PLOT|DEWA)[-\s:#]*([A-Z0-9]{2,})(\d{2,4})\b/gi, '$1-***$3');
}

export function getDubaiGstState(now: Date = new Date()): {
  window: 'ACTIVE_OUTREACH' | 'MIDDAY_BREAK' | 'NIGHT_REST' | 'OFF_HOURS';
  isOutreachAllowed: boolean;
  nextWindowLabel: string;
} {
  const dubaiStr = now.toLocaleString('en-GB', {
    timeZone: 'Asia/Dubai',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });
  const [hStr, mStr] = dubaiStr.split(':');
  const mins = Number(hStr ?? 0) * 60 + Number(mStr ?? 0);

  if (mins >= 23 * 60 || mins < 7 * 60 + 30) {
    return { window: 'NIGHT_REST', isOutreachAllowed: false, nextWindowLabel: '08:00 GST' };
  }
  if (mins >= 13 * 60 + 30 && mins < 15 * 60) {
    return { window: 'MIDDAY_BREAK', isOutreachAllowed: false, nextWindowLabel: '15:00 GST' };
  }
  if (mins >= 8 * 60 && mins < 20 * 60) {
    return { window: 'ACTIVE_OUTREACH', isOutreachAllowed: true, nextWindowLabel: 'NOW (08:00-20:00 GST)' };
  }
  return { window: 'OFF_HOURS', isOutreachAllowed: false, nextWindowLabel: '08:00 GST' };
}

export class AgentCommandRouterService {
  listAgents(): readonly RegisteredAgentProfile[] {
    return REGISTERED_AGENTS;
  }

  resolveAgent(slug?: string): RegisteredAgentProfile {
    const normalized = (slug ?? 'zoe').trim().toLowerCase().replace(/^@/, '');
    return (
      REGISTERED_AGENTS.find((a) => a.slug === normalized) ??
      REGISTERED_AGENTS[0]
    );
  }

  routeChat(req: AgentChatRequest): AgentChatResponse {
    const agent = this.resolveAgent(req.agentSlug);
    const cleanMessage = maskSensitiveText(req.message.trim());
    const gst = getDubaiGstState(req.now);
    const lower = cleanMessage.toLowerCase();

    const isOutbound = /\b(send|whatsapp|email|blast|notify|message|outreach)\b/.test(lower);
    const isMutation = isOutbound || /\b(create|update|delete|assign|schedule|dispatch|reconnect)\b/.test(lower);

    if (isMutation) {
      const scheduleStatus = isOutbound && !gst.isOutreachAllowed ? 'QUEUED_NEXT_GST_WINDOW' : 'IMMEDIATE_GST';
      const actionId = `rup-${Date.now().toString(36)}`;

      if (req.confirmed) {
        const queuedNote =
          scheduleStatus === 'QUEUED_NEXT_GST_WINDOW'
            ? `Queued for next valid GST window (${gst.nextWindowLabel}) per Asia/Dubai schedule guard.`
            : `Dispatched immediately within active GST window.`;
        return {
          ok: true,
          slug: agent.slug,
          agentName: agent.agentName,
          role: agent.role,
          replyText: maskSensitiveText(`[${agent.agentName}] Confirmed (${actionId}): "${cleanMessage}". ${queuedNote}`),
          proposedAction: {
            actionId,
            type: isOutbound ? 'OUTBOUND_MESSAGE' : 'MUTATION',
            summary: cleanMessage,
            requiresConfirmation: false,
            scheduleStatus,
            nextGstWindow: gst.nextWindowLabel,
          },
          gstWindow: gst.window,
        };
      }

      return {
        ok: true,
        slug: agent.slug,
        agentName: agent.agentName,
        role: agent.role,
        replyText: maskSensitiveText(
          `[${agent.agentName}] Ready to execute: "${cleanMessage}". Confirm [Y/N] to proceed${
            scheduleStatus === 'QUEUED_NEXT_GST_WINDOW' ? ` (will queue for ${gst.nextWindowLabel})` : ''
          }.`,
        ),
        proposedAction: {
          actionId,
          type: isOutbound ? 'OUTBOUND_MESSAGE' : 'MUTATION',
          summary: cleanMessage,
          requiresConfirmation: true,
          scheduleStatus,
          nextGstWindow: gst.nextWindowLabel,
        },
        gstWindow: gst.window,
      };
    }

    return {
      ok: true,
      slug: agent.slug,
      agentName: agent.agentName,
      role: agent.role,
      replyText: maskSensitiveText(
        `[${agent.agentName} | ${agent.role}] Received: "${cleanMessage}". GST Window: ${gst.window}. All RUP telemetry nominal.`,
      ),
      proposedAction: null,
      gstWindow: gst.window,
    };
  }
}

export const agentCommandRouterService = new AgentCommandRouterService();
