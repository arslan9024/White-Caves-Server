/**
 * sequenceIndex: 1.1.8.1.1.1419.1.3.2 — Linda WhatsApp Fleet · Recover · Constants
 * fleetAutoRecovery.constants.ts — Constants for event-driven staggered WhatsApp fleet auto-recovery.
 * AEG-042 (<350 lines) | TURING-SSOT-021
 */

export const MAX_AUTO_RECOVERY_ATTEMPTS = 2;
export const BASE_RECOVERY_BACKOFF_MS = 3000;
export const STAGGER_DELAY_MS = 1500;
