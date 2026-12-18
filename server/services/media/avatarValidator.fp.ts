import path from 'node:path';

export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
export const ALLOWED_AVATAR_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export type AvatarValidationResult =
  | { readonly valid: true }
  | { readonly valid: false; readonly error: string };

/**
 * Verifies image magic bytes for JPEG, PNG, and WebP buffers.
 */
export function verifyImageMagicBytes(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng =
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47;
  const isWebp =
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP';
  return isJpeg || isPng || isWebp;
}

/**
 * Validates MIME type, byte size, and magic-byte signature for avatar uploads.
 */
export function validateAvatarUpload(
  buf: Buffer,
  mimeType: string
): AvatarValidationResult {
  if (!ALLOWED_AVATAR_MIME_TYPES.has(mimeType)) {
    return {
      valid: false,
      error: 'Unsupported image format. Allowed: JPEG, PNG, WebP.',
    };
  }
  if (buf.length === 0 || buf.length > MAX_AVATAR_BYTES) {
    return {
      valid: false,
      error: 'Avatar file must be between 1 byte and 5MB.',
    };
  }
  if (!verifyImageMagicBytes(buf)) {
    return {
      valid: false,
      error: 'Invalid image file signature.',
    };
  }
  return { valid: true };
}

/**
 * Sanitizes a userId to prevent path traversal or IDOR in filenames.
 */
export function sanitizeAvatarUserId(userId: string): string {
  const cleaned = path.basename(userId).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned) {
    throw new Error('Invalid user identifier for avatar storage.');
  }
  return cleaned;
}

/**
 * Generates a deterministic WebP avatar filename.
 */
export function buildAvatarFilename(
  userId: string,
  timestamp = Date.now(),
  suffix = ''
): string {
  const safeId = sanitizeAvatarUserId(userId);
  const tag = suffix ? `-${suffix}` : '';
  return `${safeId}-${timestamp}${tag}.webp`;
}
