/**
 * typingIndicatorSimulator.ts — Send typing status proportional to text length.
 *
 * Simulates ultra-realistic, deliberate mobile typing (1.8-2.2 chars/sec) with
 * natural cognitive hesitation pauses (3s) and variable reading breaks before send.
 */

const AVG_CHARS_PER_SECOND = 0.75; // Slow human mobile typing (~45 chars/min)
export const MIN_TYPING_MS = 15_000;      // Minimum 15s typing indicator for organic presence
export const MAX_TYPING_MS = 90_000;      // Upper bound for longer messages
const JITTER_FACTOR = 0.35;        // ±35% human rhythm variation
const PRE_TYPING_THINK_MS = 3_000; // 3s cognitive pause reading recipient before typing
const PAUSE_BETWEEN_BURSTS_MS = 1_500;

interface TypingCapableClient {
  sendPresenceAvailable?: () => Promise<void>;
  sendPresenceUpdate?: (state: 'composing' | 'paused' | 'available', chatId: string) => Promise<void>;
  sendMessage?: (chatId: string, content: string) => Promise<unknown>;
}

/**
 * Calculate a realistic typing duration for a given text length.
 */
export function computeTypingDuration(textLength: number): number {
  const safeLen = Math.max(1, textLength);
  const baseMs = (safeLen / AVG_CHARS_PER_SECOND) * 1_000;
  const jitter = baseMs * JITTER_FACTOR * (2 * Math.random() - 1);
  const duration = Math.round(baseMs + jitter);
  return Math.max(MIN_TYPING_MS, Math.min(MAX_TYPING_MS, duration));
}

/**
 * Split a total typing duration into 2-3 variable human-like bursts.
 */
export function splitTypingBursts(totalMs: number): number[] {
  if (totalMs <= MIN_TYPING_MS) return [totalMs];
  const burstCount = totalMs > 40_000 ? 3 : 2;
  const weights = Array.from({ length: burstCount }, () => 0.7 + Math.random() * 0.6);
  const weightSum = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => Math.max(3_000, Math.round((w / weightSum) * totalMs)));
}

async function safePresence(
  client: TypingCapableClient,
  state: 'composing' | 'paused',
  chatId: string,
): Promise<void> {
  if (typeof client.sendPresenceUpdate === 'function') {
    await client.sendPresenceUpdate(state, chatId).catch(() => undefined);
  }
}

/**
 * Simulate human typing behavior before sending a message.
 *
 * Sends `composing` -> `paused` bursts proportional to text length,
 * then resolves so the caller can send the actual message.
 */
export async function simulateTyping(
  client: TypingCapableClient,
  chatId: string,
  textLength: number,
  options?: { skipDelay?: boolean },
): Promise<number> {
  const duration = computeTypingDuration(textLength);
  if (options?.skipDelay) return duration;

  if (typeof client.sendPresenceAvailable === 'function') {
    await client.sendPresenceAvailable().catch(() => undefined);
  }

  // Brief cognitive pause before starting to type
  await new Promise<void>((resolve) => setTimeout(resolve, PRE_TYPING_THINK_MS));

  const bursts = splitTypingBursts(duration);
  for (let i = 0; i < bursts.length; i++) {
    await safePresence(client, 'composing', chatId);
    await new Promise<void>((resolve) => setTimeout(resolve, bursts[i]));
    if (i < bursts.length - 1) {
      await safePresence(client, 'paused', chatId);
      await new Promise<void>((resolve) => setTimeout(resolve, PAUSE_BETWEEN_BURSTS_MS));
    }
  }

  await safePresence(client, 'paused', chatId);
  return duration;
}
