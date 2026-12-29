// server/services/whatsapp/sessionTeardown.service.ts (< 350 lines | AEG-042 & AEG-046)
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';

export interface ActiveClientHandle {
  destroy(): Promise<void>;
  pupBrowser?: { process?: () => { pid?: number } | null } | null;
}

const LOCK_FILES = ['SingletonLock', 'SingletonCookie', 'SingletonSocket'] as const;
const TEARDOWN_TIMEOUT_MS = 5000;

export class SessionTeardownService {
  constructor(private readonly authBaseDir = '.linda-sessions') {}

  public async teardown(
    phoneDigitsOrSession: string,
    activeClient?: ActiveClientHandle | null,
    deleteSessionDir = false
  ): Promise<{ fastPath: boolean }> {
    const cleanId = phoneDigitsOrSession.replace(/^session-/, '');
    const sessionDir = join(this.authBaseDir, `session-${cleanId}`);
    const hasSessionDir = existsSync(sessionDir);

    // Fast-path return when no prior session/client exists (critical for first-time pairing)
    if (!activeClient && !hasSessionDir) {
      return { fastPath: true };
    }

    if (activeClient) {
      const pid = activeClient.pupBrowser?.process?.()?.pid;
      await Promise.race([
        activeClient.destroy().catch(() => undefined),
        new Promise<void>(resolve => setTimeout(resolve, TEARDOWN_TIMEOUT_MS)),
      ]);
      if (typeof pid === 'number' && pid > 0) {
        try {
          process.kill(pid, 'SIGKILL');
        } catch {
          // Process already exited
        }
      }
    }

    if (hasSessionDir) {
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

      if (deleteSessionDir) {
        try {
          rmSync(sessionDir, { recursive: true, force: true });
        } catch {
          // Best-effort stale session directory cleanup
        }
      }
    }

    return { fastPath: false };
  }
}
