import { describe, expect, it } from 'vitest';
import { buildSignedVaultUrl, maskPiiValue, verifySignedVaultUrl } from '../pdfVault.fp';

describe('pdfVault.fp', () => {
  const secret = 'test-vault-secret-key';

  it('builds and verifies a signed vault URL within TTL', () => {
    const now = 1_700_000_000_000;
    const res = buildSignedVaultUrl('kyc-seller.pdf', secret, 300, now);
    expect(res.ok).toBe(true);
    expect(res.data?.url).toContain('/api/secondary-sales/vault/kyc-seller.pdf?exp=');

    const url = new URL(`https://local.test${res.data!.url}`);
    const exp = Number(url.searchParams.get('exp'));
    const sig = url.searchParams.get('sig') ?? '';

    expect(verifySignedVaultUrl('kyc-seller.pdf', exp, sig, secret, now + 60_000)).toBe(true);
    expect(verifySignedVaultUrl('kyc-seller.pdf', exp, sig, secret, now + 400_000)).toBe(false);
    expect(verifySignedVaultUrl('other.pdf', exp, sig, secret, now + 60_000)).toBe(false);
  });

  it('masks PII values while preserving tail characters', () => {
    expect(maskPiiValue('+971501234567')).toBe('*********4567');
    expect(maskPiiValue(null)).toBe('***');
  });
});
