import { describe, it, expect, vi } from 'vitest';
import { runPairedHunterRecoveryTick } from './pairedHunterRecoveryTick.js';

describe('pairedHunterRecoveryTick', () => {
  it('reconnects stalled PAIRED accounts up to maxBatchSize and reports errors without aborting', async () => {
    const connectAccount = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('timeout'));
    const onRecovered = vi.fn();
    const onError = vi.fn();

    const recovered = await runPairedHunterRecoveryTick({
      listAccounts: () => [
        { clientId: 'sim-01', isConnected: true, engineStatus: 'READY', sessionDirExists: true },
        { clientId: 'sim-02', isConnected: false, engineStatus: 'DISCONNECTED', sessionDirExists: true },
        { clientId: 'sim-03', isConnected: false, engineStatus: 'OFFLINE', sessionDirExists: true },
        { clientId: 'sim-04', isConnected: false, engineStatus: 'OFFLINE', sessionDirExists: true },
      ],
      connectAccount,
      maxBatchSize: 2,
      onRecovered,
      onError,
    });

    expect(connectAccount).toHaveBeenCalledTimes(2);
    expect(connectAccount).toHaveBeenNthCalledWith(1, 'sim-02');
    expect(connectAccount).toHaveBeenNthCalledWith(2, 'sim-03');
    expect(recovered).toEqual(['sim-02']);
    expect(onRecovered).toHaveBeenCalledWith('sim-02');
    expect(onError).toHaveBeenCalledTimes(1);
  });
});
