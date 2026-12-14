export interface LeadMessageJidInput {
  from?: string | null;
  isStatus?: boolean;
  fromMe?: boolean;
}

const DIRECT_USER_JID_REGEX = /^\d+@(?:c\.us|s\.whatsapp\.net)$/;

/**
 * Pure functional guard that determines whether an inbound WhatsApp message
 * is a processable direct lead message.
 *
 * Silently rejects:
 * - Outbound/self messages (`fromMe === true`)
 * - WhatsApp Status updates (`isStatus === true` or `status@broadcast`)
 * - Broadcast lists (`@broadcast`), Channels (`@newsletter`), and Groups (`@g.us`)
 * - Empty, malformed, or non-numeric-prefix JIDs
 */
export function isProcessableLeadMessage(input: LeadMessageJidInput): boolean {
  if (input.fromMe === true || input.isStatus === true) {
    return false;
  }

  const from = typeof input.from === 'string' ? input.from.trim() : '';
  if (!from || from === 'status@broadcast') {
    return false;
  }

  if (
    from.endsWith('@broadcast') ||
    from.endsWith('@newsletter') ||
    from.endsWith('@g.us')
  ) {
    return false;
  }

  return DIRECT_USER_JID_REGEX.test(from);
}
