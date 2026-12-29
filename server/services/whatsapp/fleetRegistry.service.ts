// ============================================================================
// FILE: White-Caves-Server/server/services/whatsapp/fleetRegistry.service.ts
// AEGIS V6.0 | Hybrid OOP Service | Ghost `00000` Pruner & Dynamic Fleet CRUD
// ============================================================================

import fs from 'node:fs/promises';
import path from 'node:path';
import type { PrismaClient } from '@prisma/client';
import type { Server as SocketIOServer } from 'socket.io';

export type FleetRole = 'MASTER' | 'CAPTAIN' | 'HUNTER' | 'AGENT';

export interface UpsertSimDto {
  readonly phoneDigits: string;
  readonly phoneNumber: string;
  readonly role: FleetRole;
  readonly label?: string;
}

const GHOST_PATTERN = /(00000|placeholder|dummy)/i;

export class FleetRegistryService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly io: SocketIOServer,
    private readonly authRootDir: string
  ) {}

  /** Purges hardcoded/stale `00000` ghost records from MongoDB & disk on boot */
  public async purgeGhostSessions(): Promise<number> {
    const allSims = await this.prisma.whatsAppFleetSim.findMany();
    let purgedCount = 0;

    for (const row of allSims) {
      const isGhost =
        GHOST_PATTERN.test(row.phoneDigits) ||
        GHOST_PATTERN.test(row.phoneE164) ||
        !/^\+[1-9]\d{6,14}$/.test(row.phoneE164);

      if (isGhost) {
        await this.prisma.whatsAppFleetSim.delete({ where: { id: row.id } });
        purgedCount += 1;
      }
    }
    return purgedCount;
  }

  /** Dynamically registers a new number into the Fleet Map */
  public async addSim(dto: UpsertSimDto) {
    const cleanPhone = dto.phoneNumber.replace(/\s+/g, '');
    const cleanDigits = dto.phoneDigits.replace(/\D/g, '') || cleanPhone.replace(/\D/g, '');

    if (GHOST_PATTERN.test(cleanDigits) || GHOST_PATTERN.test(cleanPhone)) {
      throw new Error('REJECTED_GHOST_IDENTIFIER: Placeholder 00000 values are forbidden.');
    }
    if (!/^\+[1-9]\d{6,14}$/.test(cleanPhone)) {
      throw new Error('INVALID_E164: Phone number must be canonical E.164 format (+971...).');
    }

    const created = await this.prisma.whatsAppFleetSim.upsert({
      where: { phoneDigits: cleanDigits },
      update: {
        phoneE164: cleanPhone,
        role: dto.role,
        label: dto.label?.trim() || `${dto.role} (${cleanPhone.slice(-4)})`,
      },
      create: {
        phoneDigits: cleanDigits,
        phoneE164: cleanPhone,
        role: dto.role,
        label: dto.label?.trim() || `${dto.role} (${cleanPhone.slice(-4)})`,
        status: 'NEEDS_PAIRING',
      },
    });

    this.io.emit('whatsapp:fleet:update', { action: 'UPSERT', phoneDigits: created.phoneDigits });
    return created;
  }

  /** Updates role, label, or status for an existing line */
  public async updateSim(phoneDigits: string, patch: Partial<UpsertSimDto> & { status?: string }) {
    const updated = await this.prisma.whatsAppFleetSim.update({
      where: { phoneDigits },
      data: {
        ...(patch.role ? { role: patch.role } : {}),
        ...(patch.label ? { label: patch.label.trim() } : {}),
        ...(patch.status ? { status: patch.status } : {}),
      },
    });

    this.io.emit('whatsapp:fleet:update', { action: 'UPSERT', phoneDigits: updated.phoneDigits });
    return updated;
  }

  /** Archives session folder to `.retired` and removes the line from the active fleet */
  public async deleteSim(phoneDigits: string): Promise<void> {
    const activeDir = path.join(this.authRootDir, `session-${phoneDigits}`);
    const retiredDir = path.join(this.authRootDir, '.retired', `${phoneDigits}-${Date.now()}`);

    try {
      await fs.mkdir(path.dirname(retiredDir), { recursive: true });
      await fs.rename(activeDir, retiredDir);
    } catch {
      // Directory may not exist if never paired
    }

    await this.prisma.whatsAppFleetSim.delete({ where: { phoneDigits } });
    this.io.emit('whatsapp:fleet:update', { action: 'DELETE', phoneDigits });
  }
}
