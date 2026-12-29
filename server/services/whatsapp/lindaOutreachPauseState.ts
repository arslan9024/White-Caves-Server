// 1.1.8.1.1.1419.1 — Persistent Linda Outreach Pause State backed by Prisma WhatsAppFleetSession
import { prisma } from '../../database.js';

const CONTROL_SESSION_ID = 'linda-outreach-control';
let cachedPaused = process.env.LINDA_OUTREACH_PAUSED !== 'false';

export function isLindaOutreachPaused(): boolean {
  return cachedPaused;
}

export async function hydrateLindaOutreachPauseState(): Promise<boolean> {
  try {
    const row = await prisma.whatsAppFleetSession.findUnique({
      where: { sessionId: CONTROL_SESSION_ID },
      select: { state: true },
    });
    if (row) {
      cachedPaused = row.state !== 'READY';
    }
  } catch {
    // Keep cached value if DB is temporarily unavailable
  }
  return cachedPaused;
}

export async function setLindaOutreachPaused(paused: boolean): Promise<boolean> {
  cachedPaused = paused;
  process.env.LINDA_OUTREACH_PAUSED = paused ? 'true' : 'false';
  try {
    await prisma.whatsAppFleetSession.upsert({
      where: { sessionId: CONTROL_SESSION_ID },
      create: {
        phoneDigits: null,
        sessionId: CONTROL_SESSION_ID,
        state: paused ? 'DISCONNECTED' : 'READY',
        authDirPath: 'control',
      },
      update: {
        state: paused ? 'DISCONNECTED' : 'READY',
      },
    });
  } catch {
    // Non-fatal: in-memory state is already updated
  }
  return cachedPaused;
}
