/**
 * Pure FP tracker for WhatsApp QR codes & 8-digit pairing codes (AEG-046 / AEG-043-P).
 */

export const QR_TTL_MS = 20_000;
export const PAIRING_CODE_TTL_MS = 120_000;

export type PairingArtifactKind = 'qr' | 'code';

export interface PairingArtifactState {
  kind: PairingArtifactKind;
  value: string;
  issuedAt: number;
  expiresAt: number;
}

export function createQrArtifact(qr: string, now = Date.now()): PairingArtifactState {
  return {
    kind: 'qr',
    value: qr,
    issuedAt: now,
    expiresAt: now + QR_TTL_MS,
  };
}

export function createPairingCodeArtifact(code: string, now = Date.now()): PairingArtifactState {
  return {
    kind: 'code',
    value: code,
    issuedAt: now,
    expiresAt: now + PAIRING_CODE_TTL_MS,
  };
}

export function isArtifactExpired(artifact: PairingArtifactState | null, now = Date.now()): boolean {
  if (!artifact) return true;
  return now >= artifact.expiresAt;
}

export function getArtifactRemainingSeconds(
  artifact: PairingArtifactState | null,
  now = Date.now()
): number {
  if (!artifact) return 0;
  const remainingMs = Math.max(0, artifact.expiresAt - now);
  return Math.ceil(remainingMs / 1000);
}

/**
 * AEG-043-P: Mask phone numbers in logs while preserving last 4 digits.
 */
export function maskPhoneForPairingLog(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) return '****';
  return `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}
