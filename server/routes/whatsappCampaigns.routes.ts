// server/routes/whatsappCampaigns.routes.ts (< 120 lines | AEG-042)
import type {
  Dh2CampaignDispatcherService,
  Dh2LeadItem,
  Dh2SimSlot,
} from '../services/whatsapp/dh2CampaignDispatcher.service';
import type { InboundReplyRouterService } from '../services/whatsapp/inboundReplyRouter.service';

export async function handleDispatchBatch(
  dispatcher: Dh2CampaignDispatcherService,
  leads: readonly Dh2LeadItem[],
  sims: readonly Dh2SimSlot[],
  body: { dryRun?: boolean; batchSize?: number },
  sendFn: (phoneDigits: string, phone: string, text: string) => Promise<{ ack: number }>
) {
  const result = await dispatcher.dispatchBatch(
    leads,
    sims,
    { dryRun: Boolean(body.dryRun), batchSize: body.batchSize ?? 5 },
    sendFn
  );
  return {
    status: result.blockedByQuietHours ? 409 : 200,
    body: result,
  };
}

export function handleToggleInbox3Mute(
  router: InboundReplyRouterService,
  threadId: string,
  enabled: boolean
) {
  const muteUntilIso = router.setManualMute(threadId, enabled);
  return {
    status: 200,
    body: {
      ok: true,
      threadId,
      muted: muteUntilIso !== null,
      muteUntilIso,
    },
  };
}
