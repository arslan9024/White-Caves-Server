import { beforeAll, describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const { storedProperties } = vi.hoisted(() => ({
  storedProperties: [] as Array<Record<string, any>>,
}));

vi.mock('../../database.js', () => ({
  prisma: {
    property: {
      upsert: vi.fn(async ({ where, create, update }: any) => {
        const existingIdx = storedProperties.findIndex((p) => p.slug === where.slug);
        if (existingIdx >= 0) {
          storedProperties[existingIdx] = { ...storedProperties[existingIdx], ...update };
          return storedProperties[existingIdx];
        }
        const created = { id: `prop-${storedProperties.length + 1}`, ...create };
        storedProperties.push(created);
        return created;
      }),
      findMany: vi.fn(async () => storedProperties),
      count: vi.fn(async () => storedProperties.length),
    },
  },
}));

import akoyaPromotionRouter from '../../routes/akoyaPromotionRoutes.js';
import publicLeasingRouter from '../../routes/publicLeasing.js';
import { processLandlordAvailabilityReply } from './dh2LandlordReplyVaultSync.js';
import { getAllSimLines, registerEmployeeHunterSim } from './leasingSimOutreachFormula.js';
import { sanitizePublicProperty } from '../leasing/publicLeasingSanitizer.js';

const app = express();
app.use(express.json());
app.use('/api/akoya', (req: any, _res, next) => {
  const auth = req.headers.authorization;
  if (auth?.startsWith('Bearer ')) {
    const secret = process.env.JWT_SECRET || 'white-caves-dev-only-secret-DO-NOT-USE-IN-PRODUCTION';
    req.user = jwt.verify(auth.slice(7), secret);
  }
  next();
}, akoyaPromotionRouter);
app.use('/api/public', publicLeasingRouter);

function signMdToken(): string {
  const secret = process.env.JWT_SECRET || 'white-caves-dev-only-secret-DO-NOT-USE-IN-PRODUCTION';
  return jwt.sign(
    {
      id: '65f000000000000000000001',
      email: 'arslanmalikgoraha@gmail.com',
      role: 'managing_director',
      name: 'Arslan Malik',
    },
    secret,
    { expiresIn: '1h' }
  );
}

describe('GorahaBot Akoya Promotion & Public Rentals Hydration', () => {
  beforeAll(() => {
    if (!getAllSimLines().some((s) => s.phoneNumber === '+971503869886')) {
      registerEmployeeHunterSim({
        phoneNumber: '+971503869886',
        displayName: 'Test Hunter SIM',
        assignedUserId: 'test-hunter-1',
        actorRole: 'MANAGING_DIRECTOR',
      });
    }
  });

  it('auto-triggers GorahaAkoyaPromotionService on landlord confirmation reply and persists Int Akoya codes', async () => {
    const updateMock = vi.fn().mockResolvedValue({ id: 'prop-vd-142' });
    const createMock = vi.fn().mockResolvedValue({ id: 'prop-vd-142' });
    const mockDb = {
      property: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: createMock,
        update: updateMock,
      },
      aIConversation: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'conv-1' }),
      },
      campaignCadence: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      mdFollowUpQueue: {
        create: vi.fn().mockResolvedValue({ id: 'queue-1' }),
      },
    };

    const res = await processLandlordAvailabilityReply({
      hunterSimPhone: '+971503869886',
      landlordPhone: '+971501234567',
      landlordName: 'Ahmad Al Mansoori',
      message: 'Yes, available for rent at 98k in Vardon unit VD-142 3BR',
      dbOverride: mockDb,
    });

    expect(res.available).toBe(true);
    expect(res.syncedToMaryVault).toBe(true);
    expect(res.akoyaPromotion).toBeDefined();
    expect(res.akoyaPromotion?.isHotInventory).toBe(true);
    expect(res.akoyaPromotion?.clusterName).toBe('Vardon');
    expect(res.akoyaPromotion?.publicView?.askingRentAed).toBe(98000);
    expect((res.akoyaPromotion?.publicView as any)?.ownerPhone).toBeUndefined();
    expect((res.akoyaPromotion?.publicView as any)?.doorNumber).toBeUndefined();

    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'prop-vd-142' },
        data: expect.objectContaining({
          pNumber: 'P-DH2-VD-142',
          projectCode: 122,
          statusCode: 1,
          layoutCode: 'R2-M',
          promotedFromSheet: false,
        }),
      })
    );
  });

  it('POST /api/akoya/promote-batch promotes hot units and exposes sanitized listing via /api/public/properties/rent', async () => {
    const token = signMdToken();
    const batchRes = await request(app)
      .post('/api/akoya/promote-batch')
      .set('Authorization', `Bearer ${token}`)
      .send({
        units: [
          {
            pNumber: '302851',
            clusterName: 'Pacifica',
            statusLabel: 'Available for Rent',
            layoutCode: 'R2-EE',
            doorNumber: 'PC-209',
            plotNumber: 'PLT-9988',
            sdNumber: 'SD-771122',
            actualAreaSqFt: 2250,
            askingRentAed: 112000,
            chequesCount: 4,
            ownerName: 'Dmitry Ivanov',
            ownerPhone: '+971559876543',
          },
          {
            pNumber: '302852',
            clusterName: 'Vardon',
            statusLabel: 'Rented',
            layoutCode: 'R2-M',
            doorNumber: 'VD-110',
            actualAreaSqFt: 1881,
            ownerPhone: '+971501112233',
          },
        ],
      });

    expect(batchRes.status).toBe(200);
    expect(batchRes.body.success).toBe(true);
    expect(batchRes.body.data.total).toBe(2);
    expect(batchRes.body.data.hotInventory).toBe(1);
    expect(batchRes.body.data.results[0].clusterName).toBe('Pacifica');
    expect(batchRes.body.data.results[0].publicView.clusterName).toBe('Pacifica');
    expect(batchRes.body.data.results[0].publicView.ownerPhone).toBeUndefined();
    expect(batchRes.body.data.results[1].isHotInventory).toBe(false);
    expect(batchRes.body.data.results[1].publicView).toBeNull();

    // Verify it immediately appears on public rentals feed without private landlord/door/plot fields
    const pubRes = await request(app)
      .get('/api/public/properties/rent')
      .query({ community: 'DAMAC Hills 2' });

    expect(pubRes.status).toBe(200);
    const match = pubRes.body.data.find((p: any) => p.slug === 'dh2-pacifica-302851');
    expect(match).toBeDefined();
    expect(match.subCommunity).toBe('Pacifica');
    expect(match.annualRentAed).toBe(112000);
    expect(match.ownerPhone).toBeUndefined();
    expect(match.doorNumber).toBeUndefined();
    expect(match.plotNumber).toBeUndefined();
    expect(match.sdNumber).toBeUndefined();
  });

  it('sanitizePublicProperty hydrates Akoya compact fields and strips private attributes', () => {
    const dto = sanitizePublicProperty({
      id: 'akoya-1',
      pNumber: '309900',
      projectCode: 122, // Vardon
      statusCode: 1, // Available for Rent
      layoutCode: 'R2-M',
      unitNumber: 'VD-404',
      plotNumber: 'PLOT-7788',
      sdNumber: 'SD-5555',
      ownerPhone: '+971509998877',
      sqft: 1881,
      annualRentAed: 92000,
    });

    expect(dto.community).toBe('DAMAC Hills 2');
    expect(dto.subCommunity).toBe('Vardon');
    expect(dto.bedrooms).toBe(3);
    expect(dto.annualRentAed).toBe(92000);
    expect((dto as any).ownerPhone).toBeUndefined();
    expect((dto as any).plotNumber).toBeUndefined();
    expect((dto as any).unitNumber).toBeUndefined();
    expect((dto as any).sdNumber).toBeUndefined();
  });
});
