import { Router, type Request, type Response } from 'express';
import { masterInboxBridge } from '../services/whatsapp/masterInboxBridge.service.js';

export const whatsappMasterRouter = Router();

whatsappMasterRouter.get('/status', async (_req: Request, res: Response) => {
  return res.json({ success: true, data: await masterInboxBridge.getStatus() });
});

whatsappMasterRouter.get('/chats', async (req: Request, res: Response) => {
  try {
    const limit = Math.min(Number(req.query.limit ?? 50) || 50, 100);
    const search = String(req.query.search ?? '').trim().toLowerCase();
    const filter = String(req.query.filter ?? 'all');
    let chats = await masterInboxBridge.syncMasterChats(limit);

    if (search) {
      const searchDigits = search.replace(/\D/g, '');
      const uaeNormalized =
        searchDigits.startsWith('05') && searchDigits.length >= 9
          ? `971${searchDigits.slice(1)}`
          : searchDigits;
      chats = chats.filter((c) => {
        const phoneDigits = (c.phone ?? '').replace(/\D/g, '');
        return (
          c.name.toLowerCase().includes(search) ||
          (c.phone ?? '').toLowerCase().includes(search) ||
          (searchDigits.length > 0 && phoneDigits.includes(searchDigits)) ||
          (uaeNormalized.length > 0 && phoneDigits.includes(uaeNormalized)) ||
          c.lastMessagePreview.toLowerCase().includes(search)
        );
      });
    }
    if (filter === 'unread') chats = chats.filter((c) => c.unreadCount > 0);
    if (filter === 'groups') chats = chats.filter((c) => c.isGroup);

    return res.json({ success: true, data: chats });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : 'Failed to fetch master chats',
    });
  }
});

whatsappMasterRouter.get('/chats/:chatId/messages', async (req: Request, res: Response) => {
  try {
    const limit = Math.min(Number(req.query.limit ?? 50) || 50, 100);
    const messages = await masterInboxBridge.syncChatMessages(String(req.params.chatId), limit);
    return res.json({ success: true, data: messages });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : 'Failed to fetch chat messages',
    });
  }
});

whatsappMasterRouter.post('/send', async (req: Request, res: Response) => {
  try {
    const { chatId, body, quotedMessageId } = req.body as {
      chatId?: string;
      body?: string;
      quotedMessageId?: string;
    };
    if (!chatId || !body?.trim()) {
      return res.status(400).json({ success: false, error: 'chatId and body are required' });
    }
    const sent = await masterInboxBridge.sendMessage({
      chatId,
      body: body.trim(),
      quotedMessageId,
    });
    return res.status(201).json({ success: true, data: sent });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : 'Failed to send message',
    });
  }
});

whatsappMasterRouter.get('/media/:messageId', async (req: Request, res: Response) => {
  try {
    const media = await masterInboxBridge.downloadMedia(String(req.params.messageId));
    if (!media) {
      return res.status(404).json({ success: false, error: 'Media not found' });
    }
    res.setHeader('Content-Type', media.mimetype);
    if (media.filename) {
      res.setHeader('Content-Disposition', `inline; filename="${media.filename}"`);
    }
    return res.send(media.data);
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : 'Failed to download media',
    });
  }
});
