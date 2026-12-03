/**
 * Lead Auto-Routing Service — Phase 4A
 *
 * Intelligent lead assignment based on agent performance metrics.
 * When a lead's tier upgrades to "hot", it's automatically assigned
 * to the best-performing available agent.
 *
 * Routing rules:
 *   1. Hot leads → top-performing agent by conversion rate
 *   2. Warm leads → balanced distribution by current load
 *   3. Cold leads → round-robin among all agents
 *   4. Property type matching when possible
 *   5. Budget-tier matching (luxury → luxury specialist)
 *
 * Usage:
 *   import { autoRouteHotLead, getRoutingRules, getAgentPerformance } from './leadAutoRouter.js';
 */

import { prisma } from '../../database.js';
import logger from '../../utils/logger.js';
import { onTierChange, type TierChangeEvent } from './leadScoringMiddleware.js';
import { convertToAED, isSupportedCurrency, type SupportedCurrency } from '../currencyService.js';

import { getAgentPerformance, getRoutingRules, type AgentPerformance, type RoutingRule, type RoutingDecision } from './leadRoutingPerformance.js';
export { getAgentPerformance, getRoutingRules, type AgentPerformance, type RoutingRule, type RoutingDecision };

// ─── Auto-Route Hot Lead ────────────────────────────────────────────────

/**
 * Automatically assign a hot lead to the best-performing agent.
 * Called when a lead's tier upgrades to "hot".
 */
export async function autoRouteHotLead(leadId: string): Promise<RoutingDecision | null> {
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    select: {
      id: true,
      name: true,
      assignedToId: true,
      budget: true,
      budgetCurrency: true,
      score: true,
      scoreTier: true,
      propertyId: true,
    },
  });

  if (!lead) {
    logger.warn(`[LeadAutoRouter] Lead not found: ${leadId}`);
    return null;
  }

  // Don't re-route if already assigned
  if (lead.assignedToId) {
    logger.info(
      `[LeadAutoRouter] Lead ${leadId} already assigned to ${lead.assignedToId} — skipping auto-route`
    );
    return null;
  }

  const agents = await getAgentPerformance();
  if (agents.length === 0) {
    logger.warn('[LeadAutoRouter] No agents available for routing');
    return null;
  }

  // Multi-currency budget normalization to AED peg
  const currencyCode =
    lead.budgetCurrency && isSupportedCurrency(lead.budgetCurrency)
      ? (lead.budgetCurrency as SupportedCurrency)
      : 'AED';
  const budgetInAED = lead.budget ? convertToAED(lead.budget, currencyCode) : 0;
  const isLuxuryLead = budgetInAED >= 5_000_000;

  // Scoring algo: best conversion rate, lowest current load, experience bonus, luxury routing
  let bestAgent: AgentPerformance | null = null;
  let bestScore = -1;

  for (const agent of agents) {
    // Skip agents at capacity (>30 active leads)
    if (agent.currentLoad >= 30) continue;

    let routeScore = 0;

    // 1. Conversion rate (max 50 points)
    routeScore += agent.conversionRate * 50;

    // 2. Lower load = higher score (max 30 points)
    const loadPenalty = Math.min(agent.currentLoad / 30, 1);
    routeScore += (1 - loadPenalty) * 30;

    // 3. Experience bonus (max 20 points)
    if (agent.totalLeads >= 50) routeScore += 20;
    else if (agent.totalLeads >= 20) routeScore += 15;
    else if (agent.totalLeads >= 10) routeScore += 10;
    else if (agent.totalLeads >= 5) routeScore += 5;

    // 4. Luxury Lead Specialist Bonus: top converters get priority for AED 5M+ deals
    if (isLuxuryLead && agent.conversionRate >= 0.25) {
      routeScore += 15;
    }

    if (routeScore > bestScore) {
      bestScore = routeScore;
      bestAgent = agent;
    }
  }

  if (!bestAgent) {
    logger.warn(`[LeadAutoRouter] All agents at capacity — cannot route lead ${leadId}`);
    return null;
  }

  // Assign the lead
  await prisma.lead.update({
    where: { id: leadId },
    data: { assignedToId: bestAgent.agentId },
  });

  // Log the assignment as an activity
  await prisma.activity
    .create({
      data: {
        type: 'lead',
        action: 'updated',
        description: `Hot lead auto-routed to ${bestAgent.agentName} (conversion rate: ${Math.round(bestAgent.conversionRate * 100)}%, load: ${bestAgent.currentLoad})`,
        leadId,
        metadata: {
          autoRouted: true,
          agentId: bestAgent.agentId,
          agentName: bestAgent.agentName,
          conversionRate: bestAgent.conversionRate,
          currentLoad: bestAgent.currentLoad,
          routeScore: Math.round(bestScore),
        },
      },
    })
    .catch((err: unknown) => {
      logger.warn('[LeadAutoRouter] Failed to log auto-route activity', { leadId, error: err });
    });

  const confidence = Math.min(bestScore / 100, 1);

  logger.info(
    `[LeadAutoRouter] Lead ${leadId} auto-routed to ${bestAgent.agentName} ` +
      `(score: ${Math.round(bestScore)}, confidence: ${Math.round(confidence * 100)}%)`
  );

  return {
    leadId,
    assignedAgentId: bestAgent.agentId,
    assignedAgentName: bestAgent.agentName,
    reason: `Best-performing agent: ${Math.round(bestAgent.conversionRate * 100)}% conversion, ${bestAgent.currentLoad} active leads`,
    confidence,
  };
}

// ─── Register Auto-Routing on Tier Change ───────────────────────────────

let isRegistered = false;

/**
 * Start the auto-routing system.
 * Listens for tier change events and routes hot leads automatically.
 */
export function startAutoRouting(): () => void {
  if (isRegistered) {
    logger.warn('[LeadAutoRouter] Already registered');
    return () => {};
  }

  isRegistered = true;

  const unsubscribe = onTierChange(async (event: TierChangeEvent) => {
    // Only auto-route on upgrade to hot tier
    if (event.newTier === 'hot' && event.direction === 'upgraded') {
      logger.info(
        `[LeadAutoRouter] Hot lead detected: ${event.leadId} (${event.previousTier} → hot)`
      );
      try {
        await autoRouteHotLead(event.leadId);
      } catch (err: any) {
        logger.error(
          `[LeadAutoRouter] Failed to auto-route: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  });

  logger.info('[LeadAutoRouter] Auto-routing active — hot leads will be assigned to best agents');

  return () => {
    unsubscribe();
    isRegistered = false;
    logger.info('[LeadAutoRouter] Auto-routing stopped');
  };
}

export default {
  getAgentPerformance,
  getRoutingRules,
  autoRouteHotLead,
  startAutoRouting,
};

