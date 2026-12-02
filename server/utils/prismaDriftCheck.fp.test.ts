import { describe, it, expect } from 'vitest';
import { parsePrismaMigrateStatus } from './prismaDriftCheck.fp';

describe('parsePrismaMigrateStatus', () => {
  it('reports inSync when database schema is up to date', () => {
    const output = `
Environment variables loaded from .env
Prisma schema loaded from prisma/schema.prisma
Datasource "db": PostgreSQL database "whitecaves"

Database schema is up to date!
`;
    const report = parsePrismaMigrateStatus(output);
    expect(report.inSync).toBe(true);
    expect(report.hasDrift).toBe(false);
    expect(report.hasFailedMigrations).toBe(false);
    expect(report.pendingMigrations).toEqual([]);
    expect(report.failedMigrations).toEqual([]);
    expect(report.summary).toBe('Database schema is up to date');
  });

  it('extracts pending migrations when unapplied migrations exist', () => {
    const output = `
Following migration(s) have not yet been applied:
20261201120000_add_ejari_idempotency
20261202093000_add_supervisor_chain

To apply them, run prisma migrate deploy.
`;
    const report = parsePrismaMigrateStatus(output);
    expect(report.inSync).toBe(false);
    expect(report.hasDrift).toBe(false);
    expect(report.pendingMigrations).toEqual([
      '20261201120000_add_ejari_idempotency',
      '20261202093000_add_supervisor_chain',
    ]);
    expect(report.summary).toContain('2 pending migration(s)');
  });

  it('detects schema drift', () => {
    const output = `
Drift detected: Your database schema is not in sync with your migration history.
`;
    const report = parsePrismaMigrateStatus(output);
    expect(report.inSync).toBe(false);
    expect(report.hasDrift).toBe(true);
    expect(report.summary).toContain('Schema drift detected');
  });

  it('detects failed migrations', () => {
    const output = `
Following migration failed:
20261130080000_broken_index
`;
    const report = parsePrismaMigrateStatus(output);
    expect(report.inSync).toBe(false);
    expect(report.hasFailedMigrations).toBe(true);
    expect(report.failedMigrations).toEqual(['20261130080000_broken_index']);
  });

  it('handles empty output safely', () => {
    const report = parsePrismaMigrateStatus('   ');
    expect(report.inSync).toBe(false);
    expect(report.summary).toBe('Empty prisma migrate status output');
  });
});
