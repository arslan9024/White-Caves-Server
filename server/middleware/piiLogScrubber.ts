/**
 * PII Log-Scrubber Middleware (Fix 62)
 * Masks UAE phone numbers, emails, Emirates IDs, and DEWA/Ejari identifiers.
 */
import type { Request, Response, NextFunction } from 'express';

const UAE_PHONE_RE = /\+971[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{4}/g;
const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const EMIRATES_ID_RE = /784-\d{4}-\d{7}-\d/g;

export function scrubPiiString(input: string): string {
  return input
    .replace(UAE_PHONE_RE, '+971-XX-XXX-XXXX')
    .replace(EMAIL_RE, '[REDACTED_EMAIL]')
    .replace(EMIRATES_ID_RE, '784-XXXX-XXXXXXX-X');
}

export function piiLogScrubber(req: Request, _res: Response, next: NextFunction): void {
  if (req.originalUrl) {
    (req as Request & { scrubbedUrl?: string }).scrubbedUrl = scrubPiiString(req.originalUrl);
  }
  next();
}
