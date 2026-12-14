// server/routes/whatsappPairing.routes.ts (< 120 lines | AEG-042)
import type { PairingCodeService, PairingClientPort, PairingRequest } from '../services/whatsapp/pairingCode.service';

export async function handlePostSimPairing(
  service: PairingCodeService,
  req: PairingRequest,
  clientFactory: () => Promise<PairingClientPort>
) {
  const outcome = await service.requestCode(req, clientFactory);
  if (outcome.ok) {
    return {
      status: 200,
      body: {
        ok: true,
        simId: outcome.entry.simId,
        pairingCode: outcome.entry.pairingCode,
        expiresAt: outcome.entry.expiresAtIso,
      },
    };
  }
  return {
    status: outcome.status,
    body: {
      ok: false,
      error: outcome.error,
      retryAfterSeconds: outcome.retryAfterSeconds ?? 0,
    },
  };
}
