/**
 * postPairingLifecycle.service.ts — OOP Orchestrator for the 12-Point Post-Pairing Switch.
 * AEG-042 (12-Way OOP Service) | TURING-RETURN-STATUS-022
 */

import {
  POST_PAIRING_HEARTBEAT_INTERVAL_MS,
} from './postPairingLifecycle.constants.js';
import {
  computeReconnectBackoffMs,
  shouldFailFastToNeedsPairing,
} from './postPairingLifecycle.fp.js';
import type {
  PostPairingContext,
  PostPairingLifecycleSwitchResult,
  PostPairingStepResult,
} from './postPairingLifecycle.types.js';

export interface PostPairingLifecycleDeps {
  readonly flushLocalAuth: (ctx: PostPairingContext) => Promise<PostPairingStepResult>;
  readonly snapshotVault: (ctx: PostPairingContext) => Promise<PostPairingStepResult>;
  readonly promotePoolReady: (ctx: PostPairingContext) => Promise<PostPairingStepResult>;
  readonly broadcastReady: (ctx: PostPairingContext) => Promise<PostPairingStepResult>;
  readonly pollHeartbeat: (ctx: PostPairingContext) => Promise<PostPairingStepResult>;
  readonly drainQueues: (ctx: PostPairingContext) => Promise<PostPairingStepResult>;
  readonly reconnectSim: (ctx: PostPairingContext) => Promise<PostPairingStepResult>;
  readonly destroyClient: (ctx: PostPairingContext) => Promise<PostPairingStepResult>;
}

export class PostPairingLifecycleService {
  private readonly heartbeatTimers = new Map<string, ReturnType<typeof setInterval>>();

  constructor(private readonly deps: PostPairingLifecycleDeps) {}

  async activatePersistentSession(
    ctx: PostPairingContext,
  ): Promise<PostPairingLifecycleSwitchResult> {
    const completedSteps: string[] = [];

    const steps: Array<[string, (c: PostPairingContext) => Promise<PostPairingStepResult>]> = [
      ['LOCAL_AUTH_FLUSH', this.deps.flushLocalAuth],
      ['VAULT_SNAPSHOT', this.deps.snapshotVault],
      ['POOL_PROMOTE_READY', this.deps.promotePoolReady],
      ['SOCKET_BROADCAST_READY', this.deps.broadcastReady],
      ['QUEUE_DRAIN', this.deps.drainQueues],
    ];

    for (const [name, fn] of steps) {
      const res = await fn(ctx);
      if (res.ok) completedSteps.push(name);
    }

    this.startHeartbeat(ctx);

    return {
      ok: true,
      status: 'READY',
      accountKey: ctx.accountKey,
      diskSessionId: ctx.diskSessionId,
      lastHeartbeatAt: new Date().toISOString(),
      completedSteps,
    };
  }

  startHeartbeat(ctx: PostPairingContext): void {
    this.stopHeartbeat(ctx.accountKey);
    const timer = setInterval(() => {
      void this.deps.pollHeartbeat(ctx);
    }, POST_PAIRING_HEARTBEAT_INTERVAL_MS);
    this.heartbeatTimers.set(ctx.accountKey, timer);
  }

  stopHeartbeat(accountKey: string): void {
    const existing = this.heartbeatTimers.get(accountKey);
    if (existing) {
      clearInterval(existing);
      this.heartbeatTimers.delete(accountKey);
    }
  }

  async handleDisconnect(
    ctx: PostPairingContext,
    reason: string,
    attempt: number,
  ): Promise<PostPairingStepResult> {
    this.stopHeartbeat(ctx.accountKey);
    if (shouldFailFastToNeedsPairing(reason, attempt)) {
      return { ok: false, status: 'NEEDS_PAIRING', error: reason };
    }
    const delayMs = computeReconnectBackoffMs(attempt);
    await new Promise((r) => setTimeout(r, delayMs));
    return this.deps.reconnectSim(ctx);
  }

  async gracefulShutdown(ctx: PostPairingContext): Promise<PostPairingStepResult> {
    this.stopHeartbeat(ctx.accountKey);
    await this.deps.snapshotVault(ctx);
    return this.deps.destroyClient(ctx);
  }
}
