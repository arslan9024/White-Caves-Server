/**
 * server/routes/akoyaPromotionRoutes.ts
 * White Caves Real Estate LLC — Akoya PMS Batch Promotion API
 * POST /api/akoya/promote-batch — Run sheet rows through GorahaAkoyaPromotionService + persist
 * Strictly < 350 lines (AEG-042 compliant)
 */

import { Router, type Request, type Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import {
  GorahaAkoyaPromotionService,
  type PromotionRequest,
} from '../services/GorahaAkoyaPromotionService.js';
import { prisma } from '../database.js';
import { sanitizePublicProperty } from '../services/leasing/publicLeasingSanitizer.js';
import { invalidatePropertyCache } from '../services/cacheInvalidation.js';
import { inMemoryProperties } from './publicLeasing.js';

type BatchPromotionUnit = PromotionRequest & { promotedFromSheet?: boolean };

const router = Router();
const db = prisma as any;

/**
 * POST /api/akoya/promote-batch
 * Body: { units: PromotionRequest[] }
 * Returns per-unit promotion results + persistence summary
 */
router.post(
  '/promote-batch',
  asyncHandler(async (req: Request, res: Response) => {
    const { units } = (req.body || {}) as { units?: BatchPromotionUnit[] };

    if (!Array.isArray(units) || units.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'units must be a non-empty array of PromotionRequest objects',
      });
    }

    const now = new Date();
    let ownerUserId: string | null =
      (req as any).user?.id || (req as any).user?.userId || null;
    if (!ownerUserId && db.user?.findFirst) {
      const fallbackUser = await db.user.findFirst({ select: { id: true } }).catch(() => null);
      ownerUserId = fallbackUser?.id ?? null;
    }

    const results = await Promise.all(
      units.map(async (unit: any) => {
        const result = GorahaAkoyaPromotionService.promoteToHotInventory(unit);
        let vaultId: string | null = null;

        if (result.isHotInventory) {
          const normalized = GorahaAkoyaPromotionService.normalizeRecord(unit);
          const cleanPhone = String(unit.ownerPhone || '').replace(/\D/g, '');
          const slug = `dh2-${result.clusterName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${normalized.pNumber.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
          const rentAed = normalized.askingRentAed || 95000;
          const bedrooms = result.publicView?.bedrooms ?? 3;
          const promotedFromSheet = Boolean(unit.promotedFromSheet ?? true);
          const numericLayoutCode =
            typeof normalized.layoutCode === 'number' && Number.isFinite(normalized.layoutCode)
              ? normalized.layoutCode
              : parseInt(String(normalized.layoutCode || 0), 10) || 0;

          const propertyData = {
            slug,
            pNumber: normalized.pNumber,
            projectCode: normalized.projectCode,
            statusCode: normalized.statusCode,
            layoutCode: numericLayoutCode,
            sdNumber: normalized.sdNumber ?? null,
            promotedFromSheet,
            promotedAt: now,
            title: `${bedrooms}BR ${result.publicView?.layoutLabel || 'Townhouse'} in ${result.clusterName}, DAMAC Hills 2`,
            description: `Verified Akoya PMS unit in ${result.clusterName}, DAMAC Hills 2. Imported via GorahaBot.`,
            purpose: 'RENT',
            type: (result.publicView?.propertyType || 'TOWNHOUSE').toLowerCase(),
            status: 'AVAILABLE',
            price: rentAed,
            annualRentAed: rentAed,
            rentalPrice: rentAed,
            chequesCount: normalized.chequesCount ?? 4,
            currency: 'AED',
            bedrooms,
            bathrooms: Math.max(2, bedrooms),
            sqft: normalized.actualAreaSqFt,
            area: 'DAMAC Hills 2',
            community: 'DAMAC Hills 2',
            subCommunity: result.clusterName,
            location: `${result.clusterName}, DAMAC Hills 2, Dubai`,
            inventoryStage: 'hot_promoted',
            availabilityDate: now,
            agentName: 'AI Mary (MGR-06-1) — GorahaBot Sheet Import',
            amenities: ['Community Pool', 'Covered Parking', 'Private Garden'],
            images: [],
          };

          if (db.property?.upsert && ownerUserId) {
            try {
              const persisted = await db.property.upsert({
                where: { slug },
                create: {
                  ...propertyData,
                  user: { connect: { id: ownerUserId } },
                },
                update: {
                  projectCode: normalized.projectCode,
                  statusCode: normalized.statusCode,
                  layoutCode: numericLayoutCode,
                  status: 'AVAILABLE',
                  price: rentAed,
                  annualRentAed: rentAed,
                  rentalPrice: rentAed,
                  inventoryStage: 'hot_promoted',
                  promotedFromSheet,
                  promotedAt: now,
                  availabilityDate: now,
                },
              });
              vaultId = persisted?.id ?? null;
            } catch {
              // Non-blocking — promotion result still returned & cached in memory
            }
          }

          if (result.publicView) {
            const sanitized = sanitizePublicProperty({
              ...propertyData,
              id: vaultId || slug,
              ownerPhone: cleanPhone, // stripped inside sanitizePublicProperty
            });
            const existingIdx = inMemoryProperties.findIndex((p: any) => p.slug === sanitized.slug);
            if (existingIdx >= 0) {
              inMemoryProperties[existingIdx] = sanitized;
            } else {
              inMemoryProperties.unshift(sanitized);
            }
          }
        }

        return { ...result, vaultId };
      })
    );

    const hotCount = results.filter((r: any) => r.isHotInventory).length;
    const persistedCount = results.filter((r: any) => r.vaultId).length;
    if (hotCount > 0) {
      await invalidatePropertyCache().catch(() => undefined);
    }

    return res.json({
      success: true,
      data: {
        total: units.length,
        hotInventory: hotCount,
        persisted: persistedCount,
        results,
      },
    });
  })
);

export default router;
