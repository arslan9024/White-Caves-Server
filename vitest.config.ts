import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { defineConfig } from 'vitest/config';

const centralEnvPath = path.resolve(__dirname, '../secrets/.env');
if (fs.existsSync(centralEnvPath)) {
  dotenv.config({ path: centralEnvPath });
}

export default defineConfig({
  test: {
    environment: 'node',
  },
});
