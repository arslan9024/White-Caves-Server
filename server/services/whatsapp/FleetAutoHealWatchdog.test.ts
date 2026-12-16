import { describe, it, expect, vi } from 'vitest';
import { FleetAutoHealWatchdog } from './FleetAutoHealWatchdog.js';

describe('FleetAutoHealWatchdog.probeFleetWithMutex', () => {
  it('enforces single-flight mutex when called concurrently', async () => {
    let resolveProbe!: (val: boolean) => void;
    const probeSimHeartbeat = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveProbe = resolve;
        }),
    );

    const watchdog = new FleetAutoHealWatchdog({
      sessionsRoot: '/tmp/sessions',
      backupsRoot: '/tmp/backups',
      getFleetEntries: () => [{ simId: '971501234567', role: 'MASTER', isPrimary: true, status: 'READY' }],
      reconnectSim: vi.fn(),
      probeSimHeartbeat,
    });

    const p1 = watchdog.probeFleetWithMutex();
    const p2 = watchdog.probeFleetWithMutex();

    expect(probeSimHeartbeat).toHaveBeenCalledTimes(1);
    resolveProbe(true);
    await Promise.all([p1, p2]);
  });

  it('escalates only after 2 consecutive failed probes (2-strike rule)', async () => {
    const onSimStaleHeartbeat = vi.fn();
    const watchdog = new FleetAutoHealWatchdog({
      sessionsRoot: '/tmp/sessions',
      backupsRoot: '/tmp/backups',
      getFleetEntries: () => [{ simId: '971501234567', role: 'WORKER', isPrimary: false, status: 'READY' }],
      reconnectSim: vi.fn(),
      probeSimHeartbeat: vi.fn().mockResolvedValue(false),
      onSimStaleHeartbeat,
    });

    await watchdog.probeFleetWithMutex();
    expect(onSimStaleHeartbeat).not.toHaveBeenCalled();

    await watchdog.probeFleetWithMutex();
    expect(onSimStaleHeartbeat).toHaveBeenCalledTimes(1);
    expect(onSimStaleHeartbeat).toHaveBeenCalledWith('971501234567');
  });
});
