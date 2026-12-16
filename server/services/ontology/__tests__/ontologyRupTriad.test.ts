/**
 * @file server/services/ontology/__tests__/ontologyRupTriad.test.ts
 * @description Unit tests for Dual-Parent DAG, AEG-043-P masking, Flyweight seats & RUP Triad projection.
 */

import { describe, expect, it } from 'vitest';
import { ontologyGraphService } from '../ontologyGraph.service';
import {
  projectLeadNode,
  projectPropertyNode,
  projectStakeholderNode,
} from '../projectors/domainRegistryProjector.fp';

describe('RUP Triad Ontology & Unified Registry Sync', () => {
  it('connects both TheHub and AICCSanctum to shared registries and keeps Floor 13 exclusive to TheHub', () => {
    const slice = ontologyGraphService.getObjectsSlice({});
    const regDeptEdges = slice.edges.filter((e) => e.target === 'REG_DEPARTMENTS');
    expect(regDeptEdges.map((e) => e.source).sort()).toEqual([
      'BRANCH_AICC_SANCTUM',
      'BRANCH_THE_HUB',
    ]);
    expect(regDeptEdges.every((e) => e.verb === 'SHARES_REGISTRY')).toBe(true);

    const floor13Edges = slice.edges.filter((e) => e.target === 'FLOOR_13_MD_OFFICE');
    expect(floor13Edges).toHaveLength(1);
    expect(floor13Edges[0]?.source).toBe('BRANCH_THE_HUB');
  });

  it('enforces AEG-043-P masking on Property, Stakeholder, and Lead nodes', () => {
    const propNode = projectPropertyNode({
      id: 'p1',
      title: 'Marina Gate Villa',
      community: 'Dubai Marina',
      doorNumber: '402',
      dewaPremiseNo: '123456789',
    });
    expect(propNode.masked).toBe(true);
    expect(propNode.subtitle).not.toContain('402');
    expect(propNode.subtitle).not.toContain('123456789');

    const stkNode = projectStakeholderNode({
      id: 's1',
      fullName: 'Cluster Gate Officer',
      category: 'GATE_SECURITY',
      community: 'Damac Hills',
      phoneNumber: '+971501234567',
    });
    expect(stkNode.masked).toBe(true);
    expect(stkNode.meta?.maskedPhone).toBe('***-***-4567');

    const leadNode = projectLeadNode({
      id: 'l1',
      fullName: 'Prospect A',
      phoneNumber: '+971559876543',
    });
    expect(leadNode.masked).toBe(true);
    expect(leadNode.subtitle).toContain('***-***-6543');
    expect(leadNode.subtitle).not.toContain('9876543');
  });

  it('projects RUP triad (Actor -> Action -> Object) for a selected node', () => {
    const triad = ontologyGraphService.getRelationsForNode('UC-601');
    expect(triad.focusNode.id).toBe('UC-601');
    expect(triad.actors.length).toBeGreaterThan(0);
    expect(triad.actions.length).toBeGreaterThan(0);
    expect(triad.objects.length).toBeGreaterThan(0);
    expect(triad.edges.some((e) => e.verb === 'EXECUTES')).toBe(true);
    expect(triad.edges.some((e) => e.verb === 'MUTATES')).toBe(true);
  });
});
