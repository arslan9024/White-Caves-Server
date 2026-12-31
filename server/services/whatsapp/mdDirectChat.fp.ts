/**
 * MD Direct WhatsApp Chat Router (AEG-042 Pure FP)
 * 1.1 Recognizes Master MD numbers (0505760056, 0563616136, 0589969886)
 * 1.2 Routes @Mary / @Nina / @Zoe / @Linda mentions to the right AI persona
 */
export const MASTER_DIRECT_CHAT_SUFFIXES = ['505760056', '563616136', '589969886'] as const;

export type AiPersonaTarget = 'LINDA' | 'NINA' | 'MARY' | 'ZOE';

export interface MdDirectChatRoute {
  readonly isMaster: boolean;
  readonly persona: AiPersonaTarget;
  readonly replyText: string;
}

export function isMasterDirectChatPhone(phoneOrJid: string): boolean {
  const digits = String(phoneOrJid || '').replace(/\D/g, '');
  return MASTER_DIRECT_CHAT_SUFFIXES.some((suffix) => digits.endsWith(suffix));
}

export function resolveMdDirectChatRoute(
  phoneOrJid: string,
  body: string,
  accountDisplayName: string
): MdDirectChatRoute {
  const isMaster = isMasterDirectChatPhone(phoneOrJid);
  const lower = String(body || '').toLowerCase();
  let persona: AiPersonaTarget = 'LINDA';
  if (lower.includes('@mary') || lower.includes('mary')) persona = 'MARY';
  else if (lower.includes('@nina') || lower.includes('nina')) persona = 'NINA';
  else if (lower.includes('@zoe') || lower.includes('zoe')) persona = 'ZOE';

  const trimmed = String(body || '').trim().slice(0, 140);
  const replyText = `[${persona} · ${accountDisplayName}] Hi Arslan, received: "${trimmed}"`;
  return { isMaster, persona, replyText };
}
