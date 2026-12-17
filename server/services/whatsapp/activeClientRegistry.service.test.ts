import { afterEach, describe, expect, it } from 'vitest';
import { activeClientRegistry } from './activeClientRegistry.service';

describe('activeClientRegistry', () => {
  afterEach(() => {
    activeClientRegistry.clear();
  });

  it('blocks duplicate Client registration for the same canonicalSimKey', () => {
    const clientA = { id: 'A' };
    const clientB = { id: 'B' };

    activeClientRegistry.register('0505760056', clientA, 'initializing', '971505760056');
    expect(() =>
      activeClientRegistry.register('session-master', clientB, 'initializing', '971505760056'),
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
      activeClientRegistry.coalesceBoot('session-master', factory, '971505760056'),
      activeClientRegistry.coalesceBoot('971505760056', factory, '971505760056'),
    ]);

    expect(bootCount).toBe(1);
    expect(res1).toBe(res2);
  });
});
