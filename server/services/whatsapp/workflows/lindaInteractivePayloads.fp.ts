/**
 * lindaInteractivePayloads.fp.ts — Pure FP Interactive Payload Builder for Linda (AEG-042 / AEG-043-P / AEG-046)
 * Constructs and privacy-sanitizes native whatsapp-web.js Poll, Location, and MessageMedia payloads.
 */

export interface LindaQualificationPollInput {
  readonly question: string;
  readonly options: readonly string[];
  readonly allowMultipleAnswers?: boolean;
}

export interface LindaPollPayload {
  readonly kind: 'Poll';
  readonly pollName: string;
  readonly pollOptions: readonly string[];
  readonly options: { readonly allowMultipleAnswers: boolean };
}

export interface LindaViewingPinInput {
  readonly latitude: number;
  readonly longitude: number;
  readonly communityLabel: string;
  readonly meetingPointAddress?: string;
}

export interface LindaLocationPayload {
  readonly kind: 'Location';
  readonly latitude: number;
  readonly longitude: number;
  readonly description: string;
}

export interface LindaBrochureMediaInput {
  readonly mimeType: string;
  readonly base64Data: string;
  readonly filename?: string;
  readonly caption?: string;
}

export interface LindaMessageMediaPayload {
  readonly kind: 'MessageMedia';
  readonly mimetype: string;
  readonly data: string;
  readonly filename?: string;
  readonly caption: string;
}

const ALLOWED_MEDIA_MIME_PREFIXES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;

const AEG043P_SENSITIVE_PATTERNS: readonly RegExp[] = [
  /\b(?:door\s*(?:no|number|#)?|unit\s*(?:no|number|#)?)\s*[:=\-#]?\s*[A-Z0-9-]+/gi,
  /\b(?:plot\s*(?:no|number|#)?)\s*[:=\-#]?\s*[A-Z0-9-]+/gi,
  /\b(?:sd\s*(?:no|number|#)?)\s*[:=\-#]?\s*[A-Z0-9-]+/gi,
  /\b(?:municipality\s*(?:no|number|#)?)\s*[:=\-#]?\s*[A-Z0-9-]+/gi,
  /\b(?:dewa\s*(?:premise\s*)?(?:no|number|#)?)\s*[:=\-#]?\s*[A-Z0-9-]+/gi,
  /\b(?:landlord\s*(?:name|phone|mobile|email|contact)?)\s*[:=\-]?\s*[^\n,;]+/gi,
  /(?:\+?\d[\d\s-]{7,}\d)/g,
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
];

export function sanitizeAeg043pText(raw: string): string {
  let sanitized = String(raw || '').trim();
  for (const pattern of AEG043P_SENSITIVE_PATTERNS) {
    sanitized = sanitized.replace(pattern, '[REDACTED]');
  }
  return sanitized.replace(/\s{2,}/g, ' ').trim();
}

export function buildLindaQualificationPoll(input: LindaQualificationPollInput): LindaPollPayload {
  const pollName = sanitizeAeg043pText(input.question);
  if (!pollName) {
    throw new Error('Poll question is required.');
  }

  const pollOptions = input.options
    .map((opt) => sanitizeAeg043pText(opt))
    .filter((opt) => opt.length > 0);

  if (pollOptions.length < 2 || pollOptions.length > 12) {
    throw new Error('Poll must contain between 2 and 12 non-empty options.');
  }

  return {
    kind: 'Poll',
    pollName,
    pollOptions,
    options: {
      allowMultipleAnswers: Boolean(input.allowMultipleAnswers),
    },
  };
}

export function buildLindaViewingPin(input: LindaViewingPinInput): LindaLocationPayload {
  if (!Number.isFinite(input.latitude) || input.latitude < -90 || input.latitude > 90) {
    throw new Error('Invalid latitude for viewing pin.');
  }
  if (!Number.isFinite(input.longitude) || input.longitude < -180 || input.longitude > 180) {
    throw new Error('Invalid longitude for viewing pin.');
  }

  const community = sanitizeAeg043pText(input.communityLabel);
  const meetingPoint = input.meetingPointAddress ? sanitizeAeg043pText(input.meetingPointAddress) : '';
  const description = meetingPoint ? `${community} — ${meetingPoint}` : community;

  if (!description) {
    throw new Error('Public community label is required for viewing pin.');
  }

  return {
    kind: 'Location',
    latitude: input.latitude,
    longitude: input.longitude,
    description,
  };
}

export function buildLindaBrochureMedia(input: LindaBrochureMediaInput): LindaMessageMediaPayload {
  const mimeType = String(input.mimeType || '').trim().toLowerCase();
  const isAllowedMime = ALLOWED_MEDIA_MIME_PREFIXES.some((allowed) => mimeType === allowed);
  if (!isAllowedMime) {
    throw new Error(`Unsupported brochure MIME type: ${mimeType || 'empty'}`);
  }

  const base64Data = String(input.base64Data || '').trim();
  if (!base64Data || !/^[A-Za-z0-9+/=]+$/.test(base64Data)) {
    throw new Error('Invalid base64 media payload.');
  }

  const caption = sanitizeAeg043pText(input.caption ?? '');
  const filename = input.filename ? sanitizeAeg043pText(input.filename) : undefined;

  return {
    kind: 'MessageMedia',
    mimetype: mimeType,
    data: base64Data,
    ...(filename ? { filename } : {}),
    caption,
  };
}
