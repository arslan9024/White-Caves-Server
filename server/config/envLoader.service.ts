import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

export interface EnvLoaderResult {
  loadedFiles: string[];
  secretsDir: string;
}

export class EnvLoaderService {
  private readonly secretsDir: string;

  constructor(secretsDir?: string) {
    this.secretsDir = path.resolve(
      process.cwd(),
      secretsDir || process.env.WHITE_CAVES_SECRETS_DIR || '../secrets'
    );
  }

  public load(): EnvLoaderResult {
    const loadedFiles: string[] = [];
    const candidates = ['server.env', 'server-runtime.env', 'mongodb.env', 'database.env', '.env'];

    for (const file of candidates) {
      const fullPath = path.join(this.secretsDir, file);
      if (fs.existsSync(fullPath)) {
        dotenv.config({ path: fullPath, quiet: true });
        loadedFiles.push(fullPath);
      }
    }

    return { loadedFiles, secretsDir: this.secretsDir };
  }

  public validateRequired(keys: readonly string[] = ['MONGODB_URI', 'DEEPSEEK_API_KEY']): void {
    const isTest = process.env.NODE_ENV === 'test' || process.env.VITEST === 'true';
    if (isTest) return;

    const missing = keys.filter((key) => !process.env[key] || process.env[key]?.trim() === '');
    if (missing.length > 0) {
      throw new Error(
        `[EnvLoaderService] Missing required environment variable(s): ${missing.join(', ')}. ` +
        `Ensure they are set in ${path.join(this.secretsDir, 'server.env')} or process.env.`
      );
    }
  }
}

export const envLoaderService = new EnvLoaderService();
