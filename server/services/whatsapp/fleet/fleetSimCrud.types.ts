// fleetSimCrud.types.ts — Types for FleetSimCrudService (12-Way AEG-042)
import type { PoolAccountConfig } from '../lindaPoolAccountsConfig.js';

export interface FleetCrudResult<T = PoolAccountConfig> {
  ok: boolean;
  statusCode: number;
  data?: T;
  teardownPerformed?: boolean;
  error?: string;
  code?: string;
}

export interface FleetCrudPathOptions {
  authRoot?: string;
  backupsRoot?: string;
  configPath?: string;
}
