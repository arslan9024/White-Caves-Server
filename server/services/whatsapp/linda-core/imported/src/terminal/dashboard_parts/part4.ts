/**
 * TerminalHealthDashboard.js
 * 
 * Interactive health dashboard for terminal monitoring with device tracking
 * - Display WhatsApp and Google account status
 * - Real-time device linking status and metadata
 * - Prompt for account re-linking
 * - Health summary with auto-refresh every 60 seconds
 * - Device management commands
 * 
 * Version: 2.0
 * Created: February 11, 2026
 * Status: Production Ready - Enhanced with Device Tracking
 */

import readline from 'readline';
import fs from 'fs';
import path from 'path';
import accountHealthMonitor from '../../accounts/AccountHealthMonitor.js';
import TerminalNumberMenu from '../TerminalNumberMenu.js';
import services from '../../core/ServiceRegistry.js';
import { SessionManager } from '../../sessions/SessionManager.js';
import TerminalLayout, { colorize, PANEL_COLORS } from '../TerminalLayout.js';
import FeatureCatalog from '../FeatureCatalog.js';
import TerminalPlaybooks, { PLAYBOOKS } from '../TerminalPlaybooks.js';
import { conversationReportLines, conversationSummaryLines } from '../TerminalConversationAnalysis.js';
import { getNewConversationGuard } from '../../outreach/MasterChatDirectory.js';
import OutreachCommand from '../../outreach/OutreachCommand.js';
import OutreachDailyRunner from '../../outreach/OutreachDailyRunner.js';
import {
  dedupeLines, intentLines, pickClient, scoreLines, sendSingleMessage, sentimentLines, similarLines, validateLines,
} from '../TerminalFeatureCommands.js';

const COMMAND_HINT = 'First: master check | master ready = restore if offline | features = all commands | menu = choose options | help';
const APP_VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8')).version || '?';
  } catch {
    return '?';
  }
})();

/** Lay out short cells in as many columns as fit `width`. */
const gridLines = (cells: any, width: any) => {
  if (!cells.length) return [];
  const cellWidth = Math.max(...cells.map((cell: any) => cell.length)) + 2;
  const columns = Math.max(1, Math.floor((width + 2) / cellWidth));
  const lines: any[] = [];
  for (let i = 0; i < cells.length; i += columns) {
    lines.push(cells.slice(i, i + columns).map((cell: any) => cell.padEnd(cellWidth)).join('').trimEnd());
  }
  return lines;
};


export const methodsPart4 = {
  async promptForReLink(this: any) {
    const report = accountHealthMonitor.generateDetailedHealthReport();
    const inactiveAccounts = report.whatsappAccounts.details.filter((a: any) => a.status === 'unhealthy');

    if (inactiveAccounts.length === 0) {
      console.log(`\n✅ All WhatsApp accounts are active. No re-linking needed.\n`);
      return;
    }

    console.log(`\n${'═'.repeat(60)}`);
    console.log(`⚠️  INACTIVE ACCOUNTS DETECTED (${inactiveAccounts.length})`);
    console.log(`${'═'.repeat(60)}`);
    console.log(`\nThe following accounts need to be re-linked:\n`);
    
    inactiveAccounts.forEach((account: any, index: any) => {
      console.log(`${index + 1}. ${account.phoneNumber} (Status: ${account.status}, Attempts: ${account.recoveryAttempts})`);
    });

    console.log(`\nOptions:`);
    console.log(`1. Re-link an account (will be linked on next bot restart)`);
    console.log(`2. View detailed health report`);
    console.log(`3. Cancel\n`);

    return new Promise((resolve: any) => {
      this.initializeInput().question('Choose option (1-3): ', async (answer: any) => {
        if (answer === '1') {
          console.log(`\nWhich account to re-link?\n`);
          inactiveAccounts.forEach((account: any, index: any) => {
            console.log(`${index + 1}. ${account.phoneNumber}`);
          });
          
          this.rl.question('\nEnter account number (or press Enter to cancel): ', async (accountChoice: any) => {
            const idx = parseInt(accountChoice) - 1;
            
            if (idx >= 0 && idx < inactiveAccounts.length) {
              const selectedAccount: any = inactiveAccounts[idx];
              const success = await accountHealthMonitor.promptReLinkAccount(selectedAccount.phoneNumber);
              
              if (success) {
                console.log(`\n✅ Re-linking process initiated for ${selectedAccount.phoneNumber}`);
              } else {
                console.log(`\n❌ Re-linking process failed for ${selectedAccount.phoneNumber}`);
              }
            } else if (accountChoice.trim() !== '') {
              console.log(`\n⚠️  Invalid selection`);
            } else {
              console.log(`\nCancelled.`);
            }
            
            resolve();
          });
        } else if (answer === '2') {
          this.displayHealthDashboard();
          resolve();
        } else {
          console.log(`\nCancelled.`);
          resolve();
        }
      });
    });
  },

  startAutoRefresh(this: any, onRefresh: any) {
    if (this.autoRefreshInterval) {
      clearInterval(this.autoRefreshInterval);
    }
    
    this.autoRefreshInterval = setInterval(() => {
      if (this.isMonitoring && onRefresh) {
        onRefresh();
      }
    }, this.autoRefreshDelay);
  },

  stopAutoRefresh(this: any) {
    if (this.autoRefreshInterval) {
      clearInterval(this.autoRefreshInterval);
      this.autoRefreshInterval = null;
    }
  },

  getOutreach(this: any, getCampaignWorkspace: any, onCheckMaster: any) {
    if (!this.outreachCommand) {
      this.outreachCommand = new OutreachCommand({
        accountClients: this.accountClients,
        connectionManagers: this.connectionManagers,
        accountConfigManager: this.accountConfigManager,
        getWorkspace: getCampaignWorkspace,
        guard: this.newConversationGuard || getNewConversationGuard(),
        ask: (question: any) => this.queuedChoice(
          `\n${question}`,
          { '': 'no', n: 'no', no: 'no', y: 'yes', yes: 'yes' },
          'Enter y/yes or n/no.',
          'No answer; skipped.',
          'Skipped.',
        ).catch((error: any) => {
          console.log(`  ${error.message}`);
          return 'no';
        }),
      });
      this.outreachCommand.daily = new OutreachDailyRunner({
        command: this.outreachCommand,
        ensureMaster: onCheckMaster ? () => onCheckMaster({ recover: true }) : null,
        notify: (message: any) => {
          this.lastNotice = message;
          this.requestDashboardRefresh?.();
        },
      });
    }
    return this.outreachCommand;
  },

  safePrompt(this: any, preserve = false) {
    try {
      if (this.isMonitoring && this.rl && !this.rl.closed) {
        this.rl.prompt(preserve);
      }
    } catch (_: any) {
      // Safely ignore if readline interface was closed
    }
  }
};
