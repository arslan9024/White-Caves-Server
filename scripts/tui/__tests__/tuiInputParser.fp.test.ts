import { describe, expect, it } from 'vitest';
import {
  isKeypadShortcutKey,
  parseKeypadShortcut,
  parseSubmittedInput,
} from '../tuiInputParser.fp.js';

describe('tuiInputParser.fp', () => {
  it('detects 1-9 keypad shortcuts only when buffer is empty', () => {
    expect(isKeypadShortcutKey('1', '')).toBe(true);
    expect(isKeypadShortcutKey('9', '')).toBe(true);
    expect(isKeypadShortcutKey('0', '')).toBe(false);
    expect(isKeypadShortcutKey('1', '/api')).toBe(false);
    expect(parseKeypadShortcut('5')).toEqual({ kind: 'KEYPAD_SHORTCUT', key: '5' });
  });

  it('parses slash commands including /agents and /api', () => {
    expect(parseSubmittedInput('/agents')).toEqual({
      kind: 'SLASH_COMMAND',
      command: 'agents',
      args: [],
      raw: '/agents',
    });
    expect(parseSubmittedInput('/api GET /api/aegis/health')).toEqual({
      kind: 'SLASH_COMMAND',
      command: 'api',
      args: ['GET', '/api/aegis/health'],
      raw: '/api GET /api/aegis/health',
    });
  });

  it('parses @agent mentions and defaults plain text to zoe', () => {
    expect(parseSubmittedInput('@diana check ejari')).toEqual({
      kind: 'AGENT_CHAT',
      agentSlug: 'diana',
      message: 'check ejari',
      explicitMention: true,
    });
    expect(parseSubmittedInput('@linda status')).toEqual({
      kind: 'AGENT_CHAT',
      agentSlug: 'linda',
      message: 'status',
      explicitMention: true,
    });
    expect(parseSubmittedInput('give me daily summary')).toEqual({
      kind: 'AGENT_CHAT',
      agentSlug: 'zoe',
      message: 'give me daily summary',
      explicitMention: false,
    });
  });

  it('parses y/n confirmation replies when pending confirmation is active', () => {
    expect(parseSubmittedInput('y', true)).toEqual({ kind: 'CONFIRM_REPLY', approved: true });
    expect(parseSubmittedInput('N', true)).toEqual({ kind: 'CONFIRM_REPLY', approved: false });
    expect(parseSubmittedInput('y', false)).toEqual({
      kind: 'AGENT_CHAT',
      agentSlug: 'zoe',
      message: 'y',
      explicitMention: false,
    });
  });
});
