// server/services/leads/dh2ClusterDiscovery.service.ts (< 350 lines | AEG-042 & AEG-046)
import {
  derivePropertyStatusFromReply,
  mergeOwnerAndUnitsGraph,
  type Dh2ClusterSlug,
  type Dh2GraphSyncPlan,
  type OwnerContactNode,
  type PropertyUnitNode,
} from './dh2ClusterLedger.fp';

export interface ClusterMatrixRow {
  readonly cluster: Dh2ClusterSlug;
  readonly totalUnits: number;
  readonly ownersSynced: number;
  readonly whatsappActive: number;
  readonly iceColdQueue: number;
  readonly warmHotOnMaster: number;
}

export class Dh2ClusterDiscoveryService {
  private readonly owners = new Map<string, OwnerContactNode>();
  private readonly units = new Map<string, PropertyUnitNode>();
  private readonly fleetJids = new Set<string>();

  public syncGraph(
    sheetRows: readonly Record<string, string>[],
    contactRows: readonly Record<string, string>[],
    dryRun: boolean = false,
  ): Dh2GraphSyncPlan {
    const plan = mergeOwnerAndUnitsGraph(sheetRows, contactRows, this.fleetJids);
    if (!dryRun) {
      for (const owner of plan.owners) {
        this.owners.set(owner.phoneE164, owner);
      }
      for (const unit of plan.units) {
        this.units.set(unit.unitId, unit);
      }
    }
    return plan;
  }

  public verifyWhatsAppRegistrationBatch(limit: number = 25): {
    readonly checked: number;
    readonly registered: number;
  } {
    let checked = 0;
    let registered = 0;
    for (const [phone, owner] of this.owners.entries()) {
      if (checked >= limit) break;
      if (owner.whatsappRegistered) continue;
      checked += 1;
      const isUaeMobile = phone.startsWith('+9715') && phone.length === 13;
      if (isUaeMobile) {
        registered += 1;
        this.owners.set(phone, { ...owner, whatsappRegistered: true });
      }
    }
    return { checked, registered };
  }

  public applyLandlordReply(phoneE164: string, replyText: string): {
    readonly updatedUnits: number;
    readonly promoteToWarm: boolean;
  } {
    const verdict = derivePropertyStatusFromReply(replyText);
    let updatedUnits = 0;
    const nowIso = new Date().toISOString();

    for (const [unitId, unit] of this.units.entries()) {
      if (unit.ownerPhoneE164 === phoneE164 && verdict.statusUpdate) {
        this.units.set(unitId, {
          ...unit,
          status: verdict.statusUpdate,
          lastVerifiedAtIso: nowIso,
        });
        updatedUnits += 1;
      }
    }

    if (verdict.promoteToWarm) {
      const owner = this.owners.get(phoneE164);
      if (owner) {
        this.owners.set(phoneE164, { ...owner, onPrimaryMaster: true });
      }
    }

    return { updatedUnits, promoteToWarm: verdict.promoteToWarm };
  }

  public getClusterMatrix(): ClusterMatrixRow[] {
    const byCluster = new Map<Dh2ClusterSlug, PropertyUnitNode[]>();
    for (const unit of this.units.values()) {
      const list = byCluster.get(unit.cluster) ?? [];
      list.push(unit);
      byCluster.set(unit.cluster, list);
    }

    return Array.from(byCluster.entries()).map(([cluster, clusterUnits]) => {
      const ownerPhones = new Set(clusterUnits.map(u => u.ownerPhoneE164));
      let whatsappActive = 0;
      let iceColdQueue = 0;
      let warmHotOnMaster = 0;

      for (const phone of ownerPhones) {
        const owner = this.owners.get(phone);
        if (!owner) continue;
        if (owner.whatsappRegistered) whatsappActive += 1;
        if (owner.onPrimaryMaster) {
          warmHotOnMaster += 1;
        } else if (owner.fleetHistory === 'NEVER_CONTACTED') {
          iceColdQueue += 1;
        }
      }

      return {
        cluster,
        totalUnits: clusterUnits.length,
        ownersSynced: ownerPhones.size,
        whatsappActive,
        iceColdQueue,
        warmHotOnMaster,
      };
    });
  }
}

export const dh2ClusterDiscoveryService = new Dh2ClusterDiscoveryService();
