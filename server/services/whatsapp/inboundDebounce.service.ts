export const INBOUND_DEBOUNCE_MS = 4_500;
const DEDUP_TTL_MS = 10 * 60_000;

const seenMessageIds = new Map<string, number>();
const pendingBuffers = new Map<
  string,
  { timer: ReturnType<typeof setTimeout>; messages: string[] }
>();

/**
 * Returns true if this webhook messageId was already processed recently.
 */
export function isDuplicateWebhookMessage(messageId?: string, now = Date.now()): boolean {
  if (!messageId) return false;
  const existing = seenMessageIds.get(messageId);
  if (existing && now - existing < DEDUP_TTL_MS) {
    return true;
  }
  seenMessageIds.set(messageId, now);
  if (seenMessageIds.size > 5_000) {
    for (const [id, ts] of seenMessageIds.entries()) {
      if (now - ts >= DEDUP_TTL_MS) seenMessageIds.delete(id);
    }
  }
  return false;
}

/**
 * Debounces rapid consecutive inbound messages from the same phone for 4.5s
 * before invoking the downstream handler with the combined text.
 */
export function debounceInboundMessage(
  phone: string,
  text: string,
  onFlush: (combinedText: string) => void | Promise<void>,
  delayMs = INBOUND_DEBOUNCE_MS
): void {
  const existing = pendingBuffers.get(phone);
  if (existing) {
    clearTimeout(existing.timer);
    existing.messages.push(text);
  }
  const messages = existing ? existing.messages : [text];
  const timer = setTimeout(() => {
    pendingBuffers.delete(phone);
    void onFlush(messages.join('\n'));
  }, delayMs);
  pendingBuffers.set(phone, { timer, messages });
}

export function clearInboundDebounceState(): void {
  for (const entry of pendingBuffers.values()) {
    clearTimeout(entry.timer);
  }
  pendingBuffers.clear();
  seenMessageIds.clear();
}
