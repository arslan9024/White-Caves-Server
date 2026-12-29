import { Types } from 'mongoose';

export interface LeanPortfolioProperty {
  _id: Types.ObjectId;
  propertyId: string;
  unitNumber: string;
  clusterId: string;
  builtUpArea: number;
  serviceCharges: number;
  occupancyStatusId: string;
  availabilityStatusIds: string[];
}

export interface LeanPortfolioContract {
  _id: Types.ObjectId;
  propertyId: string;
  status?: string;
  contractAmount: number;
  contractStartDate?: Date;
  contractExpiryDate: Date;
  paymentSchedule: {
    totalCheques?: number;
  };
}

export interface LeanPortfolioCommission {
  _id: Types.ObjectId;
  status: 'pending' | 'earned' | 'paid' | 'cancelled' | 'processing';
  propertyType: string;
  commissionAmount: number;
  earnedDate: Date;
}

export interface LeanDealDoc {
  _id: Types.ObjectId;
  salePrice?: number;
  status: string;
}

export type LeanPropertyDoc = LeanPortfolioProperty;
export type LeanTenancyDoc = LeanPortfolioContract;
export type LeanCommissionDoc = LeanPortfolioCommission;
