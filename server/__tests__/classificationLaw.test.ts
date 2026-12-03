import { describe, it, expect, vi } from 'vitest';
import {
  resolveMaxClearance,
  hasRequiredClearance,
  toPublicPropertyDto,
  toInternalPropertyDto,
  toConfidentialPropertyDto,
  toInternalLeadDto,
  toConfidentialLeadDto,
} from '../services/security/classificationPolicy.fp';
import { requireClassification, CLASSIFICATION_HEADER } from '../middleware/classificationGuard';

describe('AEG-051: 3-Tier Need-to-Know & Fail-Closed Allowlist Law', () => {
  const mockRawProperty = {
    id: 'prop-1',
    title: 'Marina Gate Penthouse',
    cluster: 'Marina Gate',
    community: 'Dubai Marina',
    propertyType: 'APARTMENT',
    purpose: 'SALE',
    priceAed: 8500000,
    bedrooms: 4,
    bathrooms: 5,
    areaSqFt: 4200,
    mediaUrls: ['https://cdn.whitecaves.com/1.jpg'],
    reraOrn: 'ORN-12345',
    trakheesiPermitNo: 'TRK-999',
    unitNumber: 'PH-4201',
    assignedAgentId: 'agent-7',
    departmentCode: 'DEPT-01',
    status: 'ACTIVE',
    ownerName: 'Sheikh Zayed Al Nahyan',
    ownerPhone: '+971501234567',
    ownerEmail: 'owner@private.ae',
    dewaNumber: 'DEWA-888777',
    plotNumber: 'PLOT-33',
    municipalityNumber: 'MUN-44',
    commissionAed: 170000,
    // Injected rogue DB column
    secretInternalMargin: 999999,
  };

  it('projects PUBLIC property DTOs fail-closed with zero INTERNAL/CONFIDENTIAL/rogue keys', () => {
    const dto = toPublicPropertyDto(mockRawProperty);
    expect(dto.id).toBe('prop-1');
    expect(dto.cluster).toBe('Marina Gate');
    expect(dto).not.toHaveProperty('unitNumber');
    expect(dto).not.toHaveProperty('ownerName');
    expect(dto).not.toHaveProperty('ownerPhone');
    expect(dto).not.toHaveProperty('dewaNumber');
    expect(dto).not.toHaveProperty('plotNumber');
    expect(dto).not.toHaveProperty('secretInternalMargin');
  });

  it('projects INTERNAL property DTOs without CONFIDENTIAL owner PII or rogue keys', () => {
    const dto = toInternalPropertyDto(mockRawProperty);
    expect(dto.unitNumber).toBe('PH-4201');
    expect(dto).not.toHaveProperty('ownerName');
    expect(dto).not.toHaveProperty('ownerPhone');
    expect(dto).not.toHaveProperty('dewaNumber');
    expect(dto).not.toHaveProperty('secretInternalMargin');
  });

  it('projects CONFIDENTIAL property DTOs for MD while still stripping rogue keys', () => {
    const dto = toConfidentialPropertyDto(mockRawProperty);
    expect(dto.ownerName).toBe('Sheikh Zayed Al Nahyan');
    expect(dto.dewaNumber).toBe('DEWA-888777');
    expect(dto).not.toHaveProperty('secretInternalMargin');
  });

  it('projects INTERNAL lead DTOs without passport/bankDetails', () => {
    const dto = toInternalLeadDto({
      id: 'lead-1',
      name: 'John Doe',
      phone: '+971500000000',
      passportOrEmiratesId: '784-1990-1234567-1',
      bankDetails: 'IBAN-AE0000',
    });
    expect(dto.id).toBe('lead-1');
    expect(dto).not.toHaveProperty('phone');
    expect(dto).not.toHaveProperty('passportOrEmiratesId');
    expect(dto).not.toHaveProperty('bankDetails');

    const conf = toConfidentialLeadDto({
      id: 'lead-1',
      name: 'John Doe',
      phone: '+971500000000',
      passportOrEmiratesId: '784-1990-1234567-1',
      bankDetails: 'IBAN-AE0000',
    });
    expect(conf.passportOrEmiratesId).toBe('784-1990-1234567-1');
  });

  it('resolves max clearance accurately by role', () => {
    expect(resolveMaxClearance(null)).toBe('PUBLIC');
    expect(resolveMaxClearance({ role: 'AGENT' })).toBe('INTERNAL');
    expect(resolveMaxClearance({ role: 'DIRECTOR' })).toBe('INTERNAL');
    expect(resolveMaxClearance({ role: 'MD' })).toBe('CONFIDENTIAL');
    expect(hasRequiredClearance({ role: 'AGENT' }, 'CONFIDENTIAL')).toBe(false);
    expect(hasRequiredClearance({ role: 'MD' }, 'CONFIDENTIAL')).toBe(true);
  });

  it('enforces 403 on CONFIDENTIAL routes for INTERNAL staff and sets X-Data-Classification', () => {
    const req = { user: { id: 'emp-1', role: 'AGENT' }, method: 'GET', originalUrl: '/api/finance/ledger' } as never;
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));
    const setHeader = vi.fn();
    const res = { setHeader, status } as never;
    const next = vi.fn();

    requireClassification('CONFIDENTIAL')(req, res, next);

    expect(setHeader).toHaveBeenCalledWith(CLASSIFICATION_HEADER, 'CONFIDENTIAL');
    expect(status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('allows MD on CONFIDENTIAL routes and emits audit log', () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const req = { user: { id: 'md-1', role: 'MD' }, method: 'GET', originalUrl: '/api/finance/ledger' } as never;
    const setHeader = vi.fn();
    const res = { setHeader } as never;
    const next = vi.fn();

    requireClassification('CONFIDENTIAL')(req, res, next);

    expect(setHeader).toHaveBeenCalledWith(CLASSIFICATION_HEADER, 'CONFIDENTIAL');
    expect(next).toHaveBeenCalled();
    expect(infoSpy).toHaveBeenCalled();
    infoSpy.mockRestore();
  });
});
