import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {
  buildAvatarFilename,
  sanitizeAvatarUserId,
  validateAvatarUpload,
} from './avatarValidator.fp.js';

const AVATAR_MAIN_SIZE = 256;
const AVATAR_THUMB_SIZE = 64;
const AVATAR_WEBP_QUALITY = 82;

export class AvatarStorageService {
  private readonly uploadDir: string;

  constructor(
    uploadDir = path.resolve(process.cwd(), 'server', 'public', 'uploads', 'avatars')
  ) {
    this.uploadDir = uploadDir;
  }

  /**
   * Validates, strips EXIF, resizes to 256x256 and 64x64 WebP, and stores safely.
   */
  async processAndSave(
    userId: string,
    buffer: Buffer,
    mimeType: string
  ): Promise<string> {
    const check = validateAvatarUpload(buffer, mimeType);
    if (!check.valid) {
      throw new Error(check.error);
    }

    await fs.mkdir(this.uploadDir, { recursive: true });
    await this.deleteUserAvatars(userId);

    const timestamp = Date.now();
    const mainFilename = buildAvatarFilename(userId, timestamp);
    const thumbFilename = buildAvatarFilename(userId, timestamp, '64');

    const mainPath = path.join(this.uploadDir, mainFilename);
    const thumbPath = path.join(this.uploadDir, thumbFilename);

    await Promise.all([
      sharp(buffer)
        .rotate()
        .resize(AVATAR_MAIN_SIZE, AVATAR_MAIN_SIZE, {
          fit: 'cover',
          position: 'centre',
        })
        .webp({ quality: AVATAR_WEBP_QUALITY })
        .toFile(mainPath),
      sharp(buffer)
        .rotate()
        .resize(AVATAR_THUMB_SIZE, AVATAR_THUMB_SIZE, {
          fit: 'cover',
          position: 'centre',
        })
        .webp({ quality: AVATAR_WEBP_QUALITY })
        .toFile(thumbPath),
    ]);

    return `/uploads/avatars/${mainFilename}`;
  }

  /**
   * Deletes all stored WebP avatar files belonging to the specified user.
   */
  async deleteUserAvatars(userId: string): Promise<void> {
    const safeId = sanitizeAvatarUserId(userId);
    try {
      const files = await fs.readdir(this.uploadDir);
      const prefix = `${safeId}-`;
      await Promise.all(
        files
          .filter((f) => f.startsWith(prefix) && f.endsWith('.webp'))
          .map((f) => fs.unlink(path.join(this.uploadDir, f)).catch(() => undefined))
      );
    } catch {
      // Directory may not exist yet
    }
  }
}

export const avatarStorageService = new AvatarStorageService();
