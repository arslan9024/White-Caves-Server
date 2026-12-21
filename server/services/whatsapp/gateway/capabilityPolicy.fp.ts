/**
 * capabilityPolicy.fp.ts — Pure FP WhatsApp-Web.js Capability Policy (AEG-042 / AEG-043-P / AEG-046)
 * Blocks deprecated/ban-risk methods (Buttons, List, automated logout, cold bulk addParticipants)
 * and enforces E.164 privacy masking (***XXXX).
 */

export type BlockedCapability =
  | 'Buttons'
  | 'List'
  | 'logout'
  | 'bulkAddParticipants'
  | 'unthrottledGroupCreate';

export type AllowedCapability =
  | 'LocalAuth'
  | 'requestPairingCode'
  | 'getState'
  | 'getWWebVersion'
  | 'destroy'
  | 'sendPresenceAvailable'
  | 'sendPresenceUnavailable'
  | 'isRegisteredUser'
  | 'getNumberId'
  | 'sendMessage'
  | 'reply'
  | 'sendStateTyping'
  | 'MessageMedia'
  | 'downloadMedia'
  | 'Location'
  | 'Poll'
  | 'message_ack'
  | 'message_create'
  | 'message_edit'
  | 'message_revoke_everyone'
  | 'react'
  | 'fetchMessages'
  | 'syncHistory'
  | 'sendSeen'
  | 'archive'
  | 'unarchive'
  | 'pin'
  | 'unpin'
  | 'markUnread'
  | 'getLabels'
  | 'changeLabels'
  | 'getAbout'
  | 'getProfilePicUrl'
  | 'getFormattedNumber'
  | 'getCommonGroups'
  | 'call'
  | 'getInviteCode'
  | 'setSubject'
  | 'setDescription';

export class WhatsAppCapabilityPolicyError extends Error {
  public readonly code = 'ERR_WHATSAPP_CAPABILITY_BLOCKED';
  public readonly capability: string;

  constructor(capability: string, reason: string) {
    super(`[WhatsAppSafeGateway] Blocked capability "${capability}": ${reason}`);
    this.name = 'WhatsAppCapabilityPolicyError';
    this.capability = capability;
  }
}

const BLOCKED_CAPABILITY_REASONS: Record<BlockedCapability, string> = {
  Buttons: 'Deprecated by WhatsApp; use native Poll or numbered text prompts.',
  List: 'Deprecated by WhatsApp; use native Poll or numbered text prompts.',
  logout: 'Automated client.logout() is banned; use client.destroy() to preserve .wwebjs_auth.',
  bulkAddParticipants: 'Cold bulk addParticipants() triggers anti-ban; restrict to internal scout groups.',
  unthrottledGroupCreate: 'Unthrottled group creation is blocked.',
};

export function assertCapabilityAllowed(capability: string): AllowedCapability {
  if (capability in BLOCKED_CAPABILITY_REASONS) {
    throw new WhatsAppCapabilityPolicyError(
      capability,
      BLOCKED_CAPABILITY_REASONS[capability as BlockedCapability],
    );
  }
  return capability as AllowedCapability;
}

export function maskPhoneAeg043p(rawPhone: string): string {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.length < 4) return '***';
  return `***${digits.slice(-4)}`;
}

export function isDutyHoursGst(hourGst: number): boolean {
  return hourGst >= 8 && hourGst < 20;
}
