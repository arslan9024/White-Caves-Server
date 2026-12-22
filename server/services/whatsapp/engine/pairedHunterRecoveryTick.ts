import { planPairedRecovery, type PairedAccountSnapshot } from './pairedsessionRecovery.service.js';

export interface PairedHunterRecoveryDeps {
  listAccounts: () => PairedAccountSnapshot[];
  connectAccount: (clientId: string) => Promise<void>;
  maxBatchSize?: number;
  onRecovered?: (clientId: string) => void;
  onError?: (clientId: string, err: unknown) => void;
}

/**
 * Single-flight recovery tick for stalled PAIRED Hunter SIMs.
 * Uses planPairedRecovery to cap concurrent reconnects per tick.
 */
export async function runPairedHunterRecoveryTick(
  deps: PairedHunterRecoveryDeps
): Promise<string[]> {
  const batch = planPairedRecovery(deps.listAccounts(), deps.maxBatchSize ?? 2);
  const recovered: string[] = [];

  for (const clientId of batch) {
    try {
      await deps.connectAccount(clientId);
      recovered.push(clientId);
      deps.onRecovered?.(clientId);
    } catch (err) {
      deps.onError?.(clientId, err);
    }
  }

  return recovered;
}
