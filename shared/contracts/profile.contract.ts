import { z } from 'zod';

export const UpdateProfileDTOSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  displayTitle: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(32).optional(),
  whatsapp: z.string().trim().max(32).optional(),
  reraBrn: z.string().trim().max(40).optional(),
  departmentFloor: z.string().trim().max(80).optional(),
  bio: z.string().trim().max(500).optional(),
  timezone: z.string().trim().max(64).optional(),
});

export type UpdateProfileDTO = z.infer<typeof UpdateProfileDTOSchema>;

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  displayTitle: string | null;
  phone: string | null;
  whatsapp: string | null;
  reraBrn: string | null;
  departmentFloor: string | null;
  bio: string | null;
  timezone: string;
  avatarUrl: string | null;
  role: string;
  twoFactorEnabled: boolean;
  completenessPercent: number;
  missingFields: string[];
  updatedAt: string;
}

export interface AvatarUploadResponse {
  avatarUrl: string;
  updatedAt: string;
}
