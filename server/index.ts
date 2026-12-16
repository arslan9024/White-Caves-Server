import './config/env.js';
import { installConsoleLogDeduplicator } from './lib/consoleDeduplicator.js';
installConsoleLogDeduplicator();
if (process.env.LINDA_TERMINAL_DASHBOARD === 'true' && process.stdout.isTTY) {
  process.stdout.write('\x1Bc');
}
import express from 'express';
import { mountDomainRoutes } from './routes/registry.js';
import { configureMiddleware } from './bootstrap/middleware.js';
import { mountPublicRoutes } from './bootstrap/publicRoutes.js';
import { configureAuthentication } from './bootstrap/authentication.js';
import { mountWhatsappCompatibilityRoutes } from './routes/whatsappCompatibility.js';
import { mountPaymentCompatibilityRoutes } from './routes/paymentCompatibility.js';
import { mountValuationCompatibilityRoutes } from './routes/valuationCompatibility.js';
import { mountSystemCompatibilityRoutes } from './routes/systemCompatibility.js';
import { configureFinalHandlers } from './bootstrap/finalHandlers.js';
import { startApplication } from './bootstrap/lifecycle.js';
import type { ServerRuntime } from './bootstrap/runtime.js';
import { devCliDashboard } from './cli/devCliDashboard.service.js';
import { validateServerEnv } from './config/envValidator.fp.js';

const app = express();
const runtime: ServerRuntime = { dbInitPromise: null, httpServer: null, realtimeService: null };
app.set('trust proxy', 1);
configureMiddleware(app, runtime);
mountPublicRoutes(app);
configureAuthentication(app);
mountDomainRoutes(app);
mountWhatsappCompatibilityRoutes(app);
mountPaymentCompatibilityRoutes(app);
mountValuationCompatibilityRoutes(app);
mountSystemCompatibilityRoutes(app);
configureFinalHandlers(app);
startApplication(app, runtime);
const enableInlineTui = process.argv.includes('--inline-tui') || process.env.LINDA_TERMINAL_DASHBOARD === 'true';
if (process.env.NODE_ENV !== 'test' && enableInlineTui) {
  const validatedEnv = validateServerEnv(process.env);
  devCliDashboard.start({ port: validatedEnv.API_PORT });
}

export default app;
