/**
 * ====================================================================
 * DATABASE INITIALIZER (Extracted from index.js — Phase 12)
 * ====================================================================
 * Initializes the AI Context Integration and Operational Analytics
 * services from Google Sheets data.
 *
 * @since Phase 12 — February 14, 2026
 */

import { AIContextIntegration } from '../intelligence/AIContextIntegration.js';
import { OperationalAnalytics } from '../analytics/OperationalAnalytics.js';
import services from './ServiceRegistry.js';

/**
 * Initialize database context and analytics from the organized sheet.
 * @param {Function} logBot - (msg, level) => void
 */
export async function initializeDatabase(logBot: any) {
  logBot('Initializing database and analytics...', 'info');

  try {
    const AKOYA_SHEET_ID = process.env.AKOYA_ORGANIZED_SHEET_ID;
    const isSheetConfigured = AKOYA_SHEET_ID &&
      !AKOYA_SHEET_ID.startsWith('your_') &&
      AKOYA_SHEET_ID.trim().length > 10;

    if (isSheetConfigured) {
      try {
        const { quickValidateSheet } = await import('../integrations/google/sheetValidation.js');
        const sheetValid = await quickValidateSheet(AKOYA_SHEET_ID);

        if (sheetValid) {
          const contextIntegration = new AIContextIntegration();
          try {
            await contextIntegration.initialize(AKOYA_SHEET_ID, { cacheExpiry: 3600 });
            logBot('Database context loaded into memory', 'success');
            services.register('databaseContext', contextIntegration);
          } catch (error: any) {
            logBot(`Context initialization failed: ${error.message}`, 'warn');
          }

          try {
            const operationalAnalytics = new OperationalAnalytics(AKOYA_SHEET_ID);
            services.register('operationalAnalytics', operationalAnalytics);
            logBot('Operational Analytics service initialized', 'success');
          } catch (error: any) {
            logBot(`Analytics initialization failed: ${error.message}`, 'warn');
          }
        } else {
          console.log('\n✓ FALLBACK MODE ACTIVATED');
          console.log('  → Google Sheets integration disabled');
          console.log('  → Using legacy sheets storage (campaigns.json, contacts.json)');
          console.log('  → To enable Google Sheets: run setup-serviceman11.js\n');
          logBot('Using legacy sheets mode (google sheets credentials not configured)', 'info');
        }
      } catch (error: any) {
        logBot(`Database initialization error: ${error.message}`, 'warn');
      }
    }
  } catch (error: any) {
    logBot(`Database error: ${error.message}`, 'warn');
  }
}
