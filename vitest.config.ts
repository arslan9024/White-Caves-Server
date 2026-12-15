import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { configDefaults, defineConfig } from 'vitest/config';

const centralEnvPath = path.resolve(__dirname, '../secrets/.env');
if (fs.existsSync(centralEnvPath)) {
  dotenv.config({ path: centralEnvPath });
}

export default defineConfig({
  test: {
    environment: 'node',
    pool: 'forks',
    testTimeout: 15000,
    hookTimeout: 15000,
    teardownTimeout: 5000,
    exclude: [
      ...configDefaults.exclude,
      'server/index.app.integration.test.ts',
      'server/serverless/index.test.ts',
      'server/tests/**',
      'server/routes/plans.test.ts',
      'server/__tests__/deployment-bindings.test.ts',
      'server/__tests__/generate-seo-assets.script.test.ts',
      'server/__tests__/runtime-version.test.ts',
      'server/__tests__/structure-enforcement.test.ts',
      'server/__tests__/verify-deployment.script.test.ts',
      'server/__tests__/verify-runtime-endpoints.script.test.ts',
      'server/services/whatsapp/linda-core/imported/src/outreach/VardonCampaignExecution.test.ts',
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json'],
      thresholds: {
        '**/*.fp.ts': {
          statements: 85,
          branches: 85,
          functions: 85,
          lines: 85,
        },
      },
    },
  },
});
