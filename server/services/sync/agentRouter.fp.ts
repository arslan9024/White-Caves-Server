/**
 * agentRouter.fp.ts — Pure FP module (AEG-046, AEG-042 < 350 lines)
 *
 * Multi-agent routing for Daisy, Mary, Clara, Linda, Nina, and Jen Wang
 * with single-agent lock ownership enforcement.
 */

import type { LeadRole } from './contactNormalizer.fp.js';

export type AgentCode =
  | 'DAISY'
  | 'MARY'
  | 'CLARA'
  | 'LINDA'
  | 'NINA'
  | 'JEN_WANG'
  | 'OPERATIONS_DIRECTORY';

export type LockStatus = 'UNLOCKED' | 'LOCKED' | 'SHARED_LEASING';

export interface RoutingDecision {
  primaryAgent: AgentCode;
  secondaryAgents: AgentCode[];
  workspace:
    | 'DaisyLeasingCRM'
    | 'MaryInventory'
    | 'SalesMesh'
    | 'OperationsDirectory';
  lockStatus: LockStatus;
  excludeFromMarketing: boolean;
}

const SALES_MESH_AGENTS: AgentCode[] = ['NINA', 'JEN_WANG', 'CLARA'];

/**
 * Determine owning agent and lock status from lead roles.
 * Respects existing lockStatus if already LOCKED by another agent.
 */
export function resolveAgentRouting(
  roles: LeadRole[],
  currentAssignedAgent?: string | null,
  currentLockStatus?: string | null,
  seedIndex = 0
): RoutingDecision {
  if (currentLockStatus === 'LOCKED' && currentAssignedAgent) {
    return {
      primaryAgent: currentAssignedAgent as AgentCode,
      secondaryAgents: [],
      workspace:
        currentAssignedAgent === 'DAISY'
          ? 'DaisyLeasingCRM'
          : currentAssignedAgent === 'MARY'
            ? 'MaryInventory'
            : currentAssignedAgent === 'OPERATIONS_DIRECTORY'
              ? 'OperationsDirectory'
              : 'SalesMesh',
      lockStatus: 'LOCKED',
      excludeFromMarketing: currentAssignedAgent === 'OPERATIONS_DIRECTORY',
    };
  }

  if (roles.includes('TENANT')) {
    return {
      primaryAgent: 'DAISY',
      secondaryAgents: ['LINDA'],
      workspace: 'DaisyLeasingCRM',
      lockStatus: 'LOCKED',
      excludeFromMarketing: false,
    };
  }

  if (roles.includes('LANDLORD')) {
    return {
      primaryAgent: 'MARY',
      secondaryAgents: ['DAISY'],
      workspace: 'MaryInventory',
      lockStatus: 'SHARED_LEASING',
      excludeFromMarketing: false,
    };
  }

  if (roles.includes('BUYER') || roles.includes('SELLER')) {
    const salesAgent =
      SALES_MESH_AGENTS[Math.abs(seedIndex) % SALES_MESH_AGENTS.length];
    return {
      primaryAgent: salesAgent,
      secondaryAgents: [],
      workspace: 'SalesMesh',
      lockStatus: 'LOCKED',
      excludeFromMarketing: false,
    };
  }

  return {
    primaryAgent: 'OPERATIONS_DIRECTORY',
    secondaryAgents: [],
    workspace: 'OperationsDirectory',
    lockStatus: 'LOCKED',
    excludeFromMarketing: true,
  };
}
