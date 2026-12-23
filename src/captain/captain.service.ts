import {
  buildInventoryItemFromLead,
  normalizeLookupQuery,
  projectOwnerResult,
} from './captain.fp';
import type {
  CaptainInventoryItem,
  CaptainLeadRecord,
  CaptainLeadStatus,
  CaptainOwnerLookupQuery,
  CaptainOwnerResult,
  CaptainServiceResult,
} from './captain.types';

export interface CaptainRepository {
  findPropertyOwner(query: CaptainOwnerLookupQuery): Promise<CaptainOwnerResult | null>;
  claimLead(owner: CaptainOwnerResult, assignedTo: string): Promise<CaptainLeadRecord>;
  listLeads(assignedTo: string): Promise<CaptainLeadRecord[]>;
  updateLeadStatus(
    leadId: string,
    status: CaptainLeadStatus,
  ): Promise<{ lead: CaptainLeadRecord; inventory: CaptainInventoryItem | null } | null>;
  listInventory(purpose: 'RENT' | 'SALE'): Promise<CaptainInventoryItem[]>;
}

export class CaptainPortalService {
  constructor(private readonly repo: CaptainRepository) {}

  async lookupOwner(
    rawQuery: Partial<CaptainOwnerLookupQuery>,
  ): Promise<CaptainServiceResult<CaptainOwnerResult>> {
    const query = normalizeLookupQuery(rawQuery);
    const owner = await this.repo.findPropertyOwner(query);
    if (!owner) {
      return { ok: false, status: 'NOT_FOUND', error: 'No matching property owner found.' };
    }
    return { ok: true, status: 'FOUND', data: projectOwnerResult({ id: owner.propertyId, ...owner, ownerPhone: owner.ownerMobile }) };
  }

  async claimLead(
    owner: CaptainOwnerResult,
    assignedTo: string,
  ): Promise<CaptainServiceResult<CaptainLeadRecord>> {
    const lead = await this.repo.claimLead(owner, assignedTo);
    return { ok: true, status: 'CLAIMED', data: lead };
  }

  async getMyLeads(assignedTo: string): Promise<CaptainServiceResult<CaptainLeadRecord[]>> {
    const leads = await this.repo.listLeads(assignedTo);
    return { ok: true, status: 'OK', data: leads };
  }

  async updateLeadStatus(
    leadId: string,
    status: CaptainLeadStatus,
  ): Promise<CaptainServiceResult<{ lead: CaptainLeadRecord; inventory: CaptainInventoryItem | null }>> {
    const updated = await this.repo.updateLeadStatus(leadId, status);
    if (!updated) {
      return { ok: false, status: 'NOT_FOUND', error: 'Lead not found.' };
    }
    const inventory = updated.inventory ?? buildInventoryItemFromLead(updated.lead);
    return { ok: true, status: 'UPDATED', data: { lead: updated.lead, inventory } };
  }

  async getInventory(purpose: 'RENT' | 'SALE'): Promise<CaptainServiceResult<CaptainInventoryItem[]>> {
    const items = await this.repo.listInventory(purpose);
    return { ok: true, status: 'OK', data: items };
  }
}
