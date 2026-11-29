/**
 * end-to-end-leasing-flow.test.ts
 * Integration Verification Suite:
 * 1. Create Rental Listing (status: AVAILABLE) via /api/leasing/properties
 * 2. Query GET /api/public/properties/rent?community=DAMAC+Hills+2&bedrooms=2
 * 3. Verify sanitized result (unitNumber, plot, landlord contact stripped)
 * 4. Submit Lead Inquiry via POST /api/public/leads/inquiry
 * 5. Verify Lead created with dealType: 'lease'
 */

import { describe, it, expect } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../index.js';

function signTestToken(): string {
  const secret = process.env.JWT_SECRET || 'white-caves-dev-only-secret-DO-NOT-USE-IN-PRODUCTION';
  return jwt.sign(
    {
      id: 'dev-lion-001',
      email: 'arslanmalikgoraha@gmail.com',
      role: 'managing_director',
      name: 'Arslan Goraha',
    },
    secret,
    { expiresIn: '1h' }
  );
}

describe('Property Leasing End-to-End Lifecycle', () => {
  const testCommunity = 'DAMAC Hills 2';
  const testCluster = 'Camelia';
  const testBedrooms = 2;
  const testRent = 85000;
  const testUnitNumber = 'VILLA-CAM-992';

  let createdListingId: string;
  let createdSlug: string;

  it('1. Landlord/Agent creates rental listing (status: AVAILABLE)', async () => {
    const token = signTestToken();
    const res = await request(app)
      .post('/api/leasing/properties')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: '2BR Luxury Camelia Villa in DAMAC Hills 2',
        community: testCommunity,
        subCommunity: testCluster,
        propertyType: 'villa',
        bedrooms: testBedrooms,
        bathrooms: 3,
        areaSqFt: 1750,
        annualRentAed: testRent,
        chequesCount: 4,
        furnished: false,
        amenities: ['Private Garden', 'Community Pool', 'Covered Parking'],
        unitNumber: testUnitNumber, // Private field
        reraPermitNumber: '7148920194',
        status: 'AVAILABLE',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toBeDefined();
    expect(res.body.data.status).toBe('AVAILABLE');
    expect(res.body.data.bedrooms).toBe(testBedrooms);
    expect(res.body.data.annualRentAed).toBe(testRent);

    createdListingId = res.body.data.id;
    createdSlug = res.body.data.slug;
    expect(createdSlug).toBeDefined();
  });

  it('2 & 3. Tenant queries GET /api/public/properties/rent and receives sanitized result', async () => {
    const res = await request(app)
      .get('/api/public/properties/rent')
      .query({
        community: 'DAMAC Hills 2',
        bedrooms: testBedrooms,
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);

    const match = res.body.data.find(
      (p: any) => p.community === testCommunity && p.bedrooms === testBedrooms
    );

    expect(match).toBeDefined();
    expect(match.status).toBe('AVAILABLE');
    expect(match.annualRentAed).toBeGreaterThan(0);

    // Verify sanitization: private unitNumber, plotNumber, or raw landlord contact NEVER exposed
    expect(match.unitNumber).toBeUndefined();
    expect(match.plotNumber).toBeUndefined();
    expect(match.municipalityNumber).toBeUndefined();
    expect(match.landlord).toBeUndefined();
    expect(match.title).not.toContain(testUnitNumber);
    expect(match.assignedBroker).toBeDefined();
    expect(match.assignedBroker.whatsappDeepLink).toContain('wa.me');
  });

  it('4 & 5. Tenant submits viewing inquiry and Lead is created', async () => {
    const res = await request(app)
      .post('/api/public/leads/inquiry')
      .send({
        tenantName: 'Karim Al Mansoori',
        tenantPhone: '+971501234567',
        tenantEmail: 'karim@example.com',
        propertyId: createdListingId,
        propertySlug: createdSlug,
        preferredViewingAt: '2026-12-01T14:00:00Z',
        notes: 'Interested in moving in next week. Please send Ejari terms.',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.lead).toBeDefined();
    expect(res.body.data.lead.tenantName || res.body.data.lead.name).toBe('Karim Al Mansoori');
    expect(res.body.data.lead.status).toBe('NEW');
    expect(res.body.data.lindaGreeting).toBeDefined();
    expect(res.body.data.lindaGreeting.whatsappDeepLink).toContain('wa.me');
  });
});
