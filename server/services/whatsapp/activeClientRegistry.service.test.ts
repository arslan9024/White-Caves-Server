import { afterEach, describe, expect, it } from 'vitest';
import { activeClientRegistry } from './activeClientRegistry.service';
import { FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_SESSION_ID } from './fleet.constants.js';

describe('activeClientRegistry', () => {
  afterEach(() => {
    activeClientRegistry.clear();
  });

  it('blocks duplicate Client registration for the same canonicalSimKey', () => {
    const clientA = { id: 'A' };
    const clientB = { id: 'B' };

    activeClientRegistry.register('0505760056', clientA, 'initializing', FLEET_MASTER_PHONE_DIGITS);
    expect(() =>
      activeClientRegistry.register(FLEET_MASTER_SESSION_ID, clientB, 'initializing', FLEET_MASTER_PHONE_DIGITS),
    ).toThrow(/Duplicate WhatsApp Client blocked/);
  });

  it('coalesces concurrent boot calls onto one single execution', async () => {
    let bootCount = 0;
    const factory = async () => {
      bootCount += 1;
      await new Promise((r) => setTimeout(r, 20));
      return { client: 'single-instance' };
    };

    const [res1, res2] = await Promise.all([
      activeClientRegistry.coalesceBoot(FLEET_MASTER_SESSION_ID, factory, FLEET_MASTER_PHONE_DIGITS),
      activeClientRegistry.coalesceBoot(FLEET_MASTER_PHONE_DIGITS, factory, FLEET_MASTER_PHONE_DIGITS),
    ]);

    expect(bootCount).toBe(1);
    expect(res1).toBe(res2);
  });
});
