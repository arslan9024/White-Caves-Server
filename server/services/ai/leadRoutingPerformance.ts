import { prisma } from '../../database.js';

// ─── Types ──────────────────────────────────────────────────────────────

export interface AgentPerformance {
  agentId: string;
  agentName: string;
  agentEmail: string;
  role: string;
  totalLeads: number;
  hotLeads: number;
  warmLeads: number;
  wonLeads: number;
  conversionRate: number; // won / (won + lost)
  averageScore: number;
  currentLoad: number; // active leads count
  specializations: string[];
}

export interface RoutingRule {
  id: string;
  propertyType: string;
  budget: string;
  budgetMin: number;
  budgetMax: number;
  agent: string;
  agentId: string;
  priority: number;
  conversionRate: number;
  activeLeads: number;
}

export interface RoutingDecision {
  leadId: string;
  assignedAgentId: string;
  assignedAgentName: string;
  reason: string;
  confidence: number; // 0-1
}

// ─── Agent Performance Calculator ───────────────────────────────────────

/**
 * Calculate performance metrics for all active agents.
 */
export async function getAgentPerformance(): Promise<AgentPerformance[]> {
  // Get all agents (exclude owners for routing purposes)
  const agents = await prisma.user.findMany({
    where: {
      role: { in: ['agent', 'manager', 'admin'] },
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
    },
  });

  const performances: AgentPerformance[] = [];

  for (const agent of agents) {
    // Count leads by tier and status
    const [totalLeads, hotLeads, warmLeads, wonLeads, lostLeads, currentLoad] = await Promise.all([
      prisma.lead.count({ where: { assignedToId: agent.id } }),
      prisma.lead.count({ where: { assignedToId: agent.id, scoreTier: 'hot' } }),
      prisma.lead.count({ where: { assignedToId: agent.id, scoreTier: 'warm' } }),
      prisma.lead.count({ where: { assignedToId: agent.id, status: 'won' } }),
      prisma.lead.count({ where: { assignedToId: agent.id, status: 'lost' } }),
      prisma.lead.count({
        where: {
          assignedToId: agent.id,
          status: { notIn: ['won', 'lost'] },
        },
      }),
    ]);

    // Calculate conversion rate
    const totalDecided = wonLeads + lostLeads;
    const conversionRate = totalDecided > 0 ? wonLeads / totalDecided : 0;

    // Calculate average lead score
    const avgScore = await prisma.lead.aggregate({
      where: { assignedToId: agent.id, score: { gt: 0 } },
      _avg: { score: true },
    });

    // Determine specializations from high-performing property types
    const specializations: string[] = [];
    if (conversionRate >= 0.3) specializations.push('high-converter');
    if (hotLeads >= 5) specializations.push('hot-lead-specialist');
    if (totalLeads >= 20) specializations.push('experienced');

    performances.push({
      agentId: agent.id,
      agentName: agent.name ?? '',
      agentEmail: agent.email ?? '',
      role: agent.role,
      totalLeads,
      hotLeads,
      warmLeads,
      wonLeads,
      conversionRate: Math.round(conversionRate * 100) / 100,
      averageScore: Math.round(avgScore._avg.score || 0),
      currentLoad,
      specializations,
    });
  }

  // Sort by conversion rate (best performers first)
  performances.sort((a: any, b: any) => b.conversionRate - a.conversionRate);

  return performances;
}

// ─── Routing Rules Generator ────────────────────────────────────────────

/**
 * Generate dynamic routing rules based on agent performance.
 * Rules define which agent handles which type of lead.
 */
export async function getRoutingRules(): Promise<RoutingRule[]> {
  const agents = await getAgentPerformance();
  const rules: RoutingRule[] = [];

  // Budget tiers for Dubai real estate
  const budgetTiers = [
    { name: 'Luxury', min: 5_000_000, max: Infinity, label: 'AED 5M+' },
    { name: 'Premium', min: 2_000_000, max: 4_999_999, label: 'AED 2M-5M' },
    { name: 'Standard', min: 1_000_000, max: 1_999_999, label: 'AED 1M-2M' },
    { name: 'Entry', min: 0, max: 999_999, label: 'Under AED 1M' },
  ];

  // Property types
  const propertyTypes = ['Villa', 'Apartment', 'Penthouse', 'Townhouse', 'Commercial', 'Off-Plan'];

  let ruleId = 1;

  // Generate rules: assign best agents to luxury, distribute others
  for (const tier of budgetTiers) {
    // Pick the best available agent for this tier
    const bestAgent = agents.find((a: any) => a.currentLoad < 30) || agents[0];
    if (!bestAgent) continue;

    for (const propType of propertyTypes) {
      rules.push({
        id: `rule-${ruleId++}`,
        propertyType: propType,
        budget: tier.label,
        budgetMin: tier.min,
        budgetMax: tier.max === Infinity ? 999_999_999 : tier.max,
        agent: bestAgent.agentName,
        agentId: bestAgent.agentId,
        priority:
          tier.min >= 5_000_000 ? 1 : tier.min >= 2_000_000 ? 2 : tier.min >= 1_000_000 ? 3 : 4,
        conversionRate: bestAgent.conversionRate,
        activeLeads: bestAgent.currentLoad,
      });
    }

    // Rotate to next agent for variety
    const idx = agents.indexOf(bestAgent);
    if (idx >= 0 && agents.length > 1) {
      agents.push(agents.splice(idx, 1)[0]);
    }
  }

  return rules;
}
