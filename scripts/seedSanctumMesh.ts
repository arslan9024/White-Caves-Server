import dotenv from 'dotenv';
dotenv.config({ path: '../secrets/.env' });
import { PrismaClient } from '@prisma/client';
import {
  generateSanctumMeshSpecs,
  SANCTUM_TIER_COUNTS,
  type SanctumNodeSpec,
  type SanctumTierType,
} from '../server/services/sanctum/sanctumTreeMath.fp.js';

const prisma = new PrismaClient();
const BATCH_SIZE = 500;
const TIER_ORDER: SanctumTierType[] = ['ZOE', 'DIRECTOR', 'MANAGER', 'AMGR', 'SUPERVISOR'];

async function seedTier(
  specs: SanctumNodeSpec[],
  codeToId: Map<string, string>,
): Promise<void> {
  for (let i = 0; i < specs.length; i += BATCH_SIZE) {
    const chunk = specs.slice(i, i + BATCH_SIZE);
    await Promise.all(
      chunk.map(async (spec) => {
        const parentId = spec.parentCode ? (codeToId.get(spec.parentCode) ?? null) : null;
        const record = await prisma.sanctumAgentNode.upsert({
          where: { nodeCode: spec.nodeCode },
          update: {
            name: spec.name,
            tier: spec.tier,
            department: spec.department,
            boundTool: spec.boundTool,
            parentId,
          },
          create: {
            nodeCode: spec.nodeCode,
            name: spec.name,
            tier: spec.tier,
            department: spec.department,
            status: spec.status,
            boundTool: spec.boundTool,
            parentId,
          },
          select: { id: true, nodeCode: true },
        });
        codeToId.set(record.nodeCode, record.id);
      }),
    );
  }
}

async function main(): Promise<void> {
  const specs = generateSanctumMeshSpecs();
  if (specs.length !== SANCTUM_TIER_COUNTS.TOTAL) {
    throw new Error(`Expected ${SANCTUM_TIER_COUNTS.TOTAL} nodes, got ${specs.length}`);
  }

  const codeToId = new Map<string, string>();
  for (const tier of TIER_ORDER) {
    const tierSpecs = specs.filter((s) => s.tier === tier);
    console.log(`[SanctumSeed] Seeding ${tier}: ${tierSpecs.length} nodes...`);
    await seedTier(tierSpecs, codeToId);
  }

  console.log(`[SanctumSeed] Complete. Total nodes synced: ${codeToId.size}`);
}

main()
  .catch((err) => {
    console.error('[SanctumSeed] Failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
