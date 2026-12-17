/**
 * tuiInputParser.fp.ts — Pure FP Input Parser for `npm run tui`.
 * Parses raw input into discriminated actions:
 *  - KEYPAD_SHORTCUT (1-9 when buffer is empty)
 *  - SLASH_COMMAND (/help, /menu, /agents, /fleet, /status, /reconnect, /api, /clear, /exit)
 *  - AGENT_CHAT (@<agentSlug> <message> or unprefixed plain text routed to zoe)
 *  - CONFIRM_REPLY (y/n when a pending high-impact task confirmation is active)
 * AEG-042 (<350 lines) | AEG-046 (Pure FP)
 */

export type SlashCommandName =
  | 'help'
  | 'menu'
  | 'agents'
  | 'fleet'
  | 'status'
  | 'reconnect'
  | 'api'
  | 'clear'
  | 'exit'
  | 'unknown';

export type ParsedTuiInput =
  | { readonly kind: 'EMPTY' }
  | { readonly kind: 'KEYPAD_SHORTCUT'; readonly key: '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' }
  | { readonly kind: 'CONFIRM_REPLY'; readonly approved: boolean }
  | {
      readonly kind: 'SLASH_COMMAND';
      readonly command: SlashCommandName;
      readonly args: readonly string[];
      readonly raw: string;
    }
  | {
      readonly kind: 'AGENT_CHAT';
      readonly agentSlug: string;
      readonly message: string;
      readonly explicitMention: boolean;
    };

const KNOWN_COMMANDS = new Set<SlashCommandName>([
  'help',
  'menu',
  'agents',
  'fleet',
  'status',
  'reconnect',
  'api',
  'clear',
  'exit',
]);

export function isKeypadShortcutKey(key: string, currentBuffer: string): boolean {
  return currentBuffer.length === 0 && /^[1-9]$/.test(key);
}

export function parseKeypadShortcut(key: string): ParsedTuiInput {
  if (/^[1-9]$/.test(key)) {
    return {
      kind: 'KEYPAD_SHORTCUT',
      key: key as '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9',
    };
  }
  return { kind: 'EMPTY' };
}

export function parseSubmittedInput(
  rawInput: string,
  hasPendingConfirmation = false,
): ParsedTuiInput {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { kind: 'EMPTY' };
  }

  if (hasPendingConfirmation) {
    const lower = trimmed.toLowerCase();
    if (lower === 'y' || lower === 'yes') {
      return { kind: 'CONFIRM_REPLY', approved: true };
    }
    if (lower === 'n' || lower === 'no') {
      return { kind: 'CONFIRM_REPLY', approved: false };
    }
  }

  if (trimmed.startsWith('/')) {
    const parts = trimmed.slice(1).split(/\s+/);
    const cmdRaw = (parts[0] ?? '').toLowerCase();
    const command: SlashCommandName = KNOWN_COMMANDS.has(cmdRaw as SlashCommandName)
      ? (cmdRaw as SlashCommandName)
      : 'unknown';
    return {
      kind: 'SLASH_COMMAND',
      command,
      args: parts.slice(1),
      raw: trimmed,
    };
  }

  const mentionMatch = trimmed.match(/^@([a-zA-Z0-9_-]+)\s+([\s\S]+)$/);
  if (mentionMatch) {
    return {
      kind: 'AGENT_CHAT',
      agentSlug: mentionMatch[1].toLowerCase(),
      message: mentionMatch[2].trim(),
      explicitMention: true,
    };
  }

  const bareMention = trimmed.match(/^@([a-zA-Z0-9_-]+)$/);
  if (bareMention) {
    return {
      kind: 'AGENT_CHAT',
      agentSlug: bareMention[1].toLowerCase(),
      message: 'status',
      explicitMention: true,
    };
  }

  return {
    kind: 'AGENT_CHAT',
    agentSlug: 'zoe',
    message: trimmed,
    explicitMention: false,
  };
}
