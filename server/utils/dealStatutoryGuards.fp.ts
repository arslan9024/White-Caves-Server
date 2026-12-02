export function validateIdempotencyKey(key: unknown): { valid: boolean; reason?: string } {
  if (typeof key !== 'string' || key.trim().length < 8) {
    return { valid: false, reason: 'DLD/Ejari idempotency key must be a string of at least 8 characters' };
  }
  return { valid: true };
}

export function assertDealMutable(status: string): { allowed: boolean; httpStatus: number; reason?: string } {
  if (String(status).toUpperCase() === 'COMPLETED') {
    return {
      allowed: false,
      httpStatus: 409,
      reason: 'IMMUTABLE_COMPLETED_DEAL: Completed deals cannot be modified or deleted',
    };
  }
  return { allowed: true, httpStatus: 200 };
}
