// shared/contracts/pairingStageMachine.fp.ts (< 250 lines | AEG-042, AEG-046, TURING-SSOT-021)

export type PairingStage =
  | 'IDLE'
  | 'INITIALIZING'
  | 'PAIRING'
  | 'CODE_READY'
  | 'AUTHENTICATED'
  | 'SYNCING'
  | 'READY'
  | 'NEEDS_PAIRING'
  | 'COOLDOWN'
  | 'UNDER_REVIEW'
  | 'TIMEOUT'
  | 'FAILED'
  | 'DISCONNECTED';

export type PairingErrorCode =
  'DOM_LOAD_TIMEOUT' | 'RATE_LIMIT_429' | 'INVALID_E164' | 'SESSION_CONFLICT' | 'UNKNOWN';

export interface PairingStageMeta {
  readonly stage: PairingStage;
  readonly stepIndex: 0 | 1 | 2 | 3;
  readonly totalSteps: 3;
  readonly label: string;
  readonly tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger';
  readonly isTerminal: boolean;
  readonly canRetry: boolean;
  readonly recommendForceFresh: boolean;
  readonly retryAfterSeconds: number;
}

export interface ClassifiedPairingError {
  readonly code: PairingErrorCode;
  readonly targetStage: PairingStage;
  readonly retryAfterSeconds: number;
  readonly recommendForceFresh: boolean;
  readonly userMessage: string;
}

const TERMINAL_STAGES: ReadonlySet<PairingStage> = new Set([
  'READY',
  'TIMEOUT',
  'FAILED',
  'DISCONNECTED',
  'UNDER_REVIEW',
]);

const ALLOWED_TRANSITIONS: Readonly<Record<PairingStage, readonly PairingStage[]>> = {
  IDLE: ['INITIALIZING', 'PAIRING', 'NEEDS_PAIRING', 'COOLDOWN', 'UNDER_REVIEW'],
  INITIALIZING: [
    'PAIRING',
    'CODE_READY',
    'AUTHENTICATED',
    'READY',
    'TIMEOUT',
    'FAILED',
    'COOLDOWN',
    'DISCONNECTED',
  ],
  PAIRING: [
    'CODE_READY',
    'AUTHENTICATED',
    'READY',
    'TIMEOUT',
    'FAILED',
    'COOLDOWN',
    'DISCONNECTED',
  ],
  CODE_READY: [
    'AUTHENTICATED',
    'SYNCING',
    'READY',
    'TIMEOUT',
    'FAILED',
    'COOLDOWN',
    'DISCONNECTED',
  ],
  AUTHENTICATED: ['SYNCING', 'READY', 'TIMEOUT', 'FAILED', 'DISCONNECTED'],
  SYNCING: ['READY', 'TIMEOUT', 'FAILED', 'DISCONNECTED'],
  READY: ['IDLE', 'INITIALIZING', 'DISCONNECTED', 'NEEDS_PAIRING'],
  NEEDS_PAIRING: ['IDLE', 'INITIALIZING', 'PAIRING', 'COOLDOWN'],
  COOLDOWN: ['IDLE', 'INITIALIZING', 'PAIRING'],
  UNDER_REVIEW: ['IDLE', 'INITIALIZING'],
  TIMEOUT: ['IDLE', 'INITIALIZING'],
  FAILED: ['IDLE', 'INITIALIZING'],
  DISCONNECTED: ['IDLE', 'INITIALIZING', 'NEEDS_PAIRING'],
};

export function canTransitionStage(from: PairingStage, to: PairingStage): boolean {
  if (from === to) return true;
  if (to === 'IDLE' || to === 'INITIALIZING') return true;
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export function transitionPairingStage(
  current: PairingStage,
  next: PairingStage
): { ok: true; stage: PairingStage } | { ok: false; reason: string; stage: PairingStage } {
  if (!canTransitionStage(current, next)) {
    return {
      ok: false,
      reason: `Blocked out-of-order pairing transition: ${current} -> ${next}`,
      stage: current,
    };
  }
  return { ok: true, stage: next };
}

export function classifyPairingError(rawError: unknown): ClassifiedPairingError {
  const msg = rawError instanceof Error ? rawError.message : String(rawError ?? 'Pairing failed');
  const lower = msg.toLowerCase();

  if (lower.includes('dom load timed out') || lower.includes('timed out')) {
    return {
      code: 'DOM_LOAD_TIMEOUT',
      targetStage: 'TIMEOUT',
      retryAfterSeconds: 0,
      recommendForceFresh: true,
      userMessage: msg,
    };
  }

  if (lower.includes('429') || lower.includes('rate limit') || lower.includes('too many')) {
    const match = msg.match(/(\d+)\s*s/);
    const retryAfterSeconds = match ? Math.max(15, Number(match[1])) : 60;
    return {
      code: 'RATE_LIMIT_429',
      targetStage: 'COOLDOWN',
      retryAfterSeconds,
      recommendForceFresh: false,
      userMessage: msg,
    };
  }

  if (
    lower.includes('e.164') ||
    lower.includes('invalid_phone') ||
    lower.includes('phone number is required')
  ) {
    return {
      code: 'INVALID_E164',
      targetStage: 'FAILED',
      retryAfterSeconds: 0,
      recommendForceFresh: false,
      userMessage: msg,
    };
  }

  if (
    lower.includes('lock') ||
    lower.includes('conflict') ||
    lower.includes('browser is already running')
  ) {
    return {
      code: 'SESSION_CONFLICT',
      targetStage: 'FAILED',
      retryAfterSeconds: 0,
      recommendForceFresh: true,
      userMessage: msg,
    };
  }

  return {
    code: 'UNKNOWN',
    targetStage: 'FAILED',
    retryAfterSeconds: 0,
    recommendForceFresh: true,
    userMessage: msg || 'Pairing failed.',
  };
}

const STAGE_META_TABLE: Readonly<
  Record<PairingStage, Omit<PairingStageMeta, 'stage' | 'totalSteps'>>
> = {
  IDLE: {
    stepIndex: 0,
    label: 'Ready to Pair',
    tone: 'neutral',
    isTerminal: false,
    canRetry: true,
    recommendForceFresh: false,
    retryAfterSeconds: 0,
  },
  INITIALIZING: {
    stepIndex: 1,
    label: 'Initializing Session',
    tone: 'info',
    isTerminal: false,
    canRetry: false,
    recommendForceFresh: false,
    retryAfterSeconds: 0,
  },
  PAIRING: {
    stepIndex: 2,
    label: 'Loading WhatsApp Web',
    tone: 'info',
    isTerminal: false,
    canRetry: false,
    recommendForceFresh: false,
    retryAfterSeconds: 0,
  },
  CODE_READY: {
    stepIndex: 3,
    label: 'Code / QR Ready',
    tone: 'success',
    isTerminal: false,
    canRetry: true,
    recommendForceFresh: false,
    retryAfterSeconds: 0,
  },
  AUTHENTICATED: {
    stepIndex: 3,
    label: 'Authenticated',
    tone: 'success',
    isTerminal: false,
    canRetry: false,
    recommendForceFresh: false,
    retryAfterSeconds: 0,
  },
  SYNCING: {
    stepIndex: 3,
    label: 'Syncing Chats',
    tone: 'info',
    isTerminal: false,
    canRetry: false,
    recommendForceFresh: false,
    retryAfterSeconds: 0,
  },
  READY: {
    stepIndex: 3,
    label: 'Connected',
    tone: 'success',
    isTerminal: true,
    canRetry: false,
    recommendForceFresh: false,
    retryAfterSeconds: 0,
  },
  NEEDS_PAIRING: {
    stepIndex: 0,
    label: 'Needs Pairing',
    tone: 'warning',
    isTerminal: false,
    canRetry: true,
    recommendForceFresh: false,
    retryAfterSeconds: 0,
  },
  COOLDOWN: {
    stepIndex: 0,
    label: 'Rate Limited',
    tone: 'warning',
    isTerminal: false,
    canRetry: false,
    recommendForceFresh: false,
    retryAfterSeconds: 60,
  },
  UNDER_REVIEW: {
    stepIndex: 0,
    label: 'Under Review',
    tone: 'danger',
    isTerminal: true,
    canRetry: false,
    recommendForceFresh: false,
    retryAfterSeconds: 0,
  },
  TIMEOUT: {
    stepIndex: 0,
    label: 'Timed Out',
    tone: 'danger',
    isTerminal: true,
    canRetry: true,
    recommendForceFresh: true,
    retryAfterSeconds: 0,
  },
  FAILED: {
    stepIndex: 0,
    label: 'Pairing Failed',
    tone: 'danger',
    isTerminal: true,
    canRetry: true,
    recommendForceFresh: false,
    retryAfterSeconds: 0,
  },
  DISCONNECTED: {
    stepIndex: 0,
    label: 'Disconnected',
    tone: 'danger',
    isTerminal: true,
    canRetry: true,
    recommendForceFresh: true,
    retryAfterSeconds: 0,
  },
};

export function getPairingStageMeta(
  stage: PairingStage,
  overrideRetrySeconds?: number
): PairingStageMeta {
  const base = STAGE_META_TABLE[stage] ?? STAGE_META_TABLE.FAILED;
  const retryAfterSeconds =
    typeof overrideRetrySeconds === 'number' && overrideRetrySeconds >= 0
      ? overrideRetrySeconds
      : base.retryAfterSeconds;
  return {
    stage,
    totalSteps: 3,
    ...base,
    retryAfterSeconds,
    canRetry: retryAfterSeconds > 0 ? false : base.canRetry,
    isTerminal: TERMINAL_STAGES.has(stage),
  };
}
