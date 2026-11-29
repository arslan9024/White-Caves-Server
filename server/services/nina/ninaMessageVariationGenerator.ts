/**
 * ninaMessageVariationGenerator.ts
 * White Caves Real Estate LLC — AI Human Outreach Message Variations
 *
 * Core Directives:
 * 1. NO names in first message (clean, conversational start).
 * 2. NO company introductions or formal URLs.
 * 3. NO cluster names mentioned upfront.
 * 4. NO Mr. Arslan Malik introduction in first message (strictly reserved for follow-up if asked).
 * 5. Short, purposeful, polite question:
 *    Greetings + "May I ask if your property is available for rent or sale?"
 * 6. Diverse, natural multi-colored variations so messages never repeat robotically.
 *
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

export interface MessageVariationOptions {
  variantIndex?: number;
}

export const SHORT_DISCOVERY_TEMPLATES: Array<() => string> = [
  () => "Hello, hope you're having a great day! May I ask if your property is available for rent or sale?",
  () => "Hi, good morning! Hope all is well with you. May I kindly ask if your property is available for rent or sale?",
  () => "Salam, hope you're having a wonderful week! Could you let me know if your property is available for rent or sale?",
  () => "Hello! Hope your week is going smoothly. Quick question: may I check if your property is currently available for rent or sale?",
  () => "Hi, hope you are doing well! May I ask if your property is open for rent or sale?",
  () => "Salam, hope you're having a productive day! Would your property be available for rent or sale?",
  () => "Marhaba, hope all is well! Quick question: is your property currently available for rent or sale?",
  () => "Good day! Hope you're having a pleasant week. May I kindly inquire if your property is available for rent or sale?",
];

/**
 * Introduction reply: used ONLY if recipient asks "Who is this?" or "Who are you?"
 */
export const INTRODUCTION_REPLIES: Array<() => string> = [
  () => "I am Linda, assisting Mr. Arslan Malik with property leasing and acquisitions.",
  () => "My name is Linda, working with Mr. Arslan Malik for property management and leasing.",
  () => "Hello, I am Linda with Mr. Arslan Malik's team assisting landlords across Dubai.",
];

/**
 * 2-turn split option: natural greeting first, then follow-up question.
 */
export const SPLIT_TURN_TEMPLATES: Array<{
  greeting: () => string;
  question: () => string;
}> = [
  {
    greeting: () => "Hello, hope you're having a great day!",
    question: () => "Quick question: may I ask if your property is available for rent or sale?",
  },
  {
    greeting: () => "Hi, good morning! Hope all is well.",
    question: () => "May I kindly check if your property is currently available for rent or sale?",
  },
  {
    greeting: () => "Salam, hope you're doing well!",
    question: () => "Could you let us know if your property is open for rent or sale?",
  },
];

export class NinaMessageVariationGenerator {
  /**
   * Generates a single, brief, natural human message.
   */
  public generateShortDiscoveryMessage(opts?: MessageVariationOptions): string {
    const idx = typeof opts?.variantIndex === 'number'
      ? Math.abs(opts.variantIndex) % SHORT_DISCOVERY_TEMPLATES.length
      : Math.floor(Math.random() * SHORT_DISCOVERY_TEMPLATES.length);

    return SHORT_DISCOVERY_TEMPLATES[idx]();
  }

  /**
   * Generates introduction response if owner asks who we are.
   */
  public generateIntroductionReply(): string {
    const idx = Math.floor(Math.random() * INTRODUCTION_REPLIES.length);
    return INTRODUCTION_REPLIES[idx]();
  }

  /**
   * Generates a 2-message split pair for natural, conversational human pacing.
   */
  public generateSplitDiscoveryTurns(opts?: MessageVariationOptions): {
    greeting: string;
    question: string;
  } {
    const idx = typeof opts?.variantIndex === 'number'
      ? Math.abs(opts.variantIndex) % SPLIT_TURN_TEMPLATES.length
      : Math.floor(Math.random() * SPLIT_TURN_TEMPLATES.length);

    const pair = SPLIT_TURN_TEMPLATES[idx];
    return {
      greeting: pair.greeting(),
      question: pair.question(),
    };
  }
}
