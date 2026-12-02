const FOURTEEN_DAYS_MS = 14 * 86_400_000;

export class DuplicatePitchGuard {
  private readonly pitched = new Map<string, number>();

  private key(recipientPhone: string, unitRef: string): string {
    return `${recipientPhone.replace(/\D/g, '')}::${unitRef.trim().toLowerCase()}`;
  }

  canPitch(recipientPhone: string, unitRef: string, now: number = Date.now()): boolean {
    const last = this.pitched.get(this.key(recipientPhone, unitRef));
    if (!last) return true;
    return now - last >= FOURTEEN_DAYS_MS;
  }

  recordPitch(recipientPhone: string, unitRef: string, now: number = Date.now()): void {
    this.pitched.set(this.key(recipientPhone, unitRef), now);
  }
}
