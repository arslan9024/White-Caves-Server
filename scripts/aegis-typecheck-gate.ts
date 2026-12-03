import { execSync } from 'node:child_process';

function getStagedTsFiles(): string[] {
  try {
    const out = execSync('git diff --cached --name-only --diff-filter=ACMR', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    });
    return out
      .split(/\r?\n/)
      .map((f) => f.trim())
      .filter((f) => /\.(ts|tsx)$/.test(f));
  } catch {
    return [];
  }
}

function runGate(label: string, command: string): void {
  console.log(`[AEG-047] Running ${label}: ${command}`);
  execSync(command, { stdio: 'inherit' });
}

function main(): void {
  const isPreCommit = process.argv.includes('--pre-commit');
  const stagedTs = isPreCommit ? getStagedTsFiles() : [];

  if (isPreCommit && stagedTs.length === 0) {
    console.log('[AEG-047] No staged .ts/.tsx files; skipping typecheck gate.');
    return;
  }

  if (stagedTs.length > 0) {
    console.log(`[AEG-047] Staged TS/TSX files (${stagedTs.length}): ${stagedTs.slice(0, 5).join(', ')}${stagedTs.length > 5 ? '...' : ''}`);
  }

  runGate('TypeScript Typecheck', 'npm run typecheck');
  runGate('AEG-042 File Limits', 'npm run check:limits');
  console.log('[AEG-047] Typecheck & file-limit gate PASSED.');
}

main();
