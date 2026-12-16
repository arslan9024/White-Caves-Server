import { Router, type Request, type Response } from 'express';
import { maskPhoneContact } from '../middleware/privacySanitizer.fp.js';

export interface Inbox3AiDraftRecord {
  id: string;
  chatId: string;
  aiEmployee: 'Linda' | 'Yamina Belkasem' | 'Dina Colson';
  draftText: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string;
  reviewedAt?: string;
  rejectReason?: string;
}

const SENSITIVE_FIELD_RE = /\b(doorNumber|plotNumber|sdNumber|municipalityNo|dewaPremiseNo)\s*[:=]\s*\S+/gi;

export function maskDraftText(text: string): string {
  if (!text) return '';
  return text
    .replace(/(\+971|05\d)\d{5,8}/g, m => maskPhoneContact(m) ?? '****')
    .replace(SENSITIVE_FIELD_RE, '$1: [MASKED]');
}

const draftStore = new Map<string, Inbox3AiDraftRecord>();

export function seedInbox3Draft(draft: Inbox3AiDraftRecord): void {
  draftStore.set(draft.id, draft);
}

export function clearInbox3Drafts(): void {
  draftStore.clear();
}

export interface Inbox3DraftsRouterDeps {
  dispatchOutbound?: (chatId: string, text: string) => Promise<{ ok: boolean; messageId?: string }>;
}

export function createInbox3DraftsRouter(deps: Inbox3DraftsRouterDeps = {}): Router {
  const router = Router();

  router.get('/drafts', (req: Request, res: Response) => {
    const chatId = typeof req.query.chatId === 'string' ? req.query.chatId : null;
    const pending = Array.from(draftStore.values())
      .filter(d => d.status === 'PENDING' && (!chatId || d.chatId === chatId))
      .map(d => ({
        ...d,
        draftText: maskDraftText(d.draftText),
      }));
    res.json({ success: true, data: pending });
  });

  router.post('/drafts/:id/approve', async (req: Request, res: Response) => {
    const draft = draftStore.get(String(req.params.id));
    if (!draft) {
      res.status(404).json({ success: false, error: 'Draft not found' });
      return;
    }
    const finalText = typeof req.body?.text === 'string' && req.body.text.trim()
      ? req.body.text.trim()
      : draft.draftText;

    if (deps.dispatchOutbound) {
      const dispatchRes = await deps.dispatchOutbound(draft.chatId, finalText);
      if (!dispatchRes.ok) {
        res.status(502).json({ success: false, error: 'Outbound dispatch failed' });
        return;
      }
    }

    draft.status = 'APPROVED';
    draft.draftText = finalText;
    draft.reviewedAt = new Date().toISOString();
    res.json({
      success: true,
      data: { ...draft, draftText: maskDraftText(draft.draftText) },
    });
  });

  router.post('/drafts/:id/reject', (req: Request, res: Response) => {
    const draft = draftStore.get(String(req.params.id));
    if (!draft) {
      res.status(404).json({ success: false, error: 'Draft not found' });
      return;
    }
    draft.status = 'REJECTED';
    draft.reviewedAt = new Date().toISOString();
    draft.rejectReason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    res.json({
      success: true,
      data: { ...draft, draftText: maskDraftText(draft.draftText) },
    });
  });

  return router;
}

export default createInbox3DraftsRouter();
