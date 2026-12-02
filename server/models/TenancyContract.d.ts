import type { HydratedDocument, Model, Types } from 'mongoose';

export interface TenancyContractAuditEntry {
  action?: string;
  performedBy?: Types.ObjectId | string;
  timestamp?: Date;
  details?: string;
  ipAddress?: string;
}

export interface TenancyContractRecord {
  contractId?: Types.ObjectId | null;
  agentId: Types.ObjectId | string;
  status:
    | 'Draft'
    | 'Generated'
    | 'AwaitingSignatures'
    | 'PartiallySignedSignatures'
    | 'FullySigned'
    | 'Rejected'
    | 'Archived';
  propertyInfo: {
    propertyId?: Types.ObjectId | string;
    description?: string;
    address?: string;
    city?: string;
    emirate?: string;
    plotNumber?: string;
    buildingNumber?: string;
    floorNumber?: string;
    unitNumber?: string;
    plotArea?: number;
    unitArea?: number;
    propertyType?: string;
    furnished?: 'Furnished' | 'Unfurnished' | 'Semifurnished';
  };
  landlordInfo: {
    name?: string;
    nationalId?: string;
    passportNumber?: string;
    nationality?: string;
    emiratesId?: string;
    email?: string;
    phone?: string;
    mobileNumber?: string;
    address?: string;
    bankName?: string;
    bankAccountNumber?: string;
    iban?: string;
  };
  tenantInfo: {
    name?: string;
    nationalId?: string;
    passportNumber?: string;
    nationality?: string;
    emiratesId?: string;
    email?: string;
    phone?: string;
    mobileNumber?: string;
    address?: string;
    occupation?: string;
    employer?: string;
    visaNumber?: string;
    visaExpiryDate?: Date;
  };
  contactDetails: {
    landlordContactPerson?: string;
    landlordContactPhone?: string;
    landlordContactEmail?: string;
    tenantContactPerson?: string;
    tenantContactPhone?: string;
    tenantContactEmail?: string;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
  };
  tenancyTerms: {
    leaseStartDate?: Date;
    leaseEndDate?: Date;
    leasePeriodMonths?: number;
    renewalOption?: 'Yes' | 'No' | 'Negotiable';
    renewalTermMonths?: number;
    rentAmount?: number;
    rentCurrency?: string;
    securityDeposit?: number;
    maintenanceFees?: number;
    maintenanceIncludedIn?: string;
    utilities?: {
      water?: boolean;
      electricity?: boolean;
      gas?: boolean;
      internet?: boolean;
      chiller?: boolean;
    };
    paymentMethod?: string;
    paymentDay?: number;
    maintenanceResponsibility?: string;
    breakTerms?: string;
    allowedActivities?: string;
    restrictions?: string;
    damageResponsibility?: string;
  };
  signatures: {
    landlordSignature?: {
      signed?: boolean;
      signedAt?: Date;
      signatureData?: string;
      ipAddress?: string;
      userAgent?: string;
      signatureToken?: string;
    };
    tenantSignature?: {
      signed?: boolean;
      signedAt?: Date;
      signatureData?: string;
      ipAddress?: string;
      userAgent?: string;
      signatureToken?: string;
    };
  };
  pdfDocument?: {
    generatedAt?: Date;
    pdfUrl?: string;
    fileName?: string;
    fileSize?: number;
    documentHash?: string;
  };
  auditTrail: TenancyContractAuditEntry[];
  notes?: string;
  attachments: Array<{
    fileName?: string;
    fileUrl?: string;
    uploadedAt?: Date;
    uploadedBy?: Types.ObjectId | string;
  }>;
  createdAt: Date;
  updatedAt: Date;
  createdBy?: Types.ObjectId | string;
  tenancyStartYear?: number;
  tenancyStartMonth?: number;
  referenceNumber?: string;
  ejariRegisteringOffice?: string;
  isFullySigned?(): boolean;
  getSignatureStatus?(): {
    landlordSigned: boolean;
    tenantSigned: boolean;
    bothSigned: boolean;
    signedAt: { landlord?: Date; tenant?: Date };
  };
  addAuditEntry?(action: string, performedBy: unknown, details: string, ipAddress?: string): void;
}

export interface TenancyContractStatics {
  createDraft(
    agentId: unknown,
    formData: Partial<TenancyContractRecord>
  ): HydratedDocument<TenancyContractRecord>;
}

declare const TenancyContract: Model<TenancyContractRecord> & TenancyContractStatics;
export default TenancyContract;
