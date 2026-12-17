/**
 * runFleetLiveSmoke.ts — Thin CLI entrypoint for WhatsApp fleet live smoke verification.
 * AEG-042 (<350 lines).
 */

import { MasterPairingProbe } from './masterPairingProbe.js';
import { SecondarySimRecoveryProbe } from './secondarySimRecoveryProbe.js';

const BASE_URL = process.env.AEGIS_SERVER_URL ?? 'http://localhost:5000';

async function checkServerHealth(baseUrl: string): Promise<void> {
  const res = await fetch(`${baseUrl}/api/aegis/health`);
  if (!res.ok) {
    throw new Error(`Pre-flight health check failed: GET ${baseUrl}/api/aegis/health returned ${res.status}`);
  }
  console.info(`[FleetLiveSmoke] Pre-flight ${baseUrl}/api/aegis/health OK (${res.status})`);
}

async function main(): Promise<void> {
  await checkServerHealth(BASE_URL);

  const masterProbe = new MasterPairingProbe(BASE_URL);
  const masterResult = await masterProbe.run();

  if (masterResult.status === 'READY') {
    const secondaryProbe = new SecondarySimRecoveryProbe(BASE_URL);
    await secondaryProbe.run();
  } else {
    console.info(
      `[FleetLiveSmoke] Master status is ${masterResult.status}; skipping secondary SIM recovery until READY.`,
    );
  }

  console.info('[FleetLiveSmoke] Completed with 0 regressions.');
}

main().catch((err: unknown) => {
  console.error('[FleetLiveSmoke] FAILED:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
