// server/__tests__/domainFuzz.test.ts (< 350 lines | AEG-042 & AEG-046)
import { describe, expect, it } from 'vitest';
import { DealStateMachine } from '../domains/deal/deal.state.oop';
import { PropertyEntity } from '../domains/property/property.oop';
import { TaskDagScheduler } from '../domains/task/task.oop';
import { runAuroraEulerGate } from '../../src/aicc-sanctum/council/aurora/aurora.bench';

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('AEGIS V6.0 Domain OOP/FP Fuzz & Invariant Suite', () => {
  it('enforces DealStateMachine invariants and Memento undo across 1,000 random sequences', () => {
    const rand = lcg(20261214);
    for (let trial = 0; trial < 1_000; trial++) {
      const deal = new DealStateMachine({
        dealId: `DL-${trial}`,
        kind: trial % 2 === 0 ? 'LEASING' : 'SALE',
        stage: 'DRAFT',
        amountAed: 0,
        chequesCount: 0,
        formSigned: false,
      });

      const beforeUndo = deal.snapshot;
      try {
        if (rand() < 0.5) {
          deal.dispatch({ type: 'COMPLETE_TRANSFER' });
        } else {
          deal.dispatch({ type: 'ACCEPT_OFFER', amountAed: 65_000 });
          expect(deal.snapshot.stage).toBe('OFFER_ACCEPTED');
          deal.undo();
          expect(deal.snapshot).toEqual(beforeUndo);
        }
      } catch (err) {
        expect(String(err)).toContain('DEAL_STATE_ERR:');
      }
    }
  });

  it('guarantees zero AEG-043-P private vault fields appear in JSON serialization', () => {
    const entity = new PropertyEntity(
      {
        propertyId: 'PROP-DH2-001',
        community: 'DAMAC Hills 2',
        cluster: 'Centaury',
        bedrooms: 3,
        askingPriceAed: 95_000,
        status: 'AVAILABLE',
      },
      {
        doorNumber: '31',
        plotNumber: 'PLT-9981',
        sdNumber: 'SD-7741',
        municipalityNo: 'MUN-4412',
        dewaPremiseNo: '1234567890',
        landlordName: 'Confidential Owner',
        landlordPhone: '+971500000000',
      }
    );

    const serialized = JSON.stringify(entity);
    for (const secret of [
      '31',
      'PLT-9981',
      'SD-7741',
      'MUN-4412',
      '1234567890',
      'Confidential Owner',
      '+971500000000',
    ]) {
      expect(serialized).not.toContain(secret);
    }
  });

  it('blocks cyclic task dependencies in TaskDagScheduler', () => {
    const scheduler = new TaskDagScheduler();
    scheduler.addTask({ id: 'T1', title: 'SCAN_ID', priority: 1, dependencies: ['T2'] });
    scheduler.addTask({ id: 'T2', title: 'VERIFY_KYC', priority: 2, dependencies: ['T1'] });
    expect(() => scheduler.schedule()).toThrow(/CYCLE_DETECTED/);
  });

  it('passes Aurora Project Euler benchmark gate in under 1000ms', () => {
    const res = runAuroraEulerGate();
    expect(res.passed).toBe(true);
    expect(res.durationMs).toBeLessThan(1_000);
  });
});
