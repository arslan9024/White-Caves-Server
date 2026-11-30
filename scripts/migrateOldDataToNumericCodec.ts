/**
 * Idempotent Legacy Data Migration CLI (AEG-043)
 * Usage:
 *   npm run db:migrate:numeric-codec -- --dry-run
 *   npm run db:migrate:numeric-codec -- --execute
 */

import fs from 'node:fs';
import path from 'node:path';
import { prisma } from '../server/database.js';
import {
  encodePropertyStatus,
  encodeProjectCluster,
  encodeLayout,
  encodeView,
  normalizePhoneE164,
} from '../server/shared/codecs/akoyaPmsCodec.fp.js';

interface MigrationSummary {
  mode: 'DRY_RUN' | 'EXECUTE';
  totalPropertiesScanned: number;
  alreadyMigrated: number;
  migratedCount: number;
  landlordsDeduplicated: number;
  codesEncoded: number;
  unmappedWarnings: Array<{ propertyId: string; field: string; rawValue: string }>;
  snapshotPath: string;
}

async function main() {
  const args = process.argv.slice(2);
  const isExecute = args.includes('--execute');
  const mode: 'DRY_RUN' | 'EXECUTE' = isExecute ? 'EXECUTE' : 'DRY_RUN';

  const backupDir = path.resolve(process.cwd(), '.master-markdown-backup');
  fs.mkdirSync(backupDir, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const snapshotPath = path.join(backupDir, `db-pre-codec-migration-${timestamp}.json`);

  const properties = await prisma.property.findMany();
  const landlords = await prisma.landlordProfile.findMany();
  fs.writeFileSync(
    snapshotPath,
    JSON.stringify({ timestamp, propertyCount: properties.length, landlordCount: landlords.length, properties, landlords }, null, 2)
  );

  const summary: MigrationSummary = {
    mode,
    totalPropertiesScanned: properties.length,
    alreadyMigrated: 0,
    migratedCount: 0,
    landlordsDeduplicated: 0,
    codesEncoded: 0,
    unmappedWarnings: [],
    snapshotPath,
  };

  const seenPhones = new Set<string>();

  for (const prop of properties) {
    if ((prop.schemaCodecVersion ?? 0) >= 1) {
      summary.alreadyMigrated++;
      continue;
    }

    const statusCode = encodePropertyStatus(prop.status);
    const projectCode = encodeProjectCluster(prop.subCommunity ?? prop.cluster ?? prop.community);
    const layoutCode = encodeLayout(prop.floorPlan ?? prop.type);
    const viewCode = encodeView(prop.viewCode ?? 0);

    if (statusCode === 0 && prop.status) {
      summary.unmappedWarnings.push({ propertyId: prop.id, field: 'status', rawValue: String(prop.status) });
    }
    if (projectCode === 0 && (prop.subCommunity || prop.cluster)) {
      summary.unmappedWarnings.push({
        propertyId: prop.id,
        field: 'project',
        rawValue: String(prop.subCommunity ?? prop.cluster),
      });
    }
    if (layoutCode === 0 && prop.floorPlan) {
      summary.unmappedWarnings.push({ propertyId: prop.id, field: 'layout', rawValue: String(prop.floorPlan) });
    }

    summary.codesEncoded += 4;

    const rawPhone = (prop as Record<string, unknown>).ownerPhone as string | undefined;
    const normalizedPhone = normalizePhoneE164(rawPhone);
    if (normalizedPhone && !seenPhones.has(normalizedPhone)) {
      seenPhones.add(normalizedPhone);
      summary.landlordsDeduplicated++;
    }

    if (isExecute) {
      await prisma.property.update({
        where: { id: prop.id },
        data: {
          statusCode,
          projectCode,
          layoutCode,
          viewCode,
          schemaCodecVersion: 1,
        },
      });
    }

    summary.migratedCount++;
  }

  if (summary.unmappedWarnings.length > 0) {
    const reportPath = path.join(backupDir, `unmapped-values-report-${timestamp}.json`);
    fs.writeFileSync(reportPath, JSON.stringify(summary.unmappedWarnings, null, 2));
  }

  console.log('=== AEG-043 Numeric Codec Migration Summary ===');
  console.log(JSON.stringify(summary, null, 2));
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
