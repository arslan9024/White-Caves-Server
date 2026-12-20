import { Request } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import type { AuthRequest } from '../../middleware/auth.js';

export type RouteRequest = AuthRequest & Request<Record<string, string>>;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const EXPENSE_SCHEMA_PATH = path.resolve(__dirname, '../../../data/expenses-master-schema.json');

export { routeParamToString } from '../shared/routeParams.fp.js';

