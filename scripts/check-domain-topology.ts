// scripts/check-domain-topology.ts (< 350 lines | Enforces 12-File Standard + AEG-042)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const MAX_LINES = 350;
const REQUIRED_SUFFIXES = [
  '.types.ts',
  '.constants.ts',
  '.schema.ts',
  '.fp.ts',
  '.algo.fp.ts',
  '.oop.ts',
  '.repo.oop.ts',
  '.events.oop.ts',
  '.policy.fp.ts',
  '.controller.oop.ts',
  '.test.ts',
] as const;

const DOMAIN_ROOTS = ['server/domains', 'src/aicc-sanctum/council'];
const violations: string[] = [];

for (const root of DOMAIN_ROOTS) {
  let entries: string[];
  try {
    entries = readdirSync(root);
  } catch {
    continue;
  }

  for (const domainName of entries) {
    const domainDir = join(root, domainName);
    if (!statSync(domainDir).isDirectory()) continue;

    const files = readdirSync(domainDir);
    if (!files.includes('index.ts')) {
      violations.push(`[TOPOLOGY] ${domainDir} missing index.ts`);
    }

    for (const suffix of REQUIRED_SUFFIXES) {
      const expected = `${domainName}${suffix}`;
      if (!files.includes(expected)) {
        violations.push(`[TOPOLOGY] ${domainDir} missing ${expected}`);
      }
    }

    for (const file of files) {
      if (!file.endsWith('.ts') || file.endsWith('.test.ts')) continue;
      const fullPath = join(domainDir, file);
      const lineCount = readFileSync(fullPath, 'utf8').split(/\r?\n/).length;
      if (lineCount >= MAX_LINES) {
        violations.push(`[AEG-042] ${fullPath} has ${lineCount} lines (max ${MAX_LINES - 1})`);
      }
    }
  }
}

if (violations.length > 0) {
  console.error('❌ AEGIS 12-File Topology Audit Failed:\n' + violations.join('\n'));
  process.exit(1);
}

console.log('✅ AEGIS 12-File Topology & <350-line check passed.');
