/**
 * ====================================================================
 * GOOGLE SERVICE ACCOUNT MANAGER
 * ====================================================================
 * Secure, multi-account credential management via .env
 * 
 * Features:
 * - Base64-encoded JSON keys stored in .env (no secrets in git)
 * - Support for multiple accounts (PowerAgent, GorahaBot, future)
 * - No hardcoding - fully extensible
 * - Runtime credential loading and validation
 * - Automatic fallback to legacy paths (backward compatible)
 * 
 * Usage:
 * ------
 * import GoogleServiceAccountManager from './GoogleServiceAccountManager.js';
 * 
 * const manager = new GoogleServiceAccountManager();
 * const powerAgentCreds = await manager.getCredentials('poweragent');
 * const gorahaCreds = await manager.getCredentials('goraha');
 * 
 * Environment Variables (Required):
 * ---------------------------------
 * GOOGLE_ACCOUNT_<ACCOUNT_NAME>_KEYS_BASE64=<base64_encoded_json>
 * 
 * Example:
 * --------
 * First, encode your JSON key file:
 *   cat keys.json | base64 | tr -d '\n' > keys.base64
 * 
 * Then add to .env:
 *   GOOGLE_ACCOUNT_POWERAGENT_KEYS_BASE64=<entire_base64_string>
 *   GOOGLE_ACCOUNT_GORAHA_KEYS_BASE64=<entire_base64_string>
 * 
 * @since Phase 20 - February 18, 2026
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

class GoogleServiceAccountManager {
  credentialsCache: any;
  validationCache: any;
  logger: any;

  constructor() {
    this.credentialsCache = new Map(); // accountName -> credentials object
    this.validationCache = new Map(); // accountName -> validation result
    this.logger = this.createLogger();
  }

  /**
   * Create a simple logger for this module
   */
  createLogger() {
    return {
      debug: (msg: any) => process.env.LOG_LEVEL === 'debug' && console.log(`🔐 [GSA] ${msg}`),
      info: (msg: any) => console.log(`ℹ️  [GSA] ${msg}`),
      warn: (msg: any) => console.warn(`⚠️  [GSA] ${msg}`),
      error: (msg: any) => console.error(`❌ [GSA] ${msg}`),
    };
  }

  /**
   * Normalize and decode base64 credentials from environment variable.
   * Handles common formatting mistakes:
   * - surrounding quotes
   * - whitespace/newlines inserted by editors
   * - extra trailing characters after valid JSON
   *
   * @param {string} rawBase64
   * @returns {object}
   * @throws {Error}
   */
  decodeCredentialsFromEnv(rawBase64: any) {
    if (!rawBase64 || typeof rawBase64 !== 'string') {
      throw new Error('Empty credentials payload');
    }

    // Remove wrapping quotes and whitespace/newlines often introduced in .env files
    const normalizedBase64 = rawBase64.trim().replace(/^['"]|['"]$/g, '').replace(/\s+/g, '');
    const jsonString = Buffer.from(normalizedBase64, 'base64').toString('utf-8').trim();

    // First try: strict parse
    try {
      return JSON.parse(jsonString);
    } catch {
      // Fallback: extract ONLY the first complete JSON object in case of trailing garbage
      // or accidental concatenation in .env values.
      const firstBrace = jsonString.indexOf('{');
      if (firstBrace === -1) {
        throw new Error('Decoded payload does not contain a JSON object');
      }

      let depth = 0;
      let inString = false;
      let escaped = false;
      let endIndex = -1;

      for (let i = firstBrace; i < jsonString.length; i++) {
        const ch = jsonString[i];

        if (inString) {
          if (escaped) {
            escaped = false;
            continue;
          }
          if (ch === '\\') {
            escaped = true;
            continue;
          }
          if (ch === '"') {
            inString = false;
          }
          continue;
        }

        if (ch === '"') {
          inString = true;
          continue;
        }

        if (ch === '{') {
          depth++;
          continue;
        }

        if (ch === '}') {
          depth--;
          if (depth === 0) {
            endIndex = i;
            break;
          }
        }
      }

      if (endIndex === -1) {
        throw new Error('Could not locate end of first JSON object in decoded payload');
      }

      const trimmedJson = jsonString.slice(firstBrace, endIndex + 1);
      return JSON.parse(trimmedJson);
    }
  }

  /**
   * Get credentials for a specific Google account
   * Tries multiple sources in order:
   * 1. Environment variable (base64-encoded JSON)
   * 2. Cache (if already loaded)
   * 3. Legacy file path (backward compatibility)
   * 4. Null (credentials not found)
   * 
   * @param {string} accountName - Account identifier (e.g., 'poweragent', 'goraha')
   * @returns {Promise<object|null>} Parsed credentials object or null
   */
  async getCredentials(accountName: any) {
    if (!accountName) {
      this.logger.error('Account name is required');
      return null;
    }

    const normalizedName = accountName.toLowerCase();

    // Check cache
    if (this.credentialsCache.has(normalizedName)) {
      this.logger.debug(`Using cached credentials for: ${normalizedName}`);
      return this.credentialsCache.get(normalizedName);
    }

    // Try environment variable (base64-encoded JSON)
    const envVarName = `GOOGLE_ACCOUNT_${normalizedName.toUpperCase()}_KEYS_BASE64`;
    const base64Creds = process.env[envVarName];

    if (base64Creds) {
      try {
        const credentials = this.decodeCredentialsFromEnv(base64Creds);
        
        // Validate credentials
        if (this.validateCredentials(credentials, normalizedName)) {
          this.credentialsCache.set(normalizedName, credentials);
          this.logger.info(`✅ Loaded credentials from environment: ${normalizedName}`);
          return credentials;
        }
      } catch (error: any) {
        this.logger.warn(`Failed to decode/parse ${envVarName}: ${error.message}`);
        this.logger.warn(`Falling back to legacy credential file path for ${normalizedName} (if available)`);
      }
    }

    // Try legacy file path (backward compatible)
    const credentialsPath = this.getLegacyPath(normalizedName);
    if (credentialsPath && fs.existsSync(credentialsPath)) {
      try {
        const fileContent = fs.readFileSync(credentialsPath, 'utf-8');
        const credentials = JSON.parse(fileContent);
        
        // Validate and cache
        if (this.validateCredentials(credentials, normalizedName)) {
          this.credentialsCache.set(normalizedName, credentials);
          this.logger.warn(`Using legacy file path for ${normalizedName}: ${credentialsPath}`);
          this.logger.warn(`⚠️  Consider moving credentials to ${envVarName} in .env for security`);
          return credentials;
        }
      } catch (error: any) {
        this.logger.error(`Failed to read ${credentialsPath}: ${error.message}`);
      }
    }

    this.logger.warn(`Credentials not found for account: ${normalizedName}`);
    return null;
  }

  /**
   * Validate service account credentials structure
   */
  validateCredentials(credentials: any, accountName: any) {
    if (!credentials || typeof credentials !== 'object') {
      this.logger.error(`Invalid credentials object for ${accountName}`);
      return false;
    }

    // Check for required fields based on account type
    const requiredFields = ['type', 'project_id', 'private_key', 'client_email'];
    const missingFields = requiredFields.filter((field: any) => !credentials[field]);

    if (missingFields.length > 0) {
      this.logger.error(`Credentials for ${accountName} missing fields: ${missingFields.join(', ')}`);
      return false;
    }

    // Type should be "service_account"
    if (credentials.type !== 'service_account') {
      this.logger.error(`Invalid credentials type for ${accountName}: expected "service_account", got "${credentials.type}"`);
      return false;
    }

    return true;
  }

  /**
   * Validate service account credentials with API access test
   * Performs both structure validation AND attempts API call to verify access
   * 
   * @param {string} accountName - Account identifier (e.g., 'goraha', 'poweragent')
   * @returns {Promise<Object>} - {structureValid: boolean, apiAccessValid: boolean, isActive: boolean, details: object}
   */
  async validateCredentialsWithAPITest(accountName: any) {
    try {
      const normalizedName = accountName.toLowerCase();
      
      // Step 1: Get and validate structure
      const credentials = await this.getCredentials(normalizedName);
      
      if (!credentials) {
        return {
          structureValid: false,
          apiAccessValid: false,
          isActive: false,
          details: {
            error: 'Credentials not found',
            email: null,
            project: null,
          },
        };
      }

      const structureValid = this.validateCredentials(credentials, normalizedName);

      if (!structureValid) {
        return {
          structureValid: false,
          apiAccessValid: false,
          isActive: false,
          details: {
            error: 'Credential structure validation failed',
            email: credentials.client_email,
            project: credentials.project_id,
          },
        };
      }

      // Step 2: Test API access with Google Sheets API (lightweight test)
      try {
        const { google } = await import('googleapis');
        
        const auth = new google.auth.GoogleAuth({
          credentials: credentials,
          scopes: [
            'https://www.googleapis.com/auth/spreadsheets.readonly',
            'https://www.googleapis.com/auth/contacts.readonly',
          ],
        });

        const authClient = await auth.getClient();
        
        // Try to get auth token to verify credentials work
        const token = await authClient.getAccessToken();
        const apiAccessValid = token && token.token;

        return {
          structureValid: true,
          apiAccessValid: !!apiAccessValid,
          isActive: !!apiAccessValid,
          details: {
            email: credentials.client_email,
            project: credentials.project_id,
            type: credentials.type,
            validationMessage: apiAccessValid 
              ? 'All validations passed' 
              : 'Failed to obtain access token',
          },
        };
      } catch (apiError: any) {
        this.logger.warn(`API access test failed for ${normalizedName}: ${apiError.message}`);
        
        return {
          structureValid: true,
          apiAccessValid: false,
          isActive: false,
          details: {
            email: credentials.client_email,
            project: credentials.project_id,
            type: credentials.type,
            validationMessage: `API access test failed: ${apiError.message}`,
            error: apiError.message,
          },
        };
      }
    } catch (error: any) {
      this.logger.error(`Error during comprehensive credential validation: ${error.message}`);
      
      return {
        structureValid: false,
        apiAccessValid: false,
        isActive: false,
        details: {
          error: error.message,
        },
      };
    }
  }

  /**
   * Get legacy file path for backward compatibility
   */
  getLegacyPath(accountName: any) {
    const legacyPaths = {
      'poweragent': path.join(process.cwd(), 'config', 'google', 'keys.json'),
      'goraha': path.join(process.cwd(), 'config', 'google', 'keys-goraha.json'),
    };

    return (legacyPaths as Record<string, any>)[accountName] || null;
  }

  /**
   * Check if credentials exist for an account (without loading)
   */
  hasCredentials(accountName: any) {
    const normalizedName = accountName.toLowerCase();
    
    // Check cache
    if (this.credentialsCache.has(normalizedName)) {
      return true;
    }
    
    // Check environment variable
    const envVarName = `GOOGLE_ACCOUNT_${normalizedName.toUpperCase()}_KEYS_BASE64`;
    if (process.env[envVarName]) {
      return true;
    }
    
    // Check legacy file
    const legacyPath = this.getLegacyPath(normalizedName);
    if (legacyPath && fs.existsSync(legacyPath)) {
      return true;
    }
    
    return false;
  }

  /**
   * List all available Google service accounts
   */
  listAvailableAccounts() {
    const accounts: any[] = [];
    
    // Check environment variables
    const envVars = Object.keys(process.env);
    envVars.forEach((key: any) => {
      const match = key.match(/^GOOGLE_ACCOUNT_(.+)_KEYS_BASE64$/);
      if (match) {
        accounts.push(match[1].toLowerCase());
      }
    });
    
    // Check legacy files
    const legacyAccounts = ['poweragent', 'goraha'];
    legacyAccounts.forEach((name: any) => {
      const path = this.getLegacyPath(name);
      if (path && fs.existsSync(path) && !accounts.includes(name)) {
        accounts.push(name);
      }
    });
    
    return [...new Set(accounts)]; // Remove duplicates
  }

  /**
   * Get all loaded credentials (cached)
   */
  getAllCachedCredentials() {
    return Array.from(this.credentialsCache.entries()).reduce((acc: any, [name, creds]: any) => {
      acc[name] = { account: name, projectId: creds.project_id, email: creds.client_email };
      return acc;
    }, {});
  }

  /**
   * Print security summary to console
   */
  printSecuritySummary() {
    console.log('\n╔════════════════════════════════════════════════════════════╗');
    console.log('║        🔐 GOOGLE SERVICE ACCOUNTS - SECURITY STATUS        ║');
    console.log('╚════════════════════════════════════════════════════════════╝\n');
    
    const available = this.listAvailableAccounts();
    
    if (available.length === 0) {
      console.log('⚠️  NO GOOGLE SERVICE ACCOUNTS CONFIGURED!');
      console.log('\nTo add credentials, set environment variables in .env:');
      console.log('  1. Encode your service account JSON:');
      console.log('     cat keys.json | base64 | tr -d "\\n" > keys.base64');
      console.log('\n  2. Add to .env:');
      console.log('     GOOGLE_ACCOUNT_POWERAGENT_KEYS_BASE64=<base64_string>');
      console.log('     GOOGLE_ACCOUNT_GORAHA_KEYS_BASE64=<base64_string>');
      console.log('\n');
      return;
    }
    
    console.log(`✅ Found ${available.length} configured account(s):\n`);
    
    available.forEach((accountName: any) => {
      const hasEnvVar = !!process.env[`GOOGLE_ACCOUNT_${accountName.toUpperCase()}_KEYS_BASE64`];
      const hasLegacy = this.getLegacyPath(accountName) && fs.existsSync(this.getLegacyPath(accountName));
      
      console.log(`  📱 ${accountName.toUpperCase()}`);
      console.log(`     Source: ${hasEnvVar ? '🔐 Environment Variable' : '📄 Legacy File'}`);
      if (hasLegacy && !hasEnvVar) {
        console.log(`     ⚠️  Consider migrating to .env for security`);
      }
    });
    
    console.log('\n');
  }

  /**
   * Encode a JSON file to base64 for .env
   * This is a helper method for setup/migration
   */
  static encodeJsonToBase64(jsonPath: any) {
    try {
      const content = fs.readFileSync(jsonPath, 'utf-8');
      const base64 = Buffer.from(content).toString('base64');
      return base64;
    } catch (error: any) {
      console.error(`Failed to encode ${jsonPath}: ${error.message}`);
      return null;
    }
  }

  /**
   * Display instructions for migrating from keys.json to .env
   */
  static printMigrationGuide() {
    console.log('\n╔════════════════════════════════════════════════════════════╗');
    console.log('║      🔄 MIGRATION GUIDE: keys.json → .env (Base64)       ║');
    console.log('╚════════════════════════════════════════════════════════════╝\n');
    
    console.log('Step 1: Encode your service account JSON files');
    console.log('  PowerAgent:');
    console.log('    cat config/google/keys.json | base64 | tr -d "\\n" > /tmp/poweragent.base64');
    console.log('\n  GorahaBot:');
    console.log('    cat config/google/keys-goraha.json | base64 | tr -d "\\n" > /tmp/goraha.base64');
    
    console.log('\n\nStep 2: Add to .env file');
    console.log('  GOOGLE_ACCOUNT_POWERAGENT_KEYS_BASE64=<contents_of_poweragent.base64>');
    console.log('  GOOGLE_ACCOUNT_GORAHA_KEYS_BASE64=<contents_of_goraha.base64>');
    
    console.log('\n\nStep 3: Remove credentials from repository');
    console.log('  git rm --cached config/google/keys.json');
    console.log('  git rm --cached config/google/keys-goraha.json');
    console.log('  git commit -m "Remove service account credentials from git"');
    
    console.log('\n\nStep 4: Verify in .gitignore');
    console.log('  *.json  # In config/google/ directory');
    console.log('  keys.json');
    console.log('  keys-*.json');
    
    console.log('\n\nStep 5: Test the migration');
    console.log('  npm run dev  # Bot should load credentials from .env\n');
  }
}

export default GoogleServiceAccountManager;
