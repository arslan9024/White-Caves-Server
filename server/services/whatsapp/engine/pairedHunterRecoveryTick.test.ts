import { describe, it, expect, vi } from 'vitest';
import { FLEET_MASTER_PHONE_DIGITS } from '../fleet.constants.js';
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
        { clientId: FLEET_MASTER_PHONE_DIGITS, isConnected: true, engineStatus: 'READY', sessionDirExists: true },
        { clientId: '971505110636', isConnected: false, engineStatus: 'DISCONNECTED', sessionDirExists: true },
        { clientId: '971563616136', isConnected: false, engineStatus: 'OFFLINE', sessionDirExists: true },
        { clientId: '971589969886', isConnected: false, engineStatus: 'OFFLINE', sessionDirExists: true },
      ],
      connectAccount,
      maxBatchSize: 2,
      onRecovered,
      onError,
    });

    expect(connectAccount).toHaveBeenCalledTimes(2);
    expect(connectAccount).toHaveBeenNthCalledWith(1, '971505110636');
    expect(connectAccount).toHaveBeenNthCalledWith(2, '971563616136');
    expect(recovered).toEqual(['971505110636']);
    expect(onRecovered).toHaveBeenCalledWith('971505110636');
    expect(onError).toHaveBeenCalledTimes(1);
  });
});
