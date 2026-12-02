export const STATUTORY_GATE_XP = 500;

export function applyStatutoryGateMerit(
  currentXp: number,
  currentSplitPct: number,
): { newXp: number; newSplitPct: number; xpAwarded: number } {
  const newXp = currentXp + STATUTORY_GATE_XP;
  const newSplitPct = currentSplitPct < 70 && newXp >= 500 ? 70 : currentSplitPct;
  return { newXp, newSplitPct, xpAwarded: STATUTORY_GATE_XP };
}
