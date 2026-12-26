// server/services/whatsapp/SessionProfileMutex.ts (< 350 lines | AEG-042, AEG-046)

/**
 * Single-flight per-sessionId async mutex preventing concurrent Chromium
 * launches or destroys on the same `.wwebjs_auth/session-*` directory.
 */
export class SessionProfileMutex {
  private readonly queues = new Map<string, Promise<void>>();

  public async acquire(sessionId: string): Promise<() => void> {
    const previous = this.queues.get(sessionId) ?? Promise.resolve();
    let releaseFn!: () => void;
    const current = new Promise<void>((resolve) => {
      releaseFn = resolve;
    });
    const chained = previous.then(() => current, () => current);
    this.queues.set(sessionId, chained);

    await previous.catch(() => undefined);

    let released = false;
    return () => {
      if (released) return;
      released = true;
      releaseFn();
      if (this.queues.get(sessionId) === chained) {
        this.queues.delete(sessionId);
      }
    };
  }
}

export const sessionProfileMutex = new SessionProfileMutex();
