import {
  computeHebbianWeight,
  computeHomeostasisState,
  computeStigmergyScore,
  type HomeostasisMetrics,
  type HomeostasisResult,
  type StigmergyInput,
  type StigmergyResult,
} from './nidSignals.fp.js';

function maskRefPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 6) return '***';
  return `${digits.slice(0, 4)}***${digits.slice(-2)}`;
}

export interface NidAgentRank {
  agentId: string;
  role: string;
  weight: number;
  conversions: number;
  totalHandled: number;
}

export interface NidHotTrail {
  trailId: string;
  maskedRef: string;
  heat: number;
  tier: 'SURGE' | 'STEADY' | 'DORMANT';
  nextSpecialistRole: string;
  updatedAtIso: string;
}

export interface NidTelemetrySnapshot {
  homeostasis: HomeostasisResult;
  topHebbianAgents: NidAgentRank[];
  hotTrails: NidHotTrail[];
  meshSize: number;
  generatedAtIso: string;
}

export class NidOrchestratorService {
  private agentRanks = new Map<string, NidAgentRank>();
  private hotTrails = new Map<string, NidHotTrail>();
  private metrics: HomeostasisMetrics = {
    apiErrorRate: 0.01,
    tokenBurnRatio: 0.25,
    whatsappSocketsHealthy: true,
  };

  constructor() {
    this.seedDefaults();
  }

  private seedDefaults(): void {
    const defaults: NidAgentRank[] = [
      { agentId: 'zoe', role: 'coo_orchestrator', weight: 0.94, conversions: 42, totalHandled: 45 },
      { agentId: 'nina', role: 'landlord_acquisition', weight: 0.89, conversions: 31, totalHandled: 38 },
      { agentId: 'linda', role: 'whatsapp_triage', weight: 0.86, conversions: 28, totalHandled: 36 },
      { agentId: 'clara', role: 'sales_advisor', weight: 0.82, conversions: 19, totalHandled: 26 },
      { agentId: 'henry', role: 'legal_contracts', weight: 0.79, conversions: 14, totalHandled: 19 },
    ];
    for (const agent of defaults) {
      this.agentRanks.set(agent.agentId, agent);
    }
  }

  updateMetrics(partial: Partial<HomeostasisMetrics>): HomeostasisResult {
    this.metrics = { ...this.metrics, ...partial };
    return computeHomeostasisState(this.metrics);
  }

  evaluateTrail(trailId: string, refPhoneOrLabel: string, input: StigmergyInput): StigmergyResult {
    const result = computeStigmergyScore(input);
    const maskedRef = refPhoneOrLabel.startsWith('+') || /^\d{7,}$/.test(refPhoneOrLabel)
      ? maskRefPhone(refPhoneOrLabel)
      : refPhoneOrLabel;

    this.hotTrails.set(trailId, {
      trailId,
      maskedRef,
      heat: result.heat,
      tier: result.tier,
      nextSpecialistRole: result.nextSpecialistRole,
      updatedAtIso: new Date(input.updatedAtMs).toISOString(),
    });
    return result;
  }

  recordAgentOutcome(agentId: string, role: string, converted: boolean, accuracyScore = 0.85): NidAgentRank {
    const existing = this.agentRanks.get(agentId) ?? {
      agentId,
      role,
      weight: 0.5,
      conversions: 0,
      totalHandled: 0,
    };
    const totalHandled = existing.totalHandled + 1;
    const conversions = existing.conversions + (converted ? 1 : 0);
    const weight = computeHebbianWeight({
      currentWeight: existing.weight,
      conversions,
      totalHandled,
      accuracyScore,
    });
    const updated: NidAgentRank = { agentId, role, weight, conversions, totalHandled };
    this.agentRanks.set(agentId, updated);
    return updated;
  }

  getTelemetry(): NidTelemetrySnapshot {
    const homeostasis = computeHomeostasisState(this.metrics);
    const topHebbianAgents = Array.from(this.agentRanks.values())
      .sort((a: any, b: any) => b.weight - a.weight)
      .slice(0, 5);
    const hotTrails = Array.from(this.hotTrails.values())
      .filter((t: any) => t.heat > 0)
      .sort((a: any, b: any) => b.heat - a.heat)
      .slice(0, 6);

    return {
      homeostasis,
      topHebbianAgents,
      hotTrails,
      meshSize: 235,
      generatedAtIso: new Date().toISOString(),
    };
  }
}

export const nidOrchestrator = new NidOrchestratorService();
