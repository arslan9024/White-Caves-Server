import { describe, expect, it } from 'vitest';
import {
  buildAvatarFilename,
  MAX_AVATAR_BYTES,
  sanitizeAvatarUserId,
  validateAvatarUpload,
  verifyImageMagicBytes,
} from './avatarValidator.fp.js';

describe('avatarValidator.fp', () => {
  const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const validWebp = Buffer.concat([
    Buffer.from('RIFF', 'ascii'),
    Buffer.from([0, 0, 0, 0]),
    Buffer.from('WEBP', 'ascii'),
  ]);

  it('accepts valid JPEG, PNG, and WebP magic bytes', () => {
    expect(verifyImageMagicBytes(validJpeg)).toBe(true);
    expect(verifyImageMagicBytes(validPng)).toBe(true);
    expect(verifyImageMagicBytes(validWebp)).toBe(true);
  });

  it('rejects non-image buffers and short buffers', () => {
    expect(verifyImageMagicBytes(Buffer.from('<html>not-an-image</html>'))).toBe(false);
    expect(verifyImageMagicBytes(Buffer.from([0xff, 0xd8]))).toBe(false);
  });

  it('rejects unsupported MIME types and oversized buffers', () => {
    const badMime = validateAvatarUpload(validJpeg, 'image/svg+xml');
    expect(badMime.valid).toBe(false);

    const oversized = Buffer.alloc(MAX_AVATAR_BYTES + 1);
    validJpeg.copy(oversized);
    const tooBig = validateAvatarUpload(oversized, 'image/jpeg');
    expect(tooBig.valid).toBe(false);
  });

  it('accepts valid image upload', () => {
    expect(validateAvatarUpload(validWebp, 'image/webp')).toEqual({ valid: true });
  });

  it('sanitizes userId to prevent path traversal', () => {
    expect(sanitizeAvatarUserId('../../etc/passwd')).toBe('passwd');
    expect(sanitizeAvatarUserId('user_123-abc')).toBe('user_123-abc');
    expect(() => sanitizeAvatarUserId('///...')).toThrow();
  });

  it('builds deterministic WebP filenames with optional suffix', () => {
    expect(buildAvatarFilename('user_1', 1700000000000)).toBe('user_1-1700000000000.webp');
    expect(buildAvatarFilename('user_1', 1700000000000, '64')).toBe(
      'user_1-1700000000000-64.webp'
    );
  });
});
