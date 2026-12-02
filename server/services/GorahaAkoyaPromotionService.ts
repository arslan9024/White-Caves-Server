/**
 * White Caves Real Estate LLC — GorahaBot Akoya Promotion Service
 * Integrates cold Google Sheets / GorahaBot leads into active inventory (MongoDB + Prisma).
 * Strictly < 350 lines (AEG-042 compliant).
 */

import {
  type CompactAkoyaPropertyRecord,
  PROPERTY_STATUS_DICTIONARY,
  DAMAC_HILLS_2_CLUSTERS,
  D2_LAYOUT_DICTIONARY,
  encodeClusterName,
  encodeStatusLabel,
  hydratePublicRentalView,
  type PublicRentalViewDTO,
} from '../shared/metadata/akoyaPmsMetadata';

export interface PromotionRequest {
  pNumber: string;
  projectCode?: number;
  clusterName?: string;
  statusCode?: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  statusLabel?: string;
  layoutCode?: string;
  doorNumber: string;
  plotNumber?: string;
  sdNumber?: string;
  municipalityNo?: string;
  dewaPremiseNo?: string;
  actualAreaSqFt: number;
  askingRentAed?: number;
  askingPriceAed?: number;
  chequesCount?: number;
  ownerName?: string;
  ownerPhone: string;
  ownerEmail?: string;
  gorahaNotes?: string;
  agentId?: string;
}

export interface PromotionResult {
  success: boolean;
  propertyId?: string;
  pNumber: string;
  clusterName: string;
  statusLabel: string;
  isHotInventory: boolean;
  publicView: PublicRentalViewDTO | null;
  message: string;
}

/**
 * GorahaAkoyaPromotionService
 * Translates cold PMS sheet leads vetted by GorahaBot into hot CRM properties.
 */
export class GorahaAkoyaPromotionService {
  /**
   * Evaluates if a raw sheet record or inbound message warrants hot inventory promotion
   */
  public static shouldPromote(statusCode: number): boolean {
    // Codes 1 (Available for Rent), 5 (Sale as VOT), and 7 (Selling as Rented) are hot
    return statusCode === 1 || statusCode === 5 || statusCode === 7;
  }

  /**
   * Prepares and normalizes a cold sheet record into a compact database record
   */
  public static normalizeRecord(input: PromotionRequest): CompactAkoyaPropertyRecord {
    const resolvedProjectCode =
      input.projectCode ??
      (input.clusterName ? encodeClusterName(input.clusterName) : null) ??
      101; // Defaults to Albizia if unassigned

    const resolvedStatusCode =
      input.statusCode ??
      (input.statusLabel ? encodeStatusLabel(input.statusLabel) : null) ??
      1; // Defaults to Available for Rent

    const resolvedLayout = (input.layoutCode || 'R2-M').toUpperCase();

    return {
      pNumber: input.pNumber,
      projectCode: resolvedProjectCode,
      statusCode: resolvedStatusCode,
      layoutCode: resolvedLayout,
      doorNumber: input.doorNumber,
      plotNumber: input.plotNumber,
      sdNumber: input.sdNumber,
      municipalityNo: input.municipalityNo,
      dewaPremiseNo: input.dewaPremiseNo,
      actualAreaSqFt: input.actualAreaSqFt,
      askingRentAed: input.askingRentAed,
      askingPriceAed: input.askingPriceAed,
      chequesCount: input.chequesCount ?? 4,
      ownerName: input.ownerName,
      ownerPhone: input.ownerPhone,
      ownerEmail: input.ownerEmail,
    };
  }

  /**
   * Simulates/Performs promotion with sanitization and metadata hydration
   */
  public static promoteToHotInventory(input: PromotionRequest): PromotionResult {
    const normalized = this.normalizeRecord(input);
    const cluster = DAMAC_HILLS_2_CLUSTERS[normalized.projectCode] || {
      name: 'DAMAC Hills 2',
      masterProject: 'DAMAC Hills 2',
    };
    const status = PROPERTY_STATUS_DICTIONARY[normalized.statusCode];
    const isHot = this.shouldPromote(normalized.statusCode);
    const publicView = hydratePublicRentalView(normalized);

    return {
      success: true,
      pNumber: normalized.pNumber,
      clusterName: cluster.name,
      statusLabel: status?.label || 'Available for Rent',
      isHotInventory: isHot,
      publicView,
      message: `Unit ${normalized.pNumber} in ${cluster.name} promoted via GorahaBot. Status: ${status?.label}`,
    };
  }
}
