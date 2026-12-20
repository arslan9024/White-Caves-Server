/**
 * simAccountStack.class.ts — LIFO Stack data structure for WhatsApp SIM accounts.
 * Eliminates confusing zero-based `sim-0`/`sim-1` aliases by keying every account
 * by its canonical phone number, with SOVEREIGN_MASTER permanently pinned at the base.
 * AEG-042 (OOP class slice, <350 lines) | AEG-043-P (masked phone identity)
 */

import type {
  SimAccountNode,
  SimAccountStackEntry,
} from './simAccountStack.types.js';

export class SimAccountStack {
  private readonly items: SimAccountNode[] = [];

  /**
   * Pushes a SIM account onto the stack.
   * - SOVEREIGN_MASTER is always pinned at index 0 (bottom of stack).
   * - If an account with the same `accountKey` already exists, it is updated in place (no duplicates).
   */
  public push(account: SimAccountNode): SimAccountStackEntry {
    const existingIdx = this.items.findIndex((a) => a.accountKey === account.accountKey);
    if (existingIdx !== -1) {
      this.items[existingIdx] = { ...account };
      return { ...this.items[existingIdx], stackPosition: existingIdx + 1 };
    }

    if (account.isPinnedMaster || account.roleTier === 'SOVEREIGN_MASTER') {
      const pinned: SimAccountNode = { ...account, isPinnedMaster: true };
      this.items.unshift(pinned);
      return { ...pinned, stackPosition: 1 };
    }

    this.items.push({ ...account });
    return { ...account, stackPosition: this.items.length };
  }

  /**
   * Pops the top non-master SIM account from the stack (LIFO).
   * Never pops a pinned SOVEREIGN_MASTER account.
   */
  public pop(): SimAccountNode | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[this.items.length - 1];
    if (top.isPinnedMaster || top.roleTier === 'SOVEREIGN_MASTER') {
      return undefined;
    }
    return this.items.pop();
  }

  /** Returns the top SIM account without removing it. */
  public peek(): SimAccountNode | undefined {
    return this.items.length > 0 ? { ...this.items[this.items.length - 1] } : undefined;
  }

  /**
   * Walks the stack top-to-bottom (LIFO) to find the top READY SIM account.
   * Skips UNDER_REVIEW and DISCONNECTED accounts automatically.
   */
  public peekTopReady(allowMasterFallback = true): SimAccountNode | undefined {
    for (let i = this.items.length - 1; i >= 0; i -= 1) {
      const candidate = this.items[i];
      if (candidate.status !== 'READY') continue;
      if (!allowMasterFallback && candidate.isPinnedMaster) continue;
      return { ...candidate };
    }
    return undefined;
  }

  /** Returns the pinned SOVEREIGN_MASTER account if present. */
  public getMaster(): SimAccountNode | undefined {
    const master = this.items.find((a) => a.isPinnedMaster || a.roleTier === 'SOVEREIGN_MASTER');
    return master ? { ...master } : undefined;
  }

  /** Returns a 1-based snapshot of the stack from bottom (Master = 1) to top (N). */
  public toArray(): readonly SimAccountStackEntry[] {
    return this.items.map((item, idx) => ({
      ...item,
      stackPosition: idx + 1,
    }));
  }

  public size(): number {
    return this.items.length;
  }

  public isEmpty(): boolean {
    return this.items.length === 0;
  }
}
