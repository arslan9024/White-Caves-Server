/**
 * ninaMessageVariationGenerator.ts
 * White Caves Real Estate LLC — AI Human Outreach Message Variations
 *
 * Core Principles:
 * 1. Short, precise, and human (under 25-35 words).
 * 2. NO robotic company brochures or formal marketing spiels.
 * 3. Personal connection: Mentions working with Mr. Arslan Malik directly.
 * 4. Multi-colored greetings & styles so messages never repeat robotically:
 *    - Warm Morning / Daytime greetings
 *    - Respectful Arabic/English hybrid (Salam / Marhaba)
 *    - Direct and polite inquiry: "May I ask if your property is available for rent or sale?"
 *    - Option to split into separate greeting + inquiry turns if preferred.
 *
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

export interface MessageVariationOptions {
  ownerName?: string;
  cluster?: string;
  variantIndex?: number;
}

export const SHORT_DISCOVERY_TEMPLATES: Array<(name: string, cluster: string) => string> = [
  (name, cluster) => `Hello ${name}, hope you're having a great day! I am working with Mr. Arslan Malik. Quick question: may I ask if your property in ${cluster} is available for rent or sale?`,
  (name, cluster) => `Hi ${name}, good morning! Hope all is well. I'm with Mr. Arslan Malik. May I kindly ask if your ${cluster} property is available for rent or sale?`,
  (name, cluster) => `Salam ${name}, hope you're having a wonderful week! Reaching out on behalf of Mr. Arslan Malik. Is your property in ${cluster} currently available for rent or sale?`,
  (name, cluster) => `Greetings ${name}, hope you're well! Working alongside Mr. Arslan Malik. Could you let me know if your unit in ${cluster} is available for rent or sale?`,
  (name, cluster) => `Hello ${name}! Hope your day is going smoothly. I am assisting Mr. Arslan Malik with DAMAC Hills 2. May I check if your property in ${cluster} is available for rent or sale?`,
  (name, cluster) => `Hi ${name}, hope you're having a productive day! Connecting with you with Mr. Arslan Malik. Would your ${cluster} home be available for rent or sale?`,
  (name, cluster) => `Marhaba ${name}, hope you are doing well! I work with Mr. Arslan Malik. Just checking in: is your property in ${cluster} open for rent or sale?`,
];

/**
 * 2-turn split option: sends greeting first, then follow-up question after short human pause.
 */
export const SPLIT_TURN_TEMPLATES: Array<{
  greeting: (name: string) => string;
  question: (cluster: string) => string;
}> = [
  {
    greeting: (name) => `Hello ${name}, hope you're having a great day! I am working with Mr. Arslan Malik.`,
    question: (cluster) => `Quick question: may I ask if your property in ${cluster} is available for rent or sale?`,
  },
  {
    greeting: (name) => `Hi ${name}, good morning! Hope all is well. Reaching out with Mr. Arslan Malik.`,
    question: (cluster) => `May I kindly ask if your ${cluster} unit is currently available for rent or sale?`,
  },
  {
    greeting: (name) => `Salam ${name}, hope you are well!`,
    question: (cluster) => `Working alongside Mr. Arslan Malik — could you let us know if your property in ${cluster} is available for rent or sale?`,
  },
];

export class NinaMessageVariationGenerator {
  /**
   * Generates a single, brief, natural human message.
   */
  public generateShortDiscoveryMessage(opts?: MessageVariationOptions): string {
    const rawName = String(opts?.ownerName || '').trim();
    const cleanName = rawName && !/owner/i.test(rawName) ? rawName.split(' ')[0] : 'there';
    const cleanCluster = String(opts?.cluster || 'DAMAC Hills 2').trim();

    const idx = typeof opts?.variantIndex === 'number'
      ? Math.abs(opts.variantIndex) % SHORT_DISCOVERY_TEMPLATES.length
      : Math.floor(Math.random() * SHORT_DISCOVERY_TEMPLATES.length);

    return SHORT_DISCOVERY_TEMPLATES[idx](cleanName, cleanCluster);
  }

  /**
   * Generates a 2-message split pair for natural, conversational human pacing.
   */
  public generateSplitDiscoveryTurns(opts?: MessageVariationOptions): {
    greeting: string;
    question: string;
  } {
    const rawName = String(opts?.ownerName || '').trim();
    const cleanName = rawName && !/owner/i.test(rawName) ? rawName.split(' ')[0] : 'there';
    const cleanCluster = String(opts?.cluster || 'DAMAC Hills 2').trim();

    const idx = typeof opts?.variantIndex === 'number'
      ? Math.abs(opts.variantIndex) % SPLIT_TURN_TEMPLATES.length
      : Math.floor(Math.random() * SPLIT_TURN_TEMPLATES.length);

    const pair = SPLIT_TURN_TEMPLATES[idx];
    return {
      greeting: pair.greeting(cleanName),
      question: pair.question(cleanCluster),
    };
  }
}
