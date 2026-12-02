/**
 * immutableAuditLog.service.ts — OOP service (AEG-046)
 * Append-only immutable AuditLog store for listing price edits, campaign launches,
 * and MD privacy unmask events.
 */

import crypto from 'crypto';
import {
  createImmutableAuditEntry,
  type ImmutableAuditAction,
  type ImmutableAuditEntry,
} from './immutableAuditLog.fp.js';

export class ImmutableAuditLogService {
  private readonly entries: ImmutableAuditEntry[] = [];

  public record(params: {
    action: ImmutableAuditAction;
    actorId: string;
    targetId: string;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
  }): ImmutableAuditEntry {
    const entry = createImmutableAuditEntry({
      id: crypto.randomUUID(),
      ...params,
    });
    this.entries.push(entry);
    return entry;
  }

  public listRecent(limit = 50): readonly ImmutableAuditEntry[] {
    return this.entries.slice(-limit).reverse();
  }
}

export const immutableAuditLogService = new ImmutableAuditLogService();
