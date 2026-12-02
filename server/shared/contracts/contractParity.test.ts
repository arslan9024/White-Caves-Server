import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const REPOS = ['White-Caves-Server', 'White-Caves-Frontend', 'White-Caves-Web'] as const;

describe('Cross-Repo Contract Parity (openapi.json & akoyaPmsCodec.fp.ts)', () => {
  it('keeps shared/contracts/openapi.json identical across Server, Frontend, and Web', () => {
    const contents = REPOS.map((repo) =>
      fs.readFileSync(path.join(REPO_ROOT, repo, 'shared/contracts/openapi.json'), 'utf8')
    );
    expect(contents[0]).toBe(contents[1]);
    expect(contents[0]).toBe(contents[2]);
  });

  it('keeps shared/contracts/akoyaPmsCodec.fp.ts identical across Server, Frontend, and Web', () => {
    const contents = REPOS.map((repo) =>
      fs.readFileSync(path.join(REPO_ROOT, repo, 'shared/contracts/akoyaPmsCodec.fp.ts'), 'utf8')
    );
    expect(contents[0]).toBe(contents[1]);
    expect(contents[0]).toBe(contents[2]);
  });
});
