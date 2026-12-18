// server/services/whatsapp/fleetBootLock.fp.ts (< 350 lines | AEG-042 & AEG-046)

export function isOrphanedSessionDir(dirName: string): boolean {
  const trimmed = dirName.trim();
  return trimmed.startsWith('session-session-') || trimmed.endsWith('.tmp');
}

export function filterOrphanedSessionDirs(entries: readonly string[]): readonly string[] {
  return entries.filter(isOrphanedSessionDir);
}
