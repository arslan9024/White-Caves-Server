/**
 * Mid-handshake AUTHENTICATED grace-window & reconnect lock.
 * Prevents premature teardown/logout while the phone saves the linked-device session name.
 */

export const DEFAULT_HANDSHAKE_GRACE_MS = 90_000;

export class PairingHandshakeGuard {
  private authenticatedAt: number | null = null;
  private readonly graceWindowMs: number;

  constructor(graceWindowMs = DEFAULT_HANDSHAKE_GRACE_MS) {
    this.graceWindowMs = graceWindowMs;
  }

  public markAuthenticated(now = Date.now()): void {
    this.authenticatedAt = now;
  }

  public clear(): void {
    this.authenticatedAt = null;
  }

  public isInGraceWindow(now = Date.now()): boolean {
    if (this.authenticatedAt === null) return false;
    return now - this.authenticatedAt < this.graceWindowMs;
  }

  public getRemainingGraceMs(now = Date.now()): number {
    if (this.authenticatedAt === null) return 0;
    return Math.max(0, this.graceWindowMs - (now - this.authenticatedAt));
  }

  /**
   * Returns true when a reconnect or teardown should be deferred because
   * the phone is still finalizing the AUTHENTICATED -> READY handshake.
   */
  public shouldDeferTeardown(isTerminalAuthError: boolean, now = Date.now()): boolean {
    if (isTerminalAuthError) return false;
    return this.isInGraceWindow(now);
  }
}
