import type { WhatsAppBroadcastResult } from './whatsAppEngineTypes.js';
import { maskSessionIdForLog, normalizePhoneDigits } from '../sessionIdCodec.fp.js';
import { formatChatId } from './whatsAppMessageHelpers.js';
import { isIsolatedWorkerMode, callWorkerRpc } from '../worker/lindaWorkerBridge.js';
import { validateWhatsAppRecipient } from './recipientValidator.fp.js';
import { checkDubaiQuietHours } from '../dubaiQuietHours.fp.js';
import { checkHumanTakeoverMute } from '../humanTakeoverMute.fp.js';
import { getLastHumanReplyAtMs } from './whatsAppIncomingHandler.js';
import { fleetRolePolicyService } from '../fleet/fleetRolePolicy.service.js';
import type { NinaCampaignFeature } from '../fleet/fleetRoles.types.js';
import { FLEET_MASTER_PHONE_DIGITS } from '../fleet.constants.js';

export async function sendMessageCore(
  engine: any,
  phoneNumber: string,
  message: string,
  options?: {
    isColdOutreach?: boolean;
    isAutoReply?: boolean;
    ninaFeature?: NinaCampaignFeature;
    enforceFleetPolicy?: boolean;
  }
): Promise<string> {
  const rawClientId = String(engine?.config?.clientId ?? '');
  const phoneDigits = normalizePhoneDigits(rawClientId) ?? rawClientId;
  if (options?.ninaFeature || options?.enforceFleetPolicy) {
    await fleetRolePolicyService.assertCanDispatch(
      phoneDigits,
      options.ninaFeature ?? 'COLD_LEAD_OUTREACH'
    );
  } else {
    const feature: NinaCampaignFeature = options?.isColdOutreach
      ? 'COLD_LEAD_OUTREACH'
      : 'WARM_NURTURE_FOLLOWUP';
    const registered = await fleetRolePolicyService.getPolicyBySim(phoneDigits);
    if (registered || options?.isColdOutreach || options?.isAutoReply) {
      const gate = fleetRolePolicyService.evaluateCampaignDispatchGateSync(phoneDigits, feature);
      if (!gate.allowed) {
        throw new Error(`POLICY_BLOCKED:${gate.reason}`);
      }
    }
  }
  if (options?.isColdOutreach) {
    const qh = checkDubaiQuietHours();
    if (qh.blocked) {
      throw new Error(`QUIET_HOURS_HOLD: ${qh.reason} (Dubai ${qh.dubaiHour}:${String(qh.dubaiMinute).padStart(2, '0')})`);
    }
  }
  if (options?.isAutoReply || options?.isColdOutreach) {
    const mute = checkHumanTakeoverMute(getLastHumanReplyAtMs(phoneNumber));
    if (mute.muted) {
      throw new Error(`HUMAN_TAKEOVER_MUTE: ${Math.ceil(mute.remainingMs / 60000)}m remaining`);
    }
  }
  const clientDigits = String(engine?.config?.clientId ?? '').replace(/\D/g, '');
  if (options?.isColdOutreach && (clientDigits === FLEET_MASTER_PHONE_DIGITS || clientDigits.endsWith('505760056'))) {
    throw new Error('PRIMARY_MASTER_COLD_OUTREACH_BLOCKED: +971505760056 cannot be used for cold outreach');
  }
  if (isIsolatedWorkerMode()) {
    if (!engine.sessionActive) {
      throw new Error(`WhatsAppEngine(${engine.config.clientId}) session not active — call initialize() first`);
    }
    const messageId = await callWorkerRpc<string>(
      'sendMessage',
      engine.config.clientId,
      { phoneNumber, message },
      30_000
    );
    engine.messagesSent += 1;
    engine.emit('message_sent', { to: phoneNumber, message, messageId, timestamp: new Date() });
    return messageId;
  }
  if (!engine.sessionActive || !engine.client) {
    throw new Error(`WhatsAppEngine(${engine.config.clientId}) session not active — call initialize() first`);
  }
  let chatId = formatChatId(phoneNumber);
  if (options?.isColdOutreach) {
    const check = await validateWhatsAppRecipient(engine.client, phoneNumber);
    if (!check.valid) {
      throw new Error(`RECIPIENT_INVALID: ${check.reason ?? 'NOT_REGISTERED_ON_WHATSAPP'}`);
    }
    if (check.serializedId) chatId = check.serializedId;
  }
  try {
    const sent = await engine.client.sendMessage(chatId, message);
    const messageId: string = sent?.id?.id ?? `msg_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    engine.messagesSent += 1;
    engine.emit('message_sent', { to: phoneNumber, message, messageId, timestamp: new Date() });
    console.log(`[WhatsAppEngine:${maskSessionIdForLog(engine.config.clientId)}] → to ${maskSessionIdForLog(phoneNumber)}: ${message.substring(0, 60)}`);
    return messageId;
  } catch (err: unknown) {
    engine.emit('message_error', err);
    throw err;
  }
}

export async function broadcastMessageCore(
  engine: any,
  phoneNumbers: string[],
  message: string
): Promise<WhatsAppBroadcastResult[]> {
  const results: WhatsAppBroadcastResult[] = [];
  for (const phone of phoneNumbers) {
    try {
      const id = await engine.sendMessage(phone, message);
      results.push({ phone, messageId: id });
      const delay = 2000 + Math.floor(Math.random() * 6000);
      await new Promise((r: any) => setTimeout(r, delay));
    } catch (err: any) {
      results.push({ phone, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return results;
}
