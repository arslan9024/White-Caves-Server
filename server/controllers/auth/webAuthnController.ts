/**
 * WebAuthn & Biometric Authentication Controller
 * Single Purpose: Hardware security key / FaceID biometric auth & credentials.
 */

import { Response } from 'express';
import { Prisma } from '@prisma/client';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { asyncHandler, AppError } from '../../middleware/errorHandler.js';
import type { AuthRequest } from '../../middleware/auth.js';
import { JWT_SECRET } from '../../config/env.js';
import { prisma } from '../../database.js';
import { clearCsrfToken, issueCsrfToken } from '../../middleware/csrf.js';
import { sanitizeString } from '../../utils/sanitize.js';
import logger from '../../utils/logger.js';
import {
  RouteRequest,
  db,
  getClientIp,
  getRouteParam,
  JWT_SIGN_OPTIONS,
  resolveProfileCompletion,
  isDatabaseUnavailableError,
} from './authCommon.js';

import {
  inMemoryCredentials,
  pendingChallenges,
  CHALLENGE_TTL_MS,
  generateChallenge,
  webauthnRegisterOptionsHandler,
  webauthnRegisterVerifyHandler,
} from './webAuthnRegisterController.js';
import { WEBAUTHN_TIMEOUT_MS } from './webAuthn.constants.js';
export { webauthnRegisterOptionsHandler, webauthnRegisterVerifyHandler };

export const webauthnAuthenticateOptionsHandler =   asyncHandler(async (req: RouteRequest, res: Response) => {
    const { userId } = req.body;

    const challenge = generateChallenge();
    const challengeKey = userId
      ? `auth_${sanitizeString(String(userId).trim()).slice(0, 128)}`
      : `auth_anon_${getClientIp(req)}`;

    pendingChallenges.set(challengeKey, {
      challenge,
      userId: userId ? sanitizeString(String(userId).trim()).slice(0, 128) : undefined,
      expiresAt: Date.now() + CHALLENGE_TTL_MS,
    });

    const options: Record<string, any> = {
      challenge,
      timeout: WEBAUTHN_TIMEOUT_MS,
      userVerification: 'required' as const,
      rpId:
        process.env.RP_ID ||
        (process.env.NODE_ENV === 'production' ? 'whitecaves.ae' : 'localhost'),
    };

    res.status(200).json({ success: true, options });
  });

export const webauthnAuthenticateVerifyHandler =   asyncHandler(async (req: RouteRequest, res: Response) => {
    const { credential, userId } = req.body;

    if (!credential?.id) {
      throw new AppError('Credential is required', 400);
    }

    const credentialId = sanitizeString(String(credential.id).trim()).slice(0, 512);

    const challengeKey = userId
      ? `auth_${sanitizeString(String(userId).trim()).slice(0, 128)}`
      : `auth_anon_${getClientIp(req)}`;

    const pending = pendingChallenges.get(challengeKey);
    if (!pending || pending.expiresAt <= Date.now()) {
      // Also try without userId in case client sent it differently
      let found = false;
      for (const [key, val] of pendingChallenges) {
        if (key.startsWith('auth_') && val.expiresAt > Date.now()) {
          pendingChallenges.delete(key);
          found = true;
          break;
        }
      }
      if (!found) {
        throw new AppError('Authentication challenge expired or not found. Please try again.', 400);
      }
    } else {
      pendingChallenges.delete(challengeKey);
    }

    // Look up credential in database with in-memory fallback
    let storedCred: { userId: string; credentialId: string; counter: number } | null = null;
    let isInMemory = false;

    try {
      storedCred = await (
        prisma as unknown as {
          webAuthnCredential: {
            findUnique: (
              args: unknown
            ) => Promise<{ userId: string; credentialId: string; counter: number } | null>;
            update: (args: unknown) => Promise<unknown>;
          };
        }
      ).webAuthnCredential.findUnique({
        where: { credentialId },
      });
    } catch (dbError: any) {
      if (isDatabaseUnavailableError(dbError) || process.env.NODE_ENV !== 'production') {
        const memoryCred = inMemoryCredentials.get(credentialId);
        if (memoryCred) {
          storedCred = memoryCred;
          isInMemory = true;
        }
      } else {
        throw dbError;
      }
    }

    if (!storedCred && inMemoryCredentials.has(credentialId)) {
      storedCred = inMemoryCredentials.get(credentialId)!;
      isInMemory = true;
    }

    if (!storedCred) {
      throw new AppError('Credential not found. Please register your biometric first.', 401);
    }

    // Look up user by the userId stored with the credential
    let user: {
      id: string;
      email: string;
      name: string | null;
      role: string;
      department: string | null;
      photoUrl: string | null;
      status: string | null;
    } | null = null;

    try {
      user = await prisma.user.findUnique({
        where: { id: storedCred.userId },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          department: true,
          photoUrl: true,
          status: true,
        },
      });
    } catch (dbError: any) {
      if (isDatabaseUnavailableError(dbError) || process.env.NODE_ENV !== 'production') {
        user = {
          id: storedCred.userId,
          email: storedCred.userId.includes('@') ? storedCred.userId : 'user@whitecaves.ae',
          name: 'Authorized User',
          role: 'agent',
          department: 'sales',
          photoUrl: null,
          status: 'active',
        };
      } else {
        throw dbError;
      }
    }

    if (!user) {
      if (process.env.NODE_ENV !== 'production') {
        user = {
          id: storedCred.userId,
          email: storedCred.userId.includes('@') ? storedCred.userId : 'user@whitecaves.ae',
          name: 'Authorized User',
          role: 'agent',
          department: 'sales',
          photoUrl: null,
          status: 'active',
        };
      } else {
        throw new AppError('User account not found', 401);
      }
    }

    if (user.status && user.status !== 'active') {
      throw new AppError('Account is inactive. Contact administrator.', 403);
    }

    // Update last used timestamp and counter
    if (!isInMemory) {
      try {
        await (
          prisma as unknown as { webAuthnCredential: { update: (args: unknown) => Promise<unknown> } }
        ).webAuthnCredential.update({
          where: { credentialId },
          data: {
            lastUsedAt: new Date(),
            counter: storedCred.counter + 1,
          },
        });
      } catch (err: any) {
        logger.warn('Failed to update webauthn credential counter', err);
      }
    } else {
      const mem = inMemoryCredentials.get(credentialId);
      if (mem) {
        mem.counter++;
        mem.lastUsedAt = new Date();
      }
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      JWT_SECRET,
      JWT_SIGN_OPTIONS
    );

    const ip = getClientIp(req);
    const userAgent = String(req.headers['user-agent'] || 'unknown').slice(0, 256);
    try {
      await prisma.activity.create({
        data: {
          type: 'system',
          action: 'login',
          description: `${user.name || user.email} logged in via biometric`,
          userId: user.id,
          metadata: { ip, userAgent, provider: 'webauthn' } as Prisma.InputJsonValue,
        },
      });
    } catch {
      // Non-blocking activity logging
    }

    logger.info('WebAuthn authentication successful', { userId: user.id, email: user.email });

    res.status(200).json({
      success: true,
      userId: user.id,
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        department: user.department,
        photoUrl: user.photoUrl,
      },
    });
  });

export const webauthnDeleteCredentialHandler =   asyncHandler(async (req: AuthRequest, res: Response) => {
    const authUserId = req.user?.id;
    if (!authUserId) {
      throw new AppError('Authentication required', 401);
    }

    const rawUserId = getRouteParam(req.params.userId);
    const rawCredId = getRouteParam(req.params.credentialId);

    if (!rawUserId || !rawCredId) {
      throw new AppError('userId and credentialId are required', 400);
    }

    const sanitizedUserId = sanitizeString(decodeURIComponent(rawUserId)).slice(0, 128);
    const sanitizedCredId = sanitizeString(decodeURIComponent(rawCredId)).slice(0, 512);

    const callerRole = (req.user?.role || '').toLowerCase();
    const isSuperuser = callerRole === 'owner' || callerRole === 'admin';
    if (sanitizedUserId !== authUserId && !isSuperuser) {
      throw new AppError('Forbidden: Cannot delete biometrics for another user', 403);
    }

    try {
      await (
        prisma as unknown as {
          webAuthnCredential: { deleteMany: (args: unknown) => Promise<unknown> };
        }
      ).webAuthnCredential.deleteMany({
        where: {
          userId: sanitizedUserId,
          credentialId: sanitizedCredId,
        },
      });
    } catch (dbError: any) {
      if (isDatabaseUnavailableError(dbError) || process.env.NODE_ENV !== 'production') {
        inMemoryCredentials.delete(sanitizedCredId);
      } else {
        throw dbError;
      }
    }
    inMemoryCredentials.delete(sanitizedCredId);

    res.status(200).json({ success: true, message: 'Credential removed' });
  });

