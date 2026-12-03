/**
 * WhatsAppSessionSnapshotService.ts — OOP service (AEG-046)
 * Rolling 6-hour AES-256-GCM encrypted backups of healthy WhatsApp auth state,
 * automatic recovery on corruption, and urgent alert on `loggedOut`.
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { emitLogOutput } from '../../websocket/telemetry/telemetryNamespace.js';

export const SNAPSHOT_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours
export const MAX_ROLLING_SNAPSHOTS = 4;

export interface SessionSnapshotMetadata {
  readonly sessionId: string;
  readonly snapshotPath: string;
  readonly createdAt: string;
  readonly checksum: string;
}

export class WhatsAppSessionSnapshotService {
  private readonly snapshotRoot: string;
  private readonly encryptionKey: Buffer;
  private timer: NodeJS.Timeout | null = null;

  constructor(snapshotRoot: string, secretKey = process.env.SESSION_SNAPSHOT_KEY || 'white-caves-wa-vault-key') {
    this.snapshotRoot = snapshotRoot;
    this.encryptionKey = crypto.createHash('sha256').update(secretKey).digest();
  }

  private encryptPayload(plaintext: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return JSON.stringify({
      iv: iv.toString('hex'),
      tag: authTag.toString('hex'),
      data: encrypted.toString('hex'),
    });
  }

  private decryptPayload(raw: string): string {
    const parsed = JSON.parse(raw) as { iv: string; tag: string; data: string };
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      this.encryptionKey,
      Buffer.from(parsed.iv, 'hex')
    );
    decipher.setAuthTag(Buffer.from(parsed.tag, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(parsed.data, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }

  /** Creates an encrypted snapshot of a healthy auth state JSON object. */
  public createSnapshot(sessionId: string, authState: Record<string, unknown>): SessionSnapshotMetadata {
    fs.mkdirSync(this.snapshotRoot, { recursive: true });
    const serialized = JSON.stringify(authState);
    const checksum = crypto.createHash('sha256').update(serialized).digest('hex');
    const encrypted = this.encryptPayload(serialized);
    const stamp = Date.now();
    const snapshotPath = path.join(this.snapshotRoot, `${sessionId}.${stamp}.enc.json`);
    fs.writeFileSync(snapshotPath, encrypted, 'utf8');
    this.pruneOldSnapshots(sessionId);

    return {
      sessionId,
      snapshotPath,
      createdAt: new Date(stamp).toISOString(),
      checksum,
    };
  }

  private pruneOldSnapshots(sessionId: string): void {
    if (!fs.existsSync(this.snapshotRoot)) return;
    const files = fs
      .readdirSync(this.snapshotRoot)
      .filter((f: any) => f.startsWith(`${sessionId}.`) && f.endsWith('.enc.json'))
      .sort()
      .reverse();

    for (const stale of files.slice(MAX_ROLLING_SNAPSHOTS)) {
      try {
        fs.unlinkSync(path.join(this.snapshotRoot, stale));
      } catch {
        // ignore prune errors
      }
    }
  }

  /** Attempts automatic recovery from the latest valid encrypted snapshot. */
  public recoverLatestSnapshot(sessionId: string): Record<string, unknown> | null {
    if (!fs.existsSync(this.snapshotRoot)) return null;
    const files = fs
      .readdirSync(this.snapshotRoot)
      .filter((f: any) => f.startsWith(`${sessionId}.`) && f.endsWith('.enc.json'))
      .sort()
      .reverse();

    for (const file of files) {
      try {
        const raw = fs.readFileSync(path.join(this.snapshotRoot, file), 'utf8');
        const decrypted = this.decryptPayload(raw);
        return JSON.parse(decrypted) as Record<string, unknown>;
      } catch {
        // try older snapshot if this one is corrupted
      }
    }
    return null;
  }

  /** Emits an urgent alert when a WhatsApp session disconnects with `loggedOut`. */
  public handleDisconnectReason(sessionId: string, reason: string): boolean {
    if (reason === 'loggedOut') {
      emitLogOutput(
        'ERROR',
        'WhatsApp Engine',
        `URGENT: WhatsApp session ${sessionId} loggedOut — re-pairing required`,
        { sessionId, reason, urgent: true }
      );
      return true;
    }
    return false;
  }

  /** Starts the rolling 6-hour snapshot scheduler. */
  public startRollingSchedule(provider: () => Array<{ sessionId: string; authState: Record<string, unknown> }>): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      for (const item of provider()) {
        this.createSnapshot(item.sessionId, item.authState);
      }
    }, SNAPSHOT_INTERVAL_MS);
  }

  public stopRollingSchedule(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
