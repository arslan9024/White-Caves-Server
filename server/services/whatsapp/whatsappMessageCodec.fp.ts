/**
 * whatsappMessageCodec.fp.ts — Pure FP module (AEG-046)
 * Normalizes whatsapp-web.js JIDs, ack statuses, quoted replies, and media metadata.
 */

export type WhatsAppAckStatus = 0 | 1 | 2 | 3 | 4;

export interface NormalizedMediaMeta {
  hasMedia: boolean;
  type: string;
  mimetype: string | null;
  filename: string | null;
  filesize: number | null;
  duration: number | null;
}

export interface NormalizedQuotedMsg {
  id: string;
  body: string;
  author: string | null;
  fromMe: boolean;
}

export interface NormalizedWhatsAppMessage {
  id: string;
  chatId: string;
  from: string;
  to: string;
  author: string | null;
  fromMe: boolean;
  body: string;
  timestamp: number;
  ack: WhatsAppAckStatus;
  ackLabel: 'pending' | 'sent' | 'delivered' | 'read' | 'played';
  hasQuotedMsg: boolean;
  quotedMsg: NormalizedQuotedMsg | null;
  media: NormalizedMediaMeta;
}

export interface NormalizedWhatsAppChat {
  id: string;
  name: string;
  phone: string | null;
  isGroup: boolean;
  unreadCount: number;
  timestamp: number;
  pinned: boolean;
  archived: boolean;
  lastMessagePreview: string;
  lastMessageFromMe: boolean;
  lastMessageAck: WhatsAppAckStatus;
}

const SENSITIVE_PROPERTY_FIELDS = [
  'doorNumber',
  'plotNumber',
  'sdNumber',
  'municipalityNo',
  'dewaPremiseNo',
] as const;

export function normalizeJid(rawJid: string): string {
  const trimmed = rawJid.trim();
  if (trimmed.endsWith('@c.us') || trimmed.endsWith('@g.us') || trimmed.endsWith('@lid')) {
    return trimmed;
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.startsWith('05') && digits.length === 10) {
    return `971${digits.slice(1)}@c.us`;
  }
  if (digits.startsWith('971')) {
    return `${digits}@c.us`;
  }
  return `${digits || trimmed}@c.us`;
}

export function extractPhoneFromJid(jid: string): string | null {
  if (jid.endsWith('@g.us')) return null;
  const digits = jid.replace(/@(c\.us|lid)$/, '').replace(/\D/g, '');
  return digits ? `+${digits}` : null;
}

export function mapAckToLabel(ack: number): NormalizedWhatsAppMessage['ackLabel'] {
  switch (ack) {
    case 1:
      return 'sent';
    case 2:
      return 'delivered';
    case 3:
      return 'read';
    case 4:
      return 'played';
    default:
      return 'pending';
  }
}

export function normalizeAck(ack: number | undefined): WhatsAppAckStatus {
  if (ack === 1 || ack === 2 || ack === 3 || ack === 4) return ack;
  return 0;
}

export function maskOutboundPrivacyFields(body: string): string {
  let masked = body;
  for (const field of SENSITIVE_PROPERTY_FIELDS) {
    const regex = new RegExp(`(${field}\\s*[:=]\\s*)([^\\s,;]+)`, 'gi');
    masked = masked.replace(regex, '$1[REDACTED]');
  }
  return masked;
}

export function normalizeRawMessage(
  raw: Record<string, unknown>,
  quoted?: Record<string, unknown> | null,
): NormalizedWhatsAppMessage {
  const idObj = raw.id as { _serialized?: string } | string | undefined;
  const id = typeof idObj === 'string' ? idObj : idObj?._serialized ?? String(Date.now());
  const from = String(raw.from ?? '');
  const to = String(raw.to ?? '');
  const fromMe = Boolean(raw.fromMe);
  const chatId = fromMe ? to : from;
  const ack = normalizeAck(typeof raw.ack === 'number' ? raw.ack : 0);
  const data = (raw._data as Record<string, unknown> | undefined) ?? {};

  return {
    id,
    chatId,
    from,
    to,
    author: raw.author ? String(raw.author) : null,
    fromMe,
    body: String(raw.body ?? ''),
    timestamp: typeof raw.timestamp === 'number' ? raw.timestamp : Math.floor(Date.now() / 1000),
    ack,
    ackLabel: mapAckToLabel(ack),
    hasQuotedMsg: Boolean(raw.hasQuotedMsg && quoted),
    quotedMsg: quoted
      ? {
          id:
            typeof quoted.id === 'string'
              ? quoted.id
              : (quoted.id as { _serialized?: string })?._serialized ?? '',
          body: String(quoted.body ?? ''),
          author: quoted.author ? String(quoted.author) : null,
          fromMe: Boolean(quoted.fromMe),
        }
      : null,
    media: {
      hasMedia: Boolean(raw.hasMedia),
      type: String(raw.type ?? 'chat'),
      mimetype: data.mimetype ? String(data.mimetype) : null,
      filename: data.filename ? String(data.filename) : null,
      filesize: typeof data.size === 'number' ? data.size : null,
      duration: typeof raw.duration === 'number' ? raw.duration : null,
    },
  };
}

export function normalizeRawChat(raw: Record<string, unknown>): NormalizedWhatsAppChat {
  const idObj = raw.id as { _serialized?: string } | string | undefined;
  const id = typeof idObj === 'string' ? idObj : idObj?._serialized ?? '';
  const lastMsg = raw.lastMessage as Record<string, unknown> | undefined;
  return {
    id,
    name: String(raw.name ?? extractPhoneFromJid(id) ?? id),
    phone: extractPhoneFromJid(id),
    isGroup: Boolean(raw.isGroup || id.endsWith('@g.us')),
    unreadCount: typeof raw.unreadCount === 'number' ? raw.unreadCount : 0,
    timestamp: typeof raw.timestamp === 'number' ? raw.timestamp : 0,
    pinned: Boolean(raw.pinned),
    archived: Boolean(raw.archived),
    lastMessagePreview: lastMsg ? String(lastMsg.body ?? (lastMsg.hasMedia ? '[Media]' : '')) : '',
    lastMessageFromMe: Boolean(lastMsg?.fromMe),
    lastMessageAck: normalizeAck(typeof lastMsg?.ack === 'number' ? lastMsg.ack : 0),
  };
}
