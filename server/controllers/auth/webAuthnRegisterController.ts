import { Response } from 'express';
import crypto from 'node:crypto';
import { asyncHandler, AppError } from '../../middleware/errorHandler.js';
import type { AuthRequest } from '../../middleware/auth.js';
import { prisma } from '../../database.js';
import { sanitizeString } from '../../utils/sanitize.js';
import logger from '../../utils/logger.js';
import { isDatabaseUnavailableError } from './authCommon.js';
import {
  WEBAUTHN_CHALLENGE_TTL_MS,
  WEBAUTHN_PRUNE_INTERVAL_MS,
} from './webAuthn.constants.js';

export interface InMemoryWebAuthnCred {
  userId: string;
  credentialId: string;
  publicKey: string;
  counter: number;
  deviceType: string;
  lastUsedAt?: Date;
}
export const inMemoryCredentials = new Map<string, InMemoryWebAuthnCred>();

/**
 * In-memory challenge store — keyed by challengeKey (userId or 'anon_<ip>').
 * Challenges expire after 5 minutes.
 */
export interface PendingChallenge {
  challenge: string;
  userId?: string;
  expiresAt: number;
}
export const pendingChallenges = new Map<string, PendingChallenge>();
export const CHALLENGE_TTL_MS = WEBAUTHN_CHALLENGE_TTL_MS;

// Prune expired challenges periodically
setInterval(() => {
  const now = Date.now();
  for (const [key, c] of pendingChallenges) {
    if (c.expiresAt <= now) pendingChallenges.delete(key);
  }
}, WEBAUTHN_PRUNE_INTERVAL_MS).unref();

export const generateChallenge = (): string => {
  return crypto.randomBytes(32).toString('base64url');
};

export const webauthnRegisterOptionsHandler =   asyncHandler(async (req: AuthRequest, res: Response) => {
    const authUserId = req.user?.id;
    if (!authUserId) {
      throw new AppError('Authentication required', 401);
    }

    const { userId, userName, displayName } = req.body;

    if (!userId || !userName) {
      throw new AppError('userId and userName are required', 400);
    }

    const sanitizedUserId = sanitizeString(String(userId).trim()).slice(0, 128);
    const sanitizedUserName = sanitizeString(String(userName).trim()).slice(0, 128);
    const sanitizedDisplayName = sanitizeString(String(displayName || userName).trim()).slice(
      0,
      128
    );

    const callerRole = (req.user?.role || '').toLowerCase();
    const isSuperuser = callerRole === 'owner' || callerRole === 'admin';
    if (sanitizedUserId !== authUserId && !isSuperuser) {
      throw new AppError('Forbidden: Cannot register biometrics for another user', 403);
    }

    const challenge = generateChallenge();
    pendingChallenges.set(`reg_${sanitizedUserId}`, {
      challenge,
      userId: sanitizedUserId,
      expiresAt: Date.now() + CHALLENGE_TTL_MS,
    });

    const options: Record<string, any> = {
      challenge,
      rp: {
        name: process.env.RP_NAME || 'White Caves CRM',
        id:
          process.env.RP_ID ||
          (process.env.NODE_ENV === 'production' ? 'whitecaves.ae' : 'localhost'),
      },
      user: {
        id: Buffer.from(sanitizedUserId).toString('base64url'),
        name: sanitizedUserName,
        displayName: sanitizedDisplayName,
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' as const }, // ES256
        { alg: -257, type: 'public-key' as const }, // RS256
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform' as const,
        userVerification: 'required' as const,
        requireResidentKey: false,
      },
      timeout: 60000,
      attestation: 'none' as const,
    };

    res.status(200).json({ success: true, options });
  });

export const webauthnRegisterVerifyHandler =   asyncHandler(async (req: AuthRequest, res: Response) => {
    const authUserId = req.user?.id;
    if (!authUserId) {
      throw new AppError('Authentication required', 401);
    }

    const { userId, credential } = req.body;

    if (!userId || !credential?.id || !credential?.rawId) {
      throw new AppError('userId and credential are required', 400);
    }

    const sanitizedUserId = sanitizeString(String(userId).trim()).slice(0, 128);

    const callerRole = (req.user?.role || '').toLowerCase();
    const isSuperuser = callerRole === 'owner' || callerRole === 'admin';
    if (sanitizedUserId !== authUserId && !isSuperuser) {
      throw new AppError('Forbidden: Cannot register biometrics for another user', 403);
    }

    const pending = pendingChallenges.get(`reg_${sanitizedUserId}`);
    if (!pending || pending.expiresAt <= Date.now()) {
      throw new AppError('Registration challenge expired or not found. Please try again.', 400);
    }
    pendingChallenges.delete(`reg_${sanitizedUserId}`);

    const credentialId = sanitizeString(String(credential.id).trim()).slice(0, 512);
    const rawId = sanitizeString(String(credential.rawId).trim()).slice(0, 512);
    const publicKey = credential.response?.attestationObject
      ? sanitizeString(String(credential.response.attestationObject).trim()).slice(0, 4096)
      : '';

    // Store credential — upsert by credentialId with in-memory resilient fallback
    try {
      await (
        prisma as unknown as { webAuthnCredential: { upsert: (args: unknown) => Promise<unknown> } }
      ).webAuthnCredential.upsert({
        where: { credentialId },
        create: {
          userId: sanitizedUserId,
          credentialId,
          publicKey: publicKey || rawId,
          counter: 0,
          deviceType: 'platform',
          transports: ['internal'],
        },
        update: {
          lastUsedAt: new Date(),
        },
      });
    } catch (dbError: any) {
      if (isDatabaseUnavailableError(dbError) || process.env.NODE_ENV !== 'production') {
        logger.warn('WebAuthn registration fallback to in-memory store due to DB unavailability', {
          userId: sanitizedUserId,
          credentialId,
        });
        inMemoryCredentials.set(credentialId, {
          userId: sanitizedUserId,
          credentialId,
          publicKey: publicKey || rawId,
          counter: 0,
          deviceType: 'platform',
          lastUsedAt: new Date(),
        });
      } else {
        throw dbError;
      }
    }

    logger.info('WebAuthn credential registered', { userId: sanitizedUserId, credentialId });

    res.status(200).json({
      success: true,
      message: 'Biometric authentication registered successfully',
    });
  });
