// server/services/whatsapp/sessionTeardown.service.ts (< 350 lines | AEG-042 & AEG-046)
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';

export interface ActiveClientHandle {
  destroy(): Promise<void>;
}

const LOCK_FILES = ['SingletonLock', 'SingletonCookie', 'SingletonSocket'] as const;

export class SessionTeardownService {
  constructor(private readonly authBaseDir = '.wwebjs_auth') {}

  public async teardown(simId: string, activeClient?: ActiveClientHandle | null): Promise<void> {
    if (activeClient) {
      try {
        await activeClient.destroy();
      } catch {
        // Ignore teardown errors on already-closed browser instances
      }
    }

    const sessionDir = join(this.authBaseDir, `session-${simId}`);
    for (const lockFile of LOCK_FILES) {
      const target = join(sessionDir, lockFile);
      if (existsSync(target)) {
        try {
          rmSync(target, { force: true });
        } catch {
          // Best-effort lock cleanup
        }
      }
    }
  }
}
