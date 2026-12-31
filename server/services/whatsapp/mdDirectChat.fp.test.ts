import { describe, it, expect } from 'vitest';
import { isMasterDirectChatPhone, resolveMdDirectChatRoute } from './mdDirectChat.fp.js';

describe('mdDirectChat.fp', () => {
  it('recognizes all Master MD phone suffixes', () => {
    expect(isMasterDirectChatPhone('971589969886@c.us')).toBe(true);
    expect(isMasterDirectChatPhone('+971505760056')).toBe(true);
    expect(isMasterDirectChatPhone('0563616136')).toBe(true);
    expect(isMasterDirectChatPhone('971501234567@c.us')).toBe(false);
  });

  it('routes persona mentions for Master messages', () => {
    const res = resolveMdDirectChatRoute('971589969886@c.us', 'Hi @Mary update Janusia', 'Master 0056');
    expect(res.isMaster).toBe(true);
    expect(res.persona).toBe('MARY');
    expect(res.replyText).toContain('[MARY · Master 0056]');
  });
});
