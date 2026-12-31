/**
 * 2.1 Public Services Catalog Route (TURING-SSOT-021, AEG-051)
 * Exposes the canonical White Caves services catalog with 4-axis ontology metadata.
 */

import { Router, type Request, type Response } from 'express';
import { WHITE_CAVES_SERVICES_CATALOG } from '../../../shared/contracts/servicesCatalog.constants.js';

export const servicesRouter = Router();

servicesRouter.get('/', (req: Request, res: Response) => {
  const category = typeof req.query.category === 'string' ? req.query.category.toUpperCase() : undefined;
  const items = category
    ? WHITE_CAVES_SERVICES_CATALOG.filter((item) => item.category === category)
    : WHITE_CAVES_SERVICES_CATALOG;

  res.setHeader('X-Data-Classification', 'PUBLIC');
  res.json({
    ok: true,
    status: 'OK',
    data: items,
  });
});
