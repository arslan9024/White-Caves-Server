/**
 * Pure Functional NID (Natural Intelligent Design) Signal Codecs (AEG-046)
 * Zero side effects, zero I/O, deterministic outputs.
 */

export type UrgencyTier = 'SURGE' | 'STEADY' | 'DORMANT';
export type MetabolicMode = 'GREEN_ABUNDANT' | 'AMBER_CONSERVE' | 'RED_PROTECTIVE';

export interface StigmergyInput {
  updatedAtMs: number;
  nowMs?: number;
  text?: string;
  humanTakeoverActive?: boolean;
  optedOut?: boolean;
  priorityBoost?: number;
}

export interface StigmergyResult {
  heat: number;
  tier: UrgencyTier;
  nextSpecialistRole: string;
  repelled: boolean;
}

export interface HomeostasisMetrics {
  apiErrorRate: number; // 0..1
  tokenBurnRatio: number; // 0..1 (tokenGovernor usage / budget)
  whatsappSocketsHealthy: boolean;
  nowMs?: number;
}

export interface HomeostasisResult {
  mode: MetabolicMode;
  dubaiHour: number;
  isBusinessHours: boolean;
  throttleFactor: number;
  reasons: string[];
}

export interface HebbianAgentStats {
  currentWeight?: number;
  conversions: number;
  totalHandled: number;
  accuracyScore?: number; // 0..1
}

const SURGE_KEYWORDS = [
  'viewing',
  'buy',
  'cash',
  'ready',
  'urgent',
  'deposit',
  'cheque',
  'ejari',
  'dld',
  'today',
];

function inferSpecialistRole(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes('ejari') || lower.includes('contract') || lower.includes('form ')) {
    return 'legal_contracts';
  }
  if (lower.includes('rent') || lower.includes('tenant') || lower.includes('cheque')) {
    return 'leasing_specialist';
  }
  if (lower.includes('sell') || lower.includes('landlord') || lower.includes('valuation')) {
    return 'landlord_acquisition';
  }
  if (lower.includes('buy') || lower.includes('villa') || lower.includes('off-plan')) {
    return 'sales_advisor';
  }
  return 'triage_concierge';
}

export function computeStigmergyScore(input: StigmergyInput): StigmergyResult {
  if (input.optedOut || input.humanTakeoverActive) {
    return {
      heat: 0,
      tier: 'DORMANT',
      nextSpecialistRole: input.humanTakeoverActive ? 'human_takeover' : 'suppressed_dnc',
      repelled: true,
    };
  }

  const nowMs = input.nowMs ?? Date.now();
  const ageHours = Math.max(0, (nowMs - input.updatedAtMs) / (1000 * 60 * 60));
  // Exponential pheromone decay (half-life ~12h)
  const recencyScore = 60 * Math.exp(-ageHours / 12);

  const text = (input.text ?? '').toLowerCase();
  const keywordHits = SURGE_KEYWORDS.filter((kw: any) => text.includes(kw)).length;
  const intentScore = Math.min(35, keywordHits * 12);
  const boost = Math.max(0, Math.min(15, input.priorityBoost ?? 0));

  const heat = Math.round(Math.max(0, Math.min(100, recencyScore + intentScore + boost)));
  const tier: UrgencyTier = heat >= 70 ? 'SURGE' : heat >= 35 ? 'STEADY' : 'DORMANT';

  return {
    heat,
    tier,
    nextSpecialistRole: inferSpecialistRole(text),
    repelled: false,
  };
}

export function getDubaiHour(nowMs: number = Date.now()): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Dubai',
    hour: 'numeric',
    hour12: false,
  });
  const parsed = Number.parseInt(formatter.format(new Date(nowMs)), 10);
  return Number.isNaN(parsed) ? 12 : parsed % 24;
}

export function computeHomeostasisState(metrics: HomeostasisMetrics): HomeostasisResult {
  const dubaiHour = getDubaiHour(metrics.nowMs);
  const isBusinessHours = dubaiHour >= 9 && dubaiHour < 21;
  const reasons: string[] = [];

  if (!metrics.whatsappSocketsHealthy) reasons.push('whatsapp_socket_degraded');
  if (metrics.apiErrorRate >= 0.15) reasons.push('high_api_error_rate');
  if (metrics.tokenBurnRatio >= 0.9) reasons.push('token_budget_critical');

  if (
    !metrics.whatsappSocketsHealthy ||
    metrics.apiErrorRate >= 0.15 ||
    metrics.tokenBurnRatio >= 0.9
  ) {
    return {
      mode: 'RED_PROTECTIVE',
      dubaiHour,
      isBusinessHours,
      throttleFactor: 0.25,
      reasons,
    };
  }

  if (metrics.apiErrorRate >= 0.05 || metrics.tokenBurnRatio >= 0.7 || !isBusinessHours) {
    if (metrics.apiErrorRate >= 0.05) reasons.push('elevated_api_error_rate');
    if (metrics.tokenBurnRatio >= 0.7) reasons.push('elevated_token_burn');
    if (!isBusinessHours) reasons.push('outside_dubai_business_hours');
    return {
      mode: 'AMBER_CONSERVE',
      dubaiHour,
      isBusinessHours,
      throttleFactor: 0.6,
      reasons,
    };
  }

  return {
    mode: 'GREEN_ABUNDANT',
    dubaiHour,
    isBusinessHours,
    throttleFactor: 1.0,
    reasons: ['nominal'],
  };
}

export function computeHebbianWeight(stats: HebbianAgentStats): number {
  const base = stats.currentWeight ?? 0.5;
  const conversionRate =
    stats.totalHandled > 0 ? Math.min(1, stats.conversions / stats.totalHandled) : 0.5;
  const accuracy = stats.accuracyScore ?? 0.75;
  const target = conversionRate * 0.65 + accuracy * 0.35;
  const updated = base * 0.7 + target * 0.3;
  return Number(Math.max(0.1, Math.min(1.0, updated)).toFixed(3));
}
