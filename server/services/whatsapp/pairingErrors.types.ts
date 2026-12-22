export class PairingRateLimitError extends Error {
  public readonly retryAfterSeconds: number;

  constructor(message: string, retryAfterSeconds = 60) {
    super(message);
    this.name = 'PairingRateLimitError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
