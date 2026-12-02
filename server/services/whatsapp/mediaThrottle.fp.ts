export const MEDIA_COOLDOWN_MS = 120_000;

export class MediaAttachmentThrottle {
  private readonly lastMediaSent = new Map<string, number>();

  canSendMedia(simPhone: string, now: number = Date.now()): boolean {
    const last = this.lastMediaSent.get(simPhone);
    if (!last) return true;
    return now - last >= MEDIA_COOLDOWN_MS;
  }

  recordMediaSend(simPhone: string, now: number = Date.now()): void {
    this.lastMediaSent.set(simPhone, now);
  }
}
