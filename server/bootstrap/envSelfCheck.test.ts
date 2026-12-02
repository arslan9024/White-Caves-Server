import { describe, it, expect } from 'vitest';
import { checkRequiredEnvKeys } from './envSelfCheck.js';

describe('envSelfCheck — Startup secrets/.env Validation', () => {
  it('returns ok=true when all required keys are present', () => {
    const res = checkRequiredEnvKeys({ DATABASE_URL: 'postgresql://localhost/db', JWT_SECRET: 'secret' });
    expect(res).toEqual({ ok: true, missing: [] });
  });

  it('warns and reports missing keys when secrets/.env is incomplete', () => {
    const res = checkRequiredEnvKeys({ DATABASE_URL: '' });
    expect(res.ok).toBe(false);
    expect(res.missing).toContain('DATABASE_URL');
    expect(res.missing).toContain('JWT_SECRET');
  });
});
