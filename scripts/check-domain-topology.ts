// scripts/check-domain-topology.ts (< 350 lines | AEG-042 & AEG-046)
import fs from 'node:fs';
import path from 'node:path';

const REQUIRED_SLOTS = [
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
  'index.ts',
] as const;

export function auditDomainTopology(domainsRoot: string): {
  readonly domains: number;
  readonly report: Record<string, readonly string[]>;
} {
  if (!fs.existsSync(domainsRoot)) {
    return { domains: 0, report: {} };
  }
  const entries = fs.readdirSync(domainsRoot, { withFileTypes: true }).filter((d) => d.isDirectory());
  const report: Record<string, readonly string[]> = {};
  for (const dir of entries) {
    const files = fs.readdirSync(path.join(domainsRoot, dir.name));
    const missing = REQUIRED_SLOTS.filter((slot) => !files.some((f) => f.endsWith(slot)));
    report[dir.name] = missing;
  }
  return { domains: entries.length, report };
}
