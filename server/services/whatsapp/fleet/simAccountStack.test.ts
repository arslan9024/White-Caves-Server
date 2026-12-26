import { describe, expect, it } from 'vitest';
import { SimAccountStack } from './simAccountStack.class.js';
import { FLEET_MASTER_PHONE_DIGITS } from '../fleet.constants.js';

describe('SimAccountStack', () => {
  it('pins SOVEREIGN_MASTER at position 1 and never pops it', () => {
    const stack = new SimAccountStack();
    stack.push({
      accountKey: '971589969886',
      maskedPhone: '***9886',
      displayName: 'Hunter 1',
      roleTier: 'HUNTER',
      status: 'READY',
      isPinnedMaster: false,
    });
    stack.push({
      accountKey: FLEET_MASTER_PHONE_DIGITS,
      maskedPhone: '***0056',
      displayName: 'Primary Master Closer — Arslan Malik (MD)',
      roleTier: 'SOVEREIGN_MASTER',
      status: 'READY',
      isPinnedMaster: true,
    });

    expect(stack.getMaster()?.maskedPhone).toBe('***0056');
    expect(stack.toArray().map((s) => `${s.stackPosition}:${s.maskedPhone}`)).toEqual([
      '1:***0056',
      '2:***9886',
    ]);

    expect(stack.pop()?.maskedPhone).toBe('***9886');
    expect(stack.pop()).toBeUndefined(); // Master is protected and cannot be popped
    expect(stack.size()).toBe(1);
  });

  it('deduplicates accounts by canonical phone key and selects top READY LIFO', () => {
    const stack = new SimAccountStack();
    stack.push({
      accountKey: FLEET_MASTER_PHONE_DIGITS,
      maskedPhone: '***0056',
      displayName: 'Master',
      roleTier: 'SOVEREIGN_MASTER',
      status: 'READY',
      isPinnedMaster: true,
    });
    stack.push({
      accountKey: '971589969886',
      maskedPhone: '***9886',
      displayName: 'Hunter A',
      roleTier: 'HUNTER',
      status: 'READY',
      isPinnedMaster: false,
    });
    stack.push({
      accountKey: '971589969886',
      maskedPhone: '***9886',
      displayName: 'Hunter A Updated',
      roleTier: 'HUNTER',
      status: 'DISCONNECTED',
      isPinnedMaster: false,
    });

    expect(stack.size()).toBe(2); // No duplicate ***9886
    expect(stack.peekTopReady(true)?.maskedPhone).toBe('***0056');
    expect(stack.peekTopReady(false)).toBeUndefined();
  });
});
