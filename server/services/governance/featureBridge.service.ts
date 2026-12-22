/**
 * @file featureBridge.service.ts
 * @description File-system I/O service for AEG-112 One-Way Zoe -> AEGIS Feature Bridge JSONL queue.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  buildZoeFeatureTicket,
  resolveFeatureBridgeQueuePath,
} from './featureBridge.fp.js';
import type {
  FeatureTicketStatus,
  SubmitFeatureTicketInput,
  ZoeFeatureTicket,
} from './featureBridge.types.js';

export function readFeatureBridgeTickets(queuePath = resolveFeatureBridgeQueuePath()): readonly ZoeFeatureTicket[] {
  if (!fs.existsSync(queuePath)) return [];
  const tickets: ZoeFeatureTicket[] = [];
  for (const line of fs.readFileSync(queuePath, 'utf8').split(/\r?\n/).filter(Boolean)) {
    try {
      tickets.push(JSON.parse(line) as ZoeFeatureTicket);
    } catch (err) {
      throw new Error(
        `[AEG-112] Malformed featureBridgeQueue.jsonl entry: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  return tickets.reverse();
}

export function appendFeatureBridgeTicket(
  input: SubmitFeatureTicketInput,
  nowIso: string,
  queuePath = resolveFeatureBridgeQueuePath(),
): ZoeFeatureTicket {
  const ticket = buildZoeFeatureTicket(input, nowIso);
  fs.mkdirSync(path.dirname(queuePath), { recursive: true });
  fs.appendFileSync(queuePath, `${JSON.stringify(ticket)}\n`, 'utf8');
  return ticket;
}

export function updateFeatureBridgeTicketStatus(
  ticketId: string,
  nextStatus: FeatureTicketStatus,
  queuePath = resolveFeatureBridgeQueuePath(),
): ZoeFeatureTicket | null {
  if (!fs.existsSync(queuePath)) return null;
  const lines = fs.readFileSync(queuePath, 'utf8').split(/\r?\n/).filter(Boolean);
  let updated: ZoeFeatureTicket | null = null;
  const nextLines = lines.map((line) => {
    let parsed: ZoeFeatureTicket;
    try {
      parsed = JSON.parse(line) as ZoeFeatureTicket;
    } catch (err) {
      throw new Error(
        `[AEG-112] Malformed featureBridgeQueue.jsonl entry: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    if (parsed.id === ticketId) {
      updated = { ...parsed, status: nextStatus };
      return JSON.stringify(updated);
    }
    return line;
  });

  if (!updated) return null;
  fs.writeFileSync(queuePath, `${nextLines.join('\n')}\n`, 'utf8');
  return updated;
}
