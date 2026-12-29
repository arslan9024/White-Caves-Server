import { describe, expect, it } from 'vitest';
import {
  calculateActionXp,
  evaluateCompetitiveRankSwap,
  evaluateXpPromotionOrDemotion,
} from './xpPromotionGate.fp.js';

describe('xpPromotionGate.fp', () => {
  it('awards canonical XP for verified actions including +500 statutory gate', () => {
    expect(calculateActionXp('STATUTORY_DLD_EJARI_GATE')).toBe(500);
    expect(calculateActionXp('DEAL_COMPLETED')).toBe(1000);
    expect(calculateActionXp('TMS_TASK_COMPLETED', 2)).toBe(200);
  });

  it('blocks promotion if entry gate is not cleared', () => {
    const res = evaluateXpPromotionOrDemotion({
      track: 'FRESHER',
      entryGateCleared: false,
      currentLevel: 'AGENT_SPECIALIST',
      currentXp: 5000,
      demotionFloorXp: 100,
    });
    expect(res.ok).toBe(false);
    expect(res.status).toBe('ENTRY_GATE_LOCKED');
    expect(res.data?.decision).toBe('LOCKED');
  });

  it('flags promotion when entry gate is cleared and XP >= threshold', () => {
    const res = evaluateXpPromotionOrDemotion({
      track: 'EXPERIENCED',
      entryGateCleared: true,
      currentLevel: 'AGENT_SPECIALIST',
      currentXp: 2500,
      demotionFloorXp: 100,
    });
    expect(res.ok).toBe(true);
    expect(res.status).toBe('PROMOTION_ELIGIBLE');
    expect(res.data?.decision).toBe('PROMOTE');
  });

  it('flags demotion when XP <= demotionFloorXp', () => {
    const res = evaluateXpPromotionOrDemotion({
      track: 'EXPERIENCED',
      entryGateCleared: true,
      currentLevel: 'TEAM_LEADER',
      currentXp: 0,
      demotionFloorXp: 100,
    });
    expect(res.ok).toBe(false);
    expect(res.status).toBe('DEMOTION_FLAGGED');
    expect(res.data?.decision).toBe('DEMOTE');
  });

  it('triggers competitive rank swap when challenger overtakes incumbent XP', () => {
    const swap = evaluateCompetitiveRankSwap({
      challengerId: 'EMP-2',
      challengerXp: 3200,
      challengerGateCleared: true,
      incumbentId: 'EMP-1',
      incumbentXp: 2800,
    });
    expect(swap.ok).toBe(true);
    expect(swap.status).toBe('RANK_SWAP_TRIGGERED');
    expect(swap.data?.swapTriggered).toBe(true);
    expect(swap.data?.newHigherSeatHolderId).toBe('EMP-2');
    expect(swap.data?.newLowerSeatHolderId).toBe('EMP-1');
  });

  it('evaluates AI employees uniformly under the same XP promotion rules', () => {
    const aiRes = evaluateXpPromotionOrDemotion({
      actorType: 'AI',
      track: 'EXPERIENCED',
      entryGateCleared: true,
      currentLevel: 'SUPERVISOR',
      currentXp: 12000,
      demotionFloorXp: 500,
    });
    expect(aiRes.ok).toBe(true);
    expect(aiRes.data?.actorType).toBe('AI');
    expect(aiRes.data?.decision).toBe('PROMOTE');
  });
});
