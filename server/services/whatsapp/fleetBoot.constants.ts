// server/services/whatsapp/fleetBoot.constants.ts (< 350 lines | AEG-042)

export const MASTER_BOOT_TIMEOUT_MS = 20_000;
export const SECONDARY_BATCH_SIZE = 3;

export const INTRA_BATCH_JITTER_MS = {
  min: 1_500,
  max: 4_000,
} as const;

export const INTER_BATCH_DELAY_MS = 3_000;
export const RATE_LIMIT_COOLDOWN_MS = 60_000;
