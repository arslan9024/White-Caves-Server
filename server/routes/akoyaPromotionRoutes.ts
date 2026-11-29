/**
 * server/routes/akoyaPromotionRoutes.ts
 * White Caves Real Estate LLC — Akoya PMS Batch Promotion API
 * POST /api/akoya/promote-batch — Run sheet rows through GorahaAkoyaPromotionService + persist
 * Strictly < 350 lines (AEG-042 compliant)
 */

import { Router, type Request, type Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { GorahaAkoyaPromotionService, type PromotionRequest } from '../../src/services/GorahaAkoyaPromotionService.js';
import { prisma } from '../database.js';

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
    const { units } = req.body as { units: PromotionRequest[] };

    if (!Array.isArray(units) || units.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'units must be a non-empty array of PromotionRequest objects',
      });
    }

    const results = await Promise.all(
      units.map(async (unit) => {
        // 1. Run codec + promotion (pure compute)
        const result = GorahaAkoyaPromotionService.promoteToHotInventory(unit);

        // 2. Persist hot inventory to Prisma (non-blocking on fail)
        let vaultId: string | null = null;
        if (result.isHotInventory && db.property?.upsert) {
          try {
            const normalized = GorahaAkoyaPromotionService.normalizeRecord(unit);
            const cleanPhone = String(unit.ownerPhone || '').replace(/\D/g, '');
            const slug = `dh2-${result.clusterName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${unit.pNumber.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

            const persisted = await db.property.upsert({
              where: { slug },
              create: {
                slug,
                pNumber: normalized.pNumber,
                projectCode: String(normalized.projectCode),
                statusCode: String(normalized.statusCode),
                layoutCode: normalized.layoutCode,
                promotedFromSheet: (unit as any).promotedFromSheet ?? true,
                title: `${result.clusterName} — Unit ${unit.pNumber}`,
                description: `Imported via GorahaBot Akoya PMS codec. Owner: ${unit.ownerName || `+${cleanPhone}`}`,
                purpose: 'RENT',
                type: 'townhouse',
                status: 'AVAILABLE',
                price: normalized.askingRentAed || 95000,
                annualRentAed: normalized.askingRentAed || 95000,
                rentalPrice: normalized.askingRentAed || 95000,
                currency: 'AED',
                bedrooms: result.publicView?.bedrooms ?? 3,
                bathrooms: Math.max(2, result.publicView?.bedrooms ?? 3),
                sqft: normalized.actualAreaSqFt,
                area: 'DAMAC Hills 2',
                community: 'DAMAC Hills 2',
                subCommunity: result.clusterName,
                location: `${result.clusterName}, DAMAC Hills 2, Dubai`,
                inventoryStage: 'hot_promoted',
                availabilityDate: new Date(),
                agentName: 'AI Mary (MGR-06-1) — GorahaBot Sheet Import',
                amenities: ['Community Pool', 'Covered Parking', 'Private Garden'],
                images: [],
              },
              update: {
                status: 'AVAILABLE',
                price: normalized.askingRentAed || 95000,
                annualRentAed: normalized.askingRentAed || 95000,
                rentalPrice: normalized.askingRentAed || 95000,
                inventoryStage: 'hot_promoted',
                promotedFromSheet: (unit as any).promotedFromSheet ?? true,
                availabilityDate: new Date(),
              },
            });
            vaultId = persisted?.id ?? null;
          } catch {
            // Non-blocking — promotion result still returned
          }
        }

        return { ...result, vaultId };
      })
    );

    const hotCount = results.filter((r) => r.isHotInventory).length;
    const persistedCount = results.filter((r) => r.vaultId).length;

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
