export interface DubaiRestVerificationResult {
  readonly ok: boolean;
  readonly status: 'VERIFIED' | 'TIMEOUT' | 'UNAVAILABLE' | 'REJECTED';
  readonly contractNumber: string;
  readonly verifiedAtIso?: string;
  readonly error?: string;
}

const DUBAI_REST_TIMEOUT_MS = 1500;

export class DubaiRestAdapterService {
  constructor(private readonly endpointUrl: string = process.env.DUBAI_REST_API_URL ?? '') {}

  async verifyContractF(contractNumber: string): Promise<DubaiRestVerificationResult> {
    const trimmed = contractNumber.trim();
    if (!trimmed) {
      return { ok: false, status: 'REJECTED', contractNumber: '', error: 'Contract F number is required' };
    }
    if (!this.endpointUrl) {
      return { ok: false, status: 'UNAVAILABLE', contractNumber: trimmed, error: 'DUBAI_REST_API_URL not configured' };
    }

    try {
      const res = await fetch(`${this.endpointUrl}/contracts/${encodeURIComponent(trimmed)}/verify`, {
        method: 'GET',
        signal: AbortSignal.timeout(DUBAI_REST_TIMEOUT_MS),
      });
      if (!res.ok) {
        return { ok: false, status: 'REJECTED', contractNumber: trimmed, error: `HTTP ${res.status}` };
      }
      return { ok: true, status: 'VERIFIED', contractNumber: trimmed, verifiedAtIso: new Date().toISOString() };
    } catch (err) {
      const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      return {
        ok: false,
        status: isTimeout ? 'TIMEOUT' : 'UNAVAILABLE',
        contractNumber: trimmed,
        error: isTimeout ? `Timed out after ${DUBAI_REST_TIMEOUT_MS}ms` : 'Dubai REST unreachable',
      };
    }
  }
}
