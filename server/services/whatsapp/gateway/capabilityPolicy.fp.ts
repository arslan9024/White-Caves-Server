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
  | 'unthrottledGroupCreate'
  | 'setProfilePicture'
  | 'setDisplayName';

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
  setProfilePicture: 'Aggressive setProfilePicture() mutations are blocked for 24/7 account safety.',
  setDisplayName: 'Aggressive setDisplayName() mutations are blocked for 24/7 account safety.',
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

export interface SafeCapabilityEntry {
  readonly index: number;
  readonly name: string;
  readonly category: 'auth-health' | 'lead-property' | 'inbox-telemetry' | 'crm-organization';
}

export const SAFE_WHATSAPP_CAPABILITIES: readonly SafeCapabilityEntry[] = [
  // Auth & Health (1-15)
  { index: 1, name: 'LocalAuth', category: 'auth-health' },
  { index: 2, name: 'requestPairingCode', category: 'auth-health' },
  { index: 3, name: 'getState', category: 'auth-health' },
  { index: 4, name: 'getWWebVersion', category: 'auth-health' },
  { index: 5, name: 'destroy', category: 'auth-health' },
  { index: 6, name: 'initialize', category: 'auth-health' },
  { index: 7, name: 'qr', category: 'auth-health' },
  { index: 8, name: 'code', category: 'auth-health' },
  { index: 9, name: 'authenticated', category: 'auth-health' },
  { index: 10, name: 'auth_failure', category: 'auth-health' },
  { index: 11, name: 'ready', category: 'auth-health' },
  { index: 12, name: 'disconnected', category: 'auth-health' },
  { index: 13, name: 'change_state', category: 'auth-health' },
  { index: 14, name: 'sendPresenceAvailable', category: 'auth-health' },
  { index: 15, name: 'sendPresenceUnavailable', category: 'auth-health' },

  // Lead & Property Workflows (16-42)
  { index: 16, name: 'isRegisteredUser', category: 'lead-property' },
  { index: 17, name: 'getNumberId', category: 'lead-property' },
  { index: 18, name: 'sendMessage', category: 'lead-property' },
  { index: 19, name: 'reply', category: 'lead-property' },
  { index: 20, name: 'MessageMedia', category: 'lead-property' },
  { index: 21, name: 'MessageMedia.fromFilePath', category: 'lead-property' },
  { index: 22, name: 'MessageMedia.fromUrl', category: 'lead-property' },
  { index: 23, name: 'Location', category: 'lead-property' },
  { index: 24, name: 'Poll', category: 'lead-property' },
  { index: 25, name: 'downloadMedia', category: 'lead-property' },
  { index: 26, name: 'hasMedia', category: 'lead-property' },
  { index: 27, name: 'getContactById', category: 'lead-property' },
  { index: 28, name: 'getChatById', category: 'lead-property' },
  { index: 29, name: 'getFormattedNumber', category: 'lead-property' },
  { index: 30, name: 'getCountryCode', category: 'lead-property' },
  { index: 31, name: 'getProfilePicUrl', category: 'lead-property' },
  { index: 32, name: 'getAbout', category: 'lead-property' },
  { index: 33, name: 'getCommonGroups', category: 'lead-property' },
  { index: 34, name: 'forward', category: 'lead-property' },
  { index: 35, name: 'getQuotedMessage', category: 'lead-property' },
  { index: 36, name: 'hasQuotedMsg', category: 'lead-property' },
  { index: 37, name: 'getMentions', category: 'lead-property' },
  { index: 38, name: 'getGroupMentions', category: 'lead-property' },
  { index: 39, name: 'star', category: 'lead-property' },
  { index: 40, name: 'unstar', category: 'lead-property' },
  { index: 41, name: 'pin', category: 'lead-property' },
  { index: 42, name: 'unpin', category: 'lead-property' },

  // Inbox & Telemetry (43-66)
  { index: 43, name: 'fetchMessages', category: 'inbox-telemetry' },
  { index: 44, name: 'syncHistory', category: 'inbox-telemetry' },
  { index: 45, name: 'message', category: 'inbox-telemetry' },
  { index: 46, name: 'message_create', category: 'inbox-telemetry' },
  { index: 47, name: 'message_ack', category: 'inbox-telemetry' },
  { index: 48, name: 'message_edit', category: 'inbox-telemetry' },
  { index: 49, name: 'message_revoke_everyone', category: 'inbox-telemetry' },
  { index: 50, name: 'message_revoke_me', category: 'inbox-telemetry' },
  { index: 51, name: 'message_reaction', category: 'inbox-telemetry' },
  { index: 52, name: 'sendSeen', category: 'inbox-telemetry' },
  { index: 53, name: 'sendStateTyping', category: 'inbox-telemetry' },
  { index: 54, name: 'sendStateRecording', category: 'inbox-telemetry' },
  { index: 55, name: 'clearState', category: 'inbox-telemetry' },
  { index: 56, name: 'markUnread', category: 'inbox-telemetry' },
  { index: 57, name: 'react', category: 'inbox-telemetry' },
  { index: 58, name: 'getReactions', category: 'inbox-telemetry' },
  { index: 59, name: 'getInfo', category: 'inbox-telemetry' },
  { index: 60, name: 'delete', category: 'inbox-telemetry' },
  { index: 61, name: 'edit', category: 'inbox-telemetry' },
  { index: 62, name: 'getChats', category: 'inbox-telemetry' },
  { index: 63, name: 'getContacts', category: 'inbox-telemetry' },
  { index: 64, name: 'searchMessages', category: 'inbox-telemetry' },
  { index: 65, name: 'getBlockedContacts', category: 'inbox-telemetry' },
  { index: 66, name: 'getBatteryStatus', category: 'inbox-telemetry' },

  // CRM Organization (67-85)
  { index: 67, name: 'getLabels', category: 'crm-organization' },
  { index: 68, name: 'getLabelById', category: 'crm-organization' },
  { index: 69, name: 'getChatsByLabelId', category: 'crm-organization' },
  { index: 70, name: 'getChatLabels', category: 'crm-organization' },
  { index: 71, name: 'changeLabels', category: 'crm-organization' },
  { index: 72, name: 'archive', category: 'crm-organization' },
  { index: 73, name: 'unarchive', category: 'crm-organization' },
  { index: 74, name: 'mute', category: 'crm-organization' },
  { index: 75, name: 'unmute', category: 'crm-organization' },
  { index: 76, name: 'getInviteCode', category: 'crm-organization' },
  { index: 77, name: 'getInviteInfo', category: 'crm-organization' },
  { index: 78, name: 'setSubject', category: 'crm-organization' },
  { index: 79, name: 'setDescription', category: 'crm-organization' },
  { index: 80, name: 'setMessagesAdminsOnly', category: 'crm-organization' },
  { index: 81, name: 'setInfoAdminsOnly', category: 'crm-organization' },
  { index: 82, name: 'getPinnedMessages', category: 'crm-organization' },
  { index: 83, name: 'vote_update', category: 'crm-organization' },
  { index: 84, name: 'chat_archived', category: 'crm-organization' },
  { index: 85, name: 'group_join', category: 'crm-organization' },
] as const;

export interface CapabilityLedgerSummary {
  readonly allowedCount: number;
  readonly blockedCount: number;
  readonly allowedCapabilities: readonly string[];
  readonly blockedCapabilities: readonly BlockedCapability[];
  readonly byCategory: Record<SafeCapabilityEntry['category'], number>;
}

export function getCapabilityLedgerSummary(): CapabilityLedgerSummary {
  const byCategory: Record<SafeCapabilityEntry['category'], number> = {
    'auth-health': 0,
    'lead-property': 0,
    'inbox-telemetry': 0,
    'crm-organization': 0,
  };

  for (const entry of SAFE_WHATSAPP_CAPABILITIES) {
    byCategory[entry.category] += 1;
  }

  const blockedCapabilities = Object.keys(BLOCKED_CAPABILITY_REASONS) as BlockedCapability[];

  return {
    allowedCount: SAFE_WHATSAPP_CAPABILITIES.length,
    blockedCount: blockedCapabilities.length,
    allowedCapabilities: SAFE_WHATSAPP_CAPABILITIES.map((entry) => entry.name),
    blockedCapabilities,
    byCategory,
  };
}
