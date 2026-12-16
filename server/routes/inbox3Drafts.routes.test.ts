import { describe, it, expect, beforeEach, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import {
  createInbox3DraftsRouter,
  seedInbox3Draft,
  clearInbox3Drafts,
  maskDraftText,
} from './inbox3Drafts.routes.js';

describe('inbox3Drafts.routes', () => {
  beforeEach(() => {
    clearInbox3Drafts();
  });

  it('masks AEG-043-P fields and phone numbers in GET /api/inbox3/drafts', async () => {
    seedInbox3Draft({
      id: 'd-1',
      chatId: 'chat-1',
      aiEmployee: 'Linda',
      draftText: 'Hi, owner +971501234567 has doorNumber: 12A and dewaPremiseNo=9988',
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    });

    const app = express();
    app.use(express.json());
    app.use('/api/inbox3', createInbox3DraftsRouter());

    const res = await request(app).get('/api/inbox3/drafts?chatId=chat-1');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].draftText).not.toContain('971501234567');
    expect(res.body.data[0].draftText).toContain('doorNumber: [MASKED]');
    expect(res.body.data[0].draftText).toContain('dewaPremiseNo: [MASKED]');
  });

  it('approves and dispatches via outbound pipeline, and rejects drafts', async () => {
    seedInbox3Draft({
      id: 'd-2',
      chatId: 'chat-2',
      aiEmployee: 'Yamina Belkasem',
      draftText: 'Original draft',
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    });
    seedInbox3Draft({
      id: 'd-3',
      chatId: 'chat-2',
      aiEmployee: 'Dina Colson',
      draftText: 'Another draft',
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    });

    const dispatchOutbound = vi.fn().mockResolvedValue({ ok: true, messageId: 'm-1' });
    const app = express();
    app.use(express.json());
    app.use('/api/inbox3', createInbox3DraftsRouter({ dispatchOutbound }));

    const approveRes = await request(app)
      .post('/api/inbox3/drafts/d-2/approve')
      .send({ text: 'Edited draft' });
    expect(approveRes.status).toBe(200);
    expect(dispatchOutbound).toHaveBeenCalledWith('chat-2', 'Edited draft');

    const rejectRes = await request(app)
      .post('/api/inbox3/drafts/d-3/reject')
      .send({ reason: 'Not relevant' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.status).toBe('REJECTED');
  });

  it('maskDraftText handles empty strings', () => {
    expect(maskDraftText('')).toBe('');
  });
});
