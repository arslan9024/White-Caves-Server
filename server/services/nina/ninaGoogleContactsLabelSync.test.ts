import { describe, it, expect } from 'vitest';
import { classifyContactNameAndNotes, findOrUpsertLeadContact } from './ninaGoogleContactsLabelSync.js';

describe('ninaGoogleContactsLabelSync - classifyContactNameAndNotes', () => {
  it('assigns D2 as a separate area label alongside Security', () => {
    const labels = classifyContactNameAndNotes('Gate 2 Security Guard D2');
    expect(labels).toContain('D2');
    expect(labels).toContain('Security');
  });

  it('assigns D2 and Agent for DAMAC Hills 2 agents', () => {
    const labels = classifyContactNameAndNotes('Ali Broker - Damac Hills 2');
    expect(labels).toContain('D2');
    expect(labels).toContain('Agent');
  });

  it('supports multiple role labels (Buyer, Seller, Landlord, Tenant)', () => {
    const labels = classifyContactNameAndNotes('Sara Landlord & Seller DH2', 'also looking as buyer');
    expect(labels).toEqual(expect.arrayContaining(['D2', 'Landlord', 'Seller', 'Buyer']));
  });

  it('returns empty array when no role or area hints match', () => {
    expect(classifyContactNameAndNotes('John Doe')).toEqual([]);
  });

  it('rejects empty input in findOrUpsertLeadContact', async () => {
    await expect(findOrUpsertLeadContact({})).rejects.toThrow(
      'At least one of phone, email, or name is required'
    );
  });
});
