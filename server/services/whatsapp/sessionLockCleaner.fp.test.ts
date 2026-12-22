import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  isStaleLockFile,
  findStaleLockFiles,
  cleanStaleSessionLocks,
} from './sessionLockCleaner.service.js';

describe('sessionLockCleaner.service', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-lock-test-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('identifies stale lock filenames', () => {
    expect(isStaleLockFile('SingletonLock')).toBe(true);
    expect(isStaleLockFile('/tmp/session/SingletonCookie')).toBe(true);
    expect(isStaleLockFile('data.json')).toBe(false);
  });

  it('finds and cleans stale lock files without touching other files', () => {
    const lockPath = path.join(tmpDir, 'SingletonLock');
    const keepPath = path.join(tmpDir, 'session.json');
    fs.writeFileSync(lockPath, '12345');
    fs.writeFileSync(keepPath, '{}');

    expect(findStaleLockFiles(tmpDir)).toEqual([lockPath]);

    const result = cleanStaleSessionLocks(tmpDir);
    expect(result.cleaned).toEqual([lockPath]);
    expect(result.errors).toEqual([]);
    expect(fs.existsSync(lockPath)).toBe(false);
    expect(fs.existsSync(keepPath)).toBe(true);
  });
});
