/**
 * @file server/services/ontology/__tests__/salesOntologyAlignment.test.ts
 * @description Unit tests verifying Objects, Actors, Actions, RUP Use Cases, and activity-aware routing
 */

import { describe, expect, it } from 'vitest';
import {
  FLOOR_6_SUPERVISORS,
  normalizeBusinessActivity,
  normalizeSalesBusinessActivity,
} from '../../../../shared/contracts/salesActivity.constants.js';
import {
  filterOntologyActions,
  filterOntologyActors,
  getOntologyObjects,
  getOntologySummary,
} from '../ontologyRegistry.fp.js';
import {
  buildRupActionSwimlane,
  projectRupTriadForNode,
  RUP_USE_CASES,
} from '../projectors/rupActionRealization.fp.js';
import { resolveSalesActivityRouting } from '../../captain/captainFiveKey.fp.js';

describe('Sales Ontology & Business Activity Alignment (R2)', () => {
  it('registers Off-Plan Primary, Secondary Resale, Trustee Checklist, and Trustee Packet objects under DEALS', () => {
    const objects = getOntologyObjects();
    const ids = objects.map((obj) => obj.id);

    expect(ids).toContain('OBJ_ACTIVITY_OFF_PLAN_PRIMARY');
    expect(ids).toContain('OBJ_ACTIVITY_SECONDARY_RESALE');
    expect(ids).toContain('OBJ_TRUSTEE_TRANSFER_CHECKLIST');
    expect(ids).toContain('OBJ_TRUSTEE_DISPATCH_PACKET');

    const deals = objects.find((obj) => obj.id === 'DEALS');
    expect(deals?.childIds).toContain('OBJ_ACTIVITY_OFF_PLAN_PRIMARY');
    expect(deals?.childIds).toContain('OBJ_ACTIVITY_SECONDARY_RESALE');
  });

  it('registers Claire Sinclair (SUP-OP-06), Victoria Sterling (SUP-SM-06), and DLD Trustee Office (info@sealra.com)', () => {
    const hubStaff = filterOntologyActors({ branch: 'THE_HUB', actorType: 'HUMAN_STAFF' });
    const claire = hubStaff.find((a) => a.jobRoleId === 'SUP-OP-06');
    const victoria = hubStaff.find((a) => a.jobRoleId === 'SUP-SM-06');

    expect(claire?.name).toContain('Claire Sinclair');
    expect(claire?.departmentId).toBe('DEPT_05');
    expect(victoria?.name).toContain('Victoria Sterling');
    expect(victoria?.departmentId).toBe('DEPT_05');

    const trustees = filterOntologyActors({ actorType: 'EXTERNAL_TRUSTEE' });
    expect(trustees).toHaveLength(1);
    expect(trustees[0]?.name).toContain('info@sealra.com');

    const summary = getOntologySummary();
    expect(summary.objectCount).toBeGreaterThanOrEqual(16);
    expect(summary.actorCount).toBeGreaterThanOrEqual(11);
    expect(summary.actionCount).toBeGreaterThanOrEqual(8);
  });

  it('registers Off-Plan SPA/Oqood and Secondary Resale Trustee actions & RUP use cases UC-602/UC-603', () => {
    const offPlanActions = filterOntologyActions({ jobRoleId: 'SUP-OP-06' });
    expect(offPlanActions.map((a) => a.id)).toContain('ACTN_OFF_PLAN_SPA_OQOOD');

    const secondaryActions = filterOntologyActions({ jobRoleId: 'SUP-SM-06' });
    const secIds = secondaryActions.map((a) => a.id);
    expect(secIds).toContain('ACTN_SECONDARY_TRUSTEE_GATE');
    expect(secIds).toContain('ACTN_SECONDARY_KYC_MERGE');
    expect(secIds).toContain('ACTN_SECONDARY_SCHEDULE_TRUSTEE');
    expect(secIds).toContain('ACTN_SECONDARY_DISPATCH_TRUSTEE');

    expect(RUP_USE_CASES.map((u) => u.id)).toEqual(
      expect.arrayContaining(['UC-105', 'UC-601', 'UC-602', 'UC-603', 'UC-608', 'UC-702']),
    );

    const swimlane = buildRupActionSwimlane();
    expect(swimlane.nodes.some((n) => n.id === 'UC-602')).toBe(true);
    expect(swimlane.nodes.some((n) => n.id === 'UC-603')).toBe(true);

    const triad602 = projectRupTriadForNode('UC-602');
    expect(triad602.actors[0]?.id).toBe('EMP-CLAIRE');
    expect(triad602.objects[0]?.id).toBe('OBJ_ACTIVITY_OFF_PLAN_PRIMARY');

    const triad603 = projectRupTriadForNode('UC-603');
    expect(triad603.actors[0]?.id).toBe('EMP-VICTORIA');
    expect(triad603.objects[0]?.id).toBe('OBJ_ACTIVITY_SECONDARY_RESALE');
  });

  it('routes OFF_PLAN_PRIMARY to Claire Sinclair (bypassed) and SECONDARY_RESALE to Victoria Sterling (gated)', () => {
    expect(normalizeBusinessActivity('off_plan')).toBe('OFF_PLAN_PRIMARY');
    expect(normalizeBusinessActivity('resale')).toBe('SECONDARY_RESALE');
    expect(normalizeSalesBusinessActivity('LEASING')).toBeNull();

    const offPlan = resolveSalesActivityRouting('OFF_PLAN_PRIMARY');
    expect(offPlan.resolved).toBe(true);
    expect(offPlan.binding).toEqual(FLOOR_6_SUPERVISORS.OFF_PLAN_PRIMARY);
    expect(offPlan.binding?.supervisorName).toBe('Claire Sinclair');
    expect(offPlan.binding?.supervisorCode).toBe('SUP-OP-06');
    expect(offPlan.requiresTrusteeGate).toBe(false);

    const secondary = resolveSalesActivityRouting('secondary');
    expect(secondary.resolved).toBe(true);
    expect(secondary.binding).toEqual(FLOOR_6_SUPERVISORS.SECONDARY_RESALE);
    expect(secondary.binding?.supervisorName).toBe('Victoria Sterling');
    expect(secondary.binding?.supervisorCode).toBe('SUP-SM-06');
    expect(secondary.requiresTrusteeGate).toBe(true);

    const unknown = resolveSalesActivityRouting('UNKNOWN_ACTIVITY');
    expect(unknown.resolved).toBe(false);
    expect(unknown.binding).toBeNull();
  });
});
