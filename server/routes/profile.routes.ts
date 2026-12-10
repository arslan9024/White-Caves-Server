// AEG-051 Classification: INTERNAL (X-Data-Classification)
import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { db as prisma } from '../db.js';
import { authenticateToken } from '../middleware/auth.js';
import { AvatarProcessorService } from '../services/user/avatarProcessor.service.js';
import { UpdateProfileDTOSchema, type UserProfile } from '../../shared/contracts/profile.contract.js';

const router = Router();
const avatarProcessor = new AvatarProcessorService();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

function getAuthenticatedUserId(req: Request): string | null {
  return req.user?.id ?? null;
}

function computeCompleteness(user: {
  name: string | null;
  phone: string | null;
  brnNumber: string | null;
  department: string | null;
  photoUrl: string | null;
}): { percent: number; missingFields: string[] } {
  const checks: Array<[string, boolean]> = [
    ['fullName', Boolean(user.name?.trim())],
    ['phone', Boolean(user.phone?.trim())],
    ['reraBrn', Boolean(user.brnNumber?.trim())],
    ['departmentFloor', Boolean(user.department?.trim())],
    ['avatarUrl', Boolean(user.photoUrl?.trim())],
  ];
  const missingFields = checks.filter(([, ok]) => !ok).map(([key]) => key);
  const percent = Math.round(((checks.length - missingFields.length) / checks.length) * 100);
  return { percent, missingFields };
}

function toUserProfile(user: {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  brnNumber: string | null;
  department: string | null;
  photoUrl: string | null;
  role: string;
  twoFactorEnabled: boolean;
  updatedAt: Date;
}): UserProfile {
  const { percent, missingFields } = computeCompleteness(user);
  return {
    id: user.id,
    email: user.email,
    fullName: user.name ?? '',
    displayTitle: null,
    phone: user.phone,
    whatsapp: user.phone,
    reraBrn: user.brnNumber,
    departmentFloor: user.department,
    bio: null,
    timezone: 'Asia/Dubai',
    avatarUrl: user.photoUrl,
    role: user.role,
    twoFactorEnabled: user.twoFactorEnabled,
    completenessPercent: percent,
    missingFields,
    updatedAt: user.updatedAt.toISOString(),
  };
}

router.use(authenticateToken);

router.get('/me', async (req: Request, res: Response) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return res.status(404).json({ error: 'User not found' });

  return res.json(toUserProfile(user));
});

router.patch('/me', async (req: Request, res: Response) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });

  const parsed = UpdateProfileDTOSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid profile payload', details: parsed.error.flatten() });
  }

  const dto = parsed.data;
  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(dto.fullName !== undefined ? { name: dto.fullName } : {}),
      ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
      ...(dto.reraBrn !== undefined ? { brnNumber: dto.reraBrn } : {}),
      ...(dto.departmentFloor !== undefined ? { department: dto.departmentFloor } : {}),
    },
  });

  return res.json(toUserProfile(updated));
});

router.post('/me/avatar', upload.single('avatar'), async (req: Request, res: Response) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });
  if (!req.file) return res.status(400).json({ error: 'Avatar file is required' });

  try {
    const avatarUrl = await avatarProcessor.processAndSave(
      userId,
      req.file.buffer,
      req.file.mimetype
    );
    const updated = await prisma.user.update({
      where: { id: userId },
      data: { photoUrl: avatarUrl },
    });
    return res.json({ avatarUrl, updatedAt: updated.updatedAt.toISOString() });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to process avatar';
    return res.status(400).json({ error: message });
  }
});

router.delete('/me/avatar', async (req: Request, res: Response) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });

  await avatarProcessor.deleteUserAvatars(userId);
  await prisma.user.update({
    where: { id: userId },
    data: { photoUrl: null },
  });
  return res.json({ avatarUrl: null, updatedAt: new Date().toISOString() });
});

export default router;
