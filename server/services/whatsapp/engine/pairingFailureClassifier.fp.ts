import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { WhatsAppEngineStatus } from './whatsAppEngineTypes.js';

export type PairingFailureKind = 'RATE_LIMIT' | 'LOGOUT_401' | 'BANNED' | 'TRANSIENT';

export interface PairingFailureClassification {
  kind: PairingFailureKind;
  shouldHaltReconnect: boolean;
  targetStatus: WhatsAppEngineStatus;
  userMessage: string;
}

/**
 * TURING-HARDWARE-FAILFAST-020: Classify terminal pairing/auth failures
 * so rate-limits, bans, and 401 logouts halt reconnect loops immediately.
 */
export function classifyPairingFailure(reasonOrError: unknown): PairingFailureClassification {
  const raw = reasonOrError instanceof Error ? reasonOrError.message : String(reasonOrError || '');
  const lower = raw.toLowerCase();

  if (
    lower.includes('too many attempts') ||
    lower.includes('rate limit') ||
    lower.includes('rate_limit')
  ) {
    return {
      kind: 'RATE_LIMIT',
      shouldHaltReconnect: true,
      targetStatus: WhatsAppEngineStatus.ERROR,
      userMessage: 'WhatsApp rate limit ("Too many attempts") detected. Wait before retrying.',
    };
  }

  if (lower.includes('banned') || lower.includes('restricted') || lower.includes('auth_failure') || lower.includes('auth failure')) {
    return {
      kind: 'BANNED',
      shouldHaltReconnect: true,
      targetStatus: WhatsAppEngineStatus.ERROR,
      userMessage: 'WhatsApp authentication failure or account restriction detected.',
    };
  }

  if (/401|logged[_\s-]?out|unpaired|logout/i.test(raw)) {
    return {
      kind: 'LOGOUT_401',
      shouldHaltReconnect: true,
      targetStatus: WhatsAppEngineStatus.PAIRING_REQUIRED,
      userMessage: 'Session logged out or unpaired (401). Fresh pairing required.',
    };
  }

  return {
    kind: 'TRANSIENT',
    shouldHaltReconnect: false,
    targetStatus: WhatsAppEngineStatus.DISCONNECTED,
    userMessage: raw || 'Transient WhatsApp connection interruption.',
  };
}
