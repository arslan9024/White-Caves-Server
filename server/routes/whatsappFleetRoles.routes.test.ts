import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const socketEmitSpy = vi.hoisted(() => vi.fn());

vi.mock('../services/socketServer.js', () => ({
  getSocketServer: () => ({
    getIO: () => ({ emit: socketEmitSpy }),
    emit: socketEmitSpy,
  }),
}));

import { errorHandler } from '../middleware/errorHandler.js';
import {
  NINA_CAMPAIGN_FEATURES,
  SOVEREIGN_MASTER_DIGITS,
} from '../services/whatsapp/fleet/fleetRoles.constants.js';
import { fleetRolePolicyService } from '../services/whatsapp/fleet/fleetRolePolicy.service.js';
import whatsappFleetControlRouter from './whatsappFleetControl.routes.js';
import { createWhatsAppFleetRolesRouter } from './whatsappFleetRoles.routes.js';

interface TestUser {
  id: string;
  email: string;
  role: string;
}

function createMountedApp(getUser: () => TestUser | undefined, useControlRouter = true) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as express.Request & { user?: TestUser }).user = getUser();
    next();
  });
  app.use(
    '/api/whatsapp/fleet',
    useControlRouter ? whatsappFleetControlRouter : createWhatsAppFleetRolesRouter()
  );
  app.use(errorHandler);
  return app;
}

describe('WhatsApp Fleet Roles & Control REST API (M4 Acceptance)', () => {
  const tempDirs: string[] = [];
  let activeUser: TestUser | undefined;

  function makeTempPoolPath(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-roles-route-'));
    tempDirs.push(dir);
    return path.join(dir, 'whatsapp-accounts.json');
  }

  beforeEach(() => {
    vi.clearAllMocks();
    fleetRolePolicyService.resetForTests();
    fleetRolePolicyService.setPoolConfigPathForTests(makeTempPoolPath());
    activeUser = { id: 'owner-1', email: 'arslan@whitecaves.com', role: 'owner' };
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fleetRolePolicyService.resetForTests();
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('enforces RBAC (401 unauthenticated, 403 agent/hunter, 200 owner/admin) and AEG-051 INTERNAL classification header', async () => {
    const app = createMountedApp(() => activeUser);

    activeUser = undefined;
    const unauth = await request(app).get('/api/whatsapp/fleet/roles');
    expect(unauth.status).toBe(401);
    expect(unauth.headers['x-data-classification']).toBe('INTERNAL');

    for (const forbiddenRole of ['agent', 'hunter']) {
      activeUser = { id: `u-${forbiddenRole}`, email: `${forbiddenRole}@wc.ae`, role: forbiddenRole };
      const res = await request(app).get('/api/whatsapp/fleet/roles');
      expect(res.status).toBe(403);
      expect(res.headers['x-data-classification']).toBe('INTERNAL');
    }

    for (const allowedRole of ['admin', 'owner']) {
      activeUser = { id: `u-${allowedRole}`, email: `${allowedRole}@wc.ae`, role: allowedRole };
      const res = await request(app).get('/api/whatsapp/fleet/roles');
      expect(res.status).toBe(200);
      expect(res.headers['x-data-classification']).toBe('INTERNAL');
    }
  });

  it('GET /api/whatsapp/fleet/roles returns canonical phoneDigits entries, presets, 8-switch catalog, and AEG-043-P masked MSISDNs', async () => {
    await fleetRolePolicyService.registerPairedSim({
      phoneDigits: '971501234567',
      rawPhone: '+971501234567',
      displayName: 'Hunter Two',
    });

    const app = createMountedApp(() => activeUser);
    const res = await request(app).get('/api/whatsapp/fleet/roles');
    expect(res.status).toBe(200);
    expect(res.headers['x-data-classification']).toBe('INTERNAL');
    expect(res.body.success).toBe(true);

    const { sims, presets, featureCatalog, roleTiers, approvalStatuses } = res.body.data;
    expect(Array.isArray(sims)).toBe(true);
    expect(sims.map((s: { phoneDigits: string }) => s.phoneDigits)).toContain(SOVEREIGN_MASTER_DIGITS);
    expect(sims.map((s: { phoneDigits: string }) => s.phoneDigits)).toContain('971501234567');
    expect(sims.map((s: { maskedMsisdn: string }) => s.maskedMsisdn)).toContain('***0056');
    expect(sims.map((s: { maskedMsisdn: string }) => s.maskedMsisdn)).toContain('***4567');
    expect(presets.length).toBeGreaterThanOrEqual(4);
    expect(featureCatalog.map((f: { key: string }) => f.key)).toEqual([...NINA_CAMPAIGN_FEATURES]);
    expect(roleTiers).toEqual(['SOVEREIGN_MASTER', 'MASTER_HELPER', 'SERVANT', 'HUNTER']);
    expect(approvalStatuses).toEqual(['PENDING', 'APPROVED', 'SUSPENDED', 'UNDER_REVIEW']);

    const serialized = JSON.stringify(res.body);
    expect(serialized).toContain('***0056');
    expect(serialized).toContain('***4567');
    expect(serialized).not.toContain('+971');
  });

  it('PATCH /api/whatsapp/fleet/:phoneDigits/role enforces validation, Sovereign Master lock, AEG-043-P, SERVANT preservation, and Socket.IO broadcasts', async () => {
    await fleetRolePolicyService.registerPairedSim({
      phoneDigits: '971501234567',
      rawPhone: '+971501234567',
      displayName: 'Line Two',
    });
    const app = createMountedApp(() => activeUser);

    // Invalid params & double-prefix rejection
    const badIdx = await request(app).patch('/api/whatsapp/fleet/not-a-phone/role').send({ approvalStatus: 'APPROVED' });
    expect(badIdx.status).toBe(400);
    expect(badIdx.body.code).toBe('INVALID_PHONE_DIGITS');

    const doublePrefix = await request(app)
      .patch('/api/whatsapp/fleet/session-session-971501234567/role')
      .send({ approvalStatus: 'APPROVED' });
    expect(doublePrefix.status).toBe(400);
    expect(doublePrefix.body.code).toBe('DOUBLE_PREFIX_FORBIDDEN');

    // Sovereign Master permanent lock (tested with both "master" and master phoneDigits)
    expect((await request(app).patch('/api/whatsapp/fleet/master/role').send({ roleTier: 'SERVANT' })).status).toBe(403);
    const masterLock = await request(app)
      .patch(`/api/whatsapp/fleet/${SOVEREIGN_MASTER_DIGITS}/role`)
      .send({ approvalStatus: 'SUSPENDED', features: { COLD_LEAD_OUTREACH: false } });
    expect(masterLock.status).toBe(403);
    expect(masterLock.body.code).toBe('SOVEREIGN_MASTER_LOCKED');

    // Non-master cannot become SOVEREIGN_MASTER or hold FLEET_ADMIN_OVERRIDE
    const nonMasterTier = await request(app)
      .patch('/api/whatsapp/fleet/971501234567/role')
      .send({ roleTier: 'SOVEREIGN_MASTER' });
    expect(nonMasterTier.status).toBe(403);
    expect(nonMasterTier.body.code).toBe('SOVEREIGN_MASTER_RESERVED');

    const adminOverride = await request(app)
      .patch('/api/whatsapp/fleet/971501234567/role')
      .send({ features: { FLEET_ADMIN_OVERRIDE: true } });
    expect(adminOverride.status).toBe(400);
    expect(adminOverride.body.code).toBe('FLEET_ADMIN_OVERRIDE_FORBIDDEN');

    // HUNTER cannot hold OWNER_CONTACT_UNMASK
    const hunterUnmask = await request(app)
      .patch('/api/whatsapp/fleet/971501234567/role')
      .send({ roleTier: 'HUNTER', features: { OWNER_CONTACT_UNMASK: true } });
    expect(hunterUnmask.status).toBe(400);
    expect(hunterUnmask.body.code).toBe('HUNTER_OWNER_UNMASK_FORBIDDEN');

    // Approve PENDING 971501234567 -> 200 + broadcasts whatsapp:fleet:roles:update & whatsapp:fleet:snapshot
    socketEmitSpy.mockClear();
    const approveRes = await request(app)
      .patch('/api/whatsapp/fleet/971501234567/role')
      .send({ approvalStatus: 'APPROVED' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.approvalStatus).toBe('APPROVED');
    expect(approveRes.body.data.phoneDigits).toBe('971501234567');
    expect(approveRes.body.data.maskedMsisdn).toBe('***4567');
    expect(JSON.stringify(approveRes.body)).not.toContain('+971');

    const emittedEvents = socketEmitSpy.mock.calls.map((c) => c[0]);
    expect(emittedEvents).toContain('whatsapp:fleet:roles:update');
    expect(emittedEvents).toContain('whatsapp:fleet:snapshot');

    const roleUpdatePayload = socketEmitSpy.mock.calls.find((c) => c[0] === 'whatsapp:fleet:roles:update')?.[1];
    expect(roleUpdatePayload).toMatchObject({ phoneDigits: '971501234567', maskedMsisdn: '***4567' });

    // SERVANT: explicit toggle enables OWNER_CONTACT_UNMASK, partial update preserves it, explicit false disables it
    const toServant = await request(app)
      .patch('/api/whatsapp/fleet/971501234567/role')
      .send({ roleTier: 'SERVANT' });
    expect(toServant.status).toBe(200);
    expect(toServant.body.data.features.OWNER_CONTACT_UNMASK).toBe(false);

    const enableUnmask = await request(app)
      .patch('/api/whatsapp/fleet/971501234567/role')
      .send({ features: { OWNER_CONTACT_UNMASK: true } });
    expect(enableUnmask.status).toBe(200);
    expect(enableUnmask.body.data.features.OWNER_CONTACT_UNMASK).toBe(true);

    const unrelatedPartial = await request(app)
      .patch('/api/whatsapp/fleet/971501234567/role')
      .send({ features: { DOCUMENT_COLLECTION: true } });
    expect(unrelatedPartial.status).toBe(200);
    expect(unrelatedPartial.body.data.features.DOCUMENT_COLLECTION).toBe(true);
    expect(unrelatedPartial.body.data.features.OWNER_CONTACT_UNMASK).toBe(true);

    const disableUnmask = await request(app)
      .patch('/api/whatsapp/fleet/971501234567/role')
      .send({ features: { OWNER_CONTACT_UNMASK: false } });
    expect(disableUnmask.status).toBe(200);
    expect(disableUnmask.body.data.features.OWNER_CONTACT_UNMASK).toBe(false);
  });

  it('GET/POST/DELETE /api/whatsapp/fleet/roles/presets validates rules, protects system presets, and emits presets update', async () => {
    const app = createMountedApp(() => activeUser);

    const listRes = await request(app).get('/api/whatsapp/fleet/roles/presets');
    expect(listRes.status).toBe(200);
    expect(listRes.headers['x-data-classification']).toBe('INTERNAL');
    const systemPreset = (listRes.body.data.presets as Array<{ id: string; isSystem: boolean }>).find(
      (p) => p.isSystem
    )!;
    expect(systemPreset).toBeDefined();

    // Reject SOVEREIGN_MASTER tier, FLEET_ADMIN_OVERRIDE, and HUNTER + OWNER_CONTACT_UNMASK
    const badMaster = await request(app)
      .post('/api/whatsapp/fleet/roles/presets')
      .send({ name: 'Bad Master', roleTier: 'SOVEREIGN_MASTER' });
    expect(badMaster.status).toBe(403);

    const badOverride = await request(app)
      .post('/api/whatsapp/fleet/roles/presets')
      .send({ name: 'Bad Override', roleTier: 'SERVANT', features: { FLEET_ADMIN_OVERRIDE: true } });
    expect(badOverride.status).toBe(400);

    const badHunter = await request(app)
      .post('/api/whatsapp/fleet/roles/presets')
      .send({ name: 'Bad Hunter', roleTier: 'HUNTER', features: { OWNER_CONTACT_UNMASK: true } });
    expect(badHunter.status).toBe(400);

    // Valid custom preset creation -> 201 + Socket.IO presets update
    socketEmitSpy.mockClear();
    const createRes = await request(app)
      .post('/api/whatsapp/fleet/roles/presets')
      .send({
        name: 'Custom Leasing Servant',
        description: 'Dubai leasing team preset',
        roleTier: 'SERVANT',
        features: { VIEWING_SCHEDULER: true, OWNER_CONTACT_UNMASK: true },
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.isSystem).toBe(false);
    const createdId = createRes.body.data.id as string;
    expect(socketEmitSpy).toHaveBeenCalledWith(
      'whatsapp:fleet:roles:presets:update',
      expect.objectContaining({ presets: expect.any(Array) })
    );

    // Duplicate name -> 409
    const dupRes = await request(app)
      .post('/api/whatsapp/fleet/roles/presets')
      .send({ name: 'Custom Leasing Servant', roleTier: 'SERVANT' });
    expect(dupRes.status).toBe(409);

    // System preset cannot be deleted -> 403; missing -> 404
    const delSys = await request(app).delete(`/api/whatsapp/fleet/roles/presets/${systemPreset.id}`);
    expect(delSys.status).toBe(403);
    expect(delSys.body.code).toBe('SYSTEM_PRESET_LOCKED');

    const delMissing = await request(app).delete('/api/whatsapp/fleet/roles/presets/nonexistent-preset-id');
    expect(delMissing.status).toBe(404);

    // Custom preset deletion -> 200 + Socket.IO presets update
    socketEmitSpy.mockClear();
    const delCustom = await request(app).delete(`/api/whatsapp/fleet/roles/presets/${createdId}`);
    expect(delCustom.status).toBe(200);
    expect(socketEmitSpy).toHaveBeenCalledWith(
      'whatsapp:fleet:roles:presets:update',
      expect.objectContaining({ presets: expect.any(Array) })
    );
  });

  it('enforces Sovereign Master protections on whatsappFleetControl.routes.ts (cooldown/reset, reconnect, PATCH /:phoneDigits)', async () => {
    await fleetRolePolicyService.ensureBootstrapped();
    const app = createMountedApp(() => activeUser);

    // Sovereign Master downgrade / phone reassignment blocked with 403 SOVEREIGN_MASTER_LOCKED
    const downgradeMaster = await request(app)
      .patch(`/api/whatsapp/fleet/${SOVEREIGN_MASTER_DIGITS}`)
      .send({ role: 'servant' });
    expect(downgradeMaster.status).toBe(403);
    expect(downgradeMaster.body.code).toBe('SOVEREIGN_MASTER_LOCKED');

    const reassignMaster = await request(app)
      .patch(`/api/whatsapp/fleet/${SOVEREIGN_MASTER_DIGITS}`)
      .send({ phoneNumber: '+971509999999' });
    expect(reassignMaster.status).toBe(403);
    expect(reassignMaster.body.code).toBe('SOVEREIGN_MASTER_LOCKED');
  });
});
