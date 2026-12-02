import type { Model, Types } from 'mongoose';

export interface OfferCommunicationEntry {
  type?: 'email' | 'whatsapp' | 'in_app' | 'call';
  recipient?: string;
  subject?: string;
  message?: string;
  sentAt?: Date;
  status?: 'pending' | 'sent' | 'delivered' | 'read' | 'failed';
}

export interface OfferRecord {
  propertyId: Types.ObjectId | Record<string, unknown>;
  landlordId: Types.ObjectId | Record<string, unknown>;
  tenantId: Types.ObjectId | Record<string, unknown>;
  agentId: Types.ObjectId | Record<string, unknown>;
  monthlyRent: number;
  securityDeposit: number;
  leaseDuration: number;
  chequeFrequency: 'monthly' | 'quarterly' | 'semi-annual' | 'annual';
  noOfCheques: number;
  startDate: Date;
  endDate: Date;
  rentIncreasePercentage: number;
  maintenanceResponsibility: 'landlord' | 'tenant' | 'shared';
  utilities: string;
  specialTerms: string;
  tenantApproved: boolean;
  tenantApprovedAt?: Date;
  tenantApprovalNotes?: string;
  landlordApproved: boolean;
  landlordApprovedAt?: Date;
  landlordApprovalNotes?: string;
  status:
    | 'draft'
    | 'sent_to_tenant'
    | 'tenant_approved'
    | 'tenant_rejected'
    | 'sent_to_landlord'
    | 'landlord_approved'
    | 'landlord_rejected'
    | 'both_approved'
    | 'ready_for_contract'
    | 'contract_generated'
    | 'completed'
    | 'cancelled';
  sentToTenantAt?: Date;
  sentToLandlordAt?: Date;
  completedAt?: Date;
  tenantSignLink?: string;
  landlordSignLink?: string;
  communicationHistory: OfferCommunicationEntry[];
  contractId?: Types.ObjectId;
  notes?: string;
  internalNotes?: string;
  createdAt: Date;
  updatedAt: Date;
}

declare const Offer: Model<OfferRecord>;
export default Offer;
