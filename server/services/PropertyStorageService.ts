/**
 * PropertyStorageService (AEG-043)
 * Stateful OOP service that normalizes all incoming property & owner payloads
 * through akoyaPmsCodec.fp.ts before persisting to MongoDB via Prisma.
 */

import { prisma } from '../database.js';
import {
  encodePropertyStatus,
  encodeProjectCluster,
  encodeLayout,
  encodeView,
  encodeResponseStatus,
  normalizePhoneE164,
  hydratePropertyForCrm,
  hydratePropertyForPublicWeb,
} from '../../shared/contracts/akoyaPmsCodec.fp.js';

export interface IncomingPropertyPayload {
  userId?: string;
  pNumber?: string;
  title: string;
  description?: string;
  purpose?: string;
  type?: string;
  status?: string | number;
  project?: string | number;
  layout?: string | number;
  view?: string | number;
  areaCode?: number;
  masterProjectCode?: number;
  buildingName?: string;
  price?: number;
  askingPriceAed?: number;
  annualRentAed?: number;
  purchasePriceAed?: number;
  actualAreaSqFt?: number;
  chequesCount?: number;
  furnishedCode?: number;
  location?: string;
  doorNumber?: string;
  plotNumber?: string;
  sdNumber?: string;
  registrationNo?: string;
  municipalityNo?: string;
  dewaPremiseNo?: string;
  dubaiRestOtp?: string;
  ownerName?: string;
  ownerPhone?: string;
  ownerSecondaryPhones?: string[];
  ownerEmail?: string;
  ownerResponseStatus?: string | number;
}

export class PropertyStorageService {
  /**
   * Normalizes and persists a property + deduplicated LandlordProfile (AEG-043).
   */
  async upsertNormalizedProperty(payload: IncomingPropertyPayload) {
    const statusCode = encodePropertyStatus(payload.status);
    const projectCode = encodeProjectCluster(payload.project);
    const layoutCode = encodeLayout(payload.layout);
    const viewCode = encodeView(payload.view);

    const legacyRawMeta: Record<string, unknown> = {};
    if (statusCode === 0 && payload.status) legacyRawMeta.status = payload.status;
    if (projectCode === 0 && payload.project) legacyRawMeta.project = payload.project;
    if (layoutCode === 0 && payload.layout) legacyRawMeta.layout = payload.layout;
    if (viewCode === 0 && payload.view) legacyRawMeta.view = payload.view;

    let landlordProfileId: string | undefined;
    const normalizedPhone = normalizePhoneE164(payload.ownerPhone);
    if (normalizedPhone) {
      const responseStatusCode = encodeResponseStatus(payload.ownerResponseStatus);
      const profile = await prisma.landlordProfile.upsert({
        where: { primaryPhoneE164: normalizedPhone } as any,
        update: {
          fullName: payload.ownerName ?? undefined,
          email: payload.ownerEmail ?? undefined,
          responseStatusCode,
        } as any,
        create: {
          fullName: payload.ownerName ?? 'Unknown Owner',
          primaryPhoneE164: normalizedPhone,
          secondaryPhones: (payload.ownerSecondaryPhones ?? [])
            .map((p: any) => normalizePhoneE164(p))
            .filter((p: any): p is string => Boolean(p)),
          email: payload.ownerEmail ?? null,
          responseStatusCode,
        } as any,
      });
      landlordProfileId = profile.id;
    }

    const data: Record<string, any> = {
      userId: payload.userId ?? '000000000000000000000000',
      pNumber: payload.pNumber ?? null,
      title: payload.title,
      description: payload.description ?? null,
      purpose: payload.purpose ?? 'RENT',
      type: payload.type ?? 'townhouse',
      price: payload.askingPriceAed ?? payload.annualRentAed ?? payload.price ?? 0,
      location: payload.location ?? 'DAMAC Hills 2',
      areaCode: payload.areaCode ?? 1,
      masterProjectCode: payload.masterProjectCode ?? 1,
      projectCode,
      buildingName: payload.buildingName ?? null,
      statusCode,
      layoutCode,
      viewCode,
      actualAreaSqFt: payload.actualAreaSqFt ?? null,
      purchasePriceAed: payload.purchasePriceAed ?? null,
      askingPriceAed: payload.askingPriceAed ?? null,
      annualRentAed: payload.annualRentAed ?? null,
      chequesCount: payload.chequesCount ?? 4,
      furnishedCode: payload.furnishedCode ?? 0,
      doorNumber: payload.doorNumber ?? null,
      plotNumber: payload.plotNumber ?? null,
      sdNumber: payload.sdNumber ?? null,
      registrationNo: payload.registrationNo ?? null,
      municipalityNo: payload.municipalityNo ?? null,
      dewaPremiseNo: payload.dewaPremiseNo ?? null,
      dubaiRestOtp: payload.dubaiRestOtp ?? null,
      landlordProfileId: landlordProfileId ?? null,
      legacyRawMeta: Object.keys(legacyRawMeta).length > 0 ? (legacyRawMeta as any) : undefined,
      schemaCodecVersion: 1,
    };

    let saved;
    if (payload.pNumber) {
      const existing = await prisma.property.findFirst({ where: { pNumber: payload.pNumber } as any });
      saved = existing
        ? await prisma.property.update({ where: { id: existing.id }, data: data as any })
        : await prisma.property.create({ data: data as any });
    } else {
      saved = await prisma.property.create({ data: data as any });
    }

    return {
      crm: hydratePropertyForCrm(saved),
      publicWeb: hydratePropertyForPublicWeb(saved),
    };
  }
}

export const propertyStorageService = new PropertyStorageService();
