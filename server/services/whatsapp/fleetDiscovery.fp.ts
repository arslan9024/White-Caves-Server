/**
 * fleetDiscovery.fp.ts — Pure disk session discovery & Master-first boot ordering.
 * Scans `.wwebjs_auth/session-*` (ignoring `.retired` folders) and sorts
 * deterministically so `session-master` (`simId = "master"`) always boots first.
 * AEG-042 (<350 lines) | AEG-046 (pure *.fp.ts)
 */

import fs from 'node:fs';
import path from 'node:path';

export interface DiscoveredDiskSession {
  simId: string;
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

    const simId = entry.name.slice('session-'.length);
    if (!simId) continue;

    discovered.push({
      simId,
      sessionDirName: entry.name,
      fullPath: path.join(sessionsRoot, entry.name),
      isMaster: simId.toLowerCase() === 'master',
    });
  }

  return discovered.sort((a, b) => {
    if (a.isMaster && !b.isMaster) return -1;
    if (!a.isMaster && b.isMaster) return 1;
    return a.simId.localeCompare(b.simId);
  });
}
