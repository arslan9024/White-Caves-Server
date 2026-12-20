/**
 * @file aegisFeatureBridge.routes.ts
 * @description Express routes for AEG-112 One-Way Zoe -> AEGIS Feature Bridge.
 */

import { Router, type Request, type Response } from 'express';
import { logger } from '../utils/logger.js';
import {
  appendFeatureBridgeTicket,
  readFeatureBridgeTickets,
  validateFeatureTicketInput,
} from '../services/governance/featureBridge.fp.js';

export const aegisFeatureBridgeRouter = Router();

aegisFeatureBridgeRouter.get('/', (_req: Request, res: Response) => {
  try {
    const tickets = readFeatureBridgeTickets();
    res.status(200).json({ success: true, data: { tickets, count: tickets.length } });
  } catch (err) {
    logger.error({ err }, '[AEG-112] Failed to read feature bridge queue');
    res.status(500).json({ success: false, error: 'Failed to read feature bridge queue' });
  }
});

aegisFeatureBridgeRouter.post('/', (req: Request, res: Response) => {
  const parsed = validateFeatureTicketInput(req.body as Record<string, unknown>);
  if (!parsed.ok) {
    res.status(400).json({ success: false, error: parsed.error });
    return;
  }

  try {
    const ticket = appendFeatureBridgeTicket(parsed.data, new Date().toISOString());
    res.status(201).json({ success: true, data: { ticket } });
  } catch (err) {
    logger.error({ err }, '[AEG-112] Failed to append feature bridge ticket');
    res.status(500).json({ success: false, error: 'Failed to persist feature bridge ticket' });
  }
});
