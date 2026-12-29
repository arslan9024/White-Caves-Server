/**
 * fleetDiscovery.service.ts — Pure disk session discovery & Master-first boot ordering.
 * Scans `.wwebjs_auth/session-*` (ignoring `.retired` folders) and sorts
 * deterministically so `session-master` / Sovereign Master always boots first.
 * AEG-042 (<350 lines) | AEG-046 (pure *.fp.ts)
 */

import fs from 'node:fs';
import path from 'node:path';
import { isSovereignMasterPhone } from './fleet/fleetCanonicalIndex.fp.js';

export interface DiscoveredDiskSession {
  phoneDigits: string;
  sessionDirName: string;
  fullPath: string;
  isMaster: boolean;
}

export function discoverDiskSessions(sessionsRoot: string): DiscoveredDiskSession[] {
  if (!sessionsRoot || !fs.existsSync(sessionsRoot)) {
    return [];
  }

  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(sessionsRoot, { withFileTypes: true });
  } catch {
    return [];
  }

  const discovered: DiscoveredDiskSession[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith('.retired')) continue;
    if (!entry.name.startsWith('session-')) continue;

    const phoneDigits = entry.name.slice('session-'.length);
    if (!phoneDigits) continue;

    discovered.push({
      phoneDigits,
      sessionDirName: entry.name,
      fullPath: path.join(sessionsRoot, entry.name),
      isMaster: phoneDigits.toLowerCase() === 'master' || isSovereignMasterPhone(phoneDigits),
    });
  }

  return discovered.sort((a, b) => {
    if (a.isMaster && !b.isMaster) return -1;
    if (!a.isMaster && b.isMaster) return 1;
    return a.phoneDigits.localeCompare(b.phoneDigits);
  });
}
