import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function verifyImageMagicBytes(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isWebp =
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP';
  return isJpeg || isPng || isWebp;
}

export class AvatarProcessorService {
  private readonly uploadDir: string;

  constructor(uploadDir = path.resolve(process.cwd(), 'public', 'uploads', 'avatars')) {
    this.uploadDir = uploadDir;
  }

  async processAndSave(userId: string, buffer: Buffer, mimeType: string): Promise<string> {
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      throw new Error('Unsupported image format. Allowed: JPEG, PNG, WebP.');
    }
    if (buffer.length > MAX_AVATAR_BYTES) {
      throw new Error('Avatar file exceeds 5MB limit.');
    }
    if (!verifyImageMagicBytes(buffer)) {
      throw new Error('Invalid image file signature.');
    }

    await fs.mkdir(this.uploadDir, { recursive: true });
    await this.deleteUserAvatars(userId);

    const filename = `${userId}-${Date.now()}.webp`;
    const targetPath = path.join(this.uploadDir, filename);

    await sharp(buffer)
      .rotate()
      .resize(512, 512, { fit: 'cover', position: 'centre' })
      .webp({ quality: 85 })
      .toFile(targetPath);

    return `/uploads/avatars/${filename}`;
  }

  async deleteUserAvatars(userId: string): Promise<void> {
    try {
      const files = await fs.readdir(this.uploadDir);
      const prefix = `${userId}-`;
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
