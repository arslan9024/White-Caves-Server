/**
 * Command dispatch table for the WhatsApp Command Bridge.
 * Maps "linda <command>" names to bridge handler calls.
 */

import services from '../../core/ServiceRegistry.js';

const callbacks = () => services.get('terminalCallbacks');

/** command -> (bridge, msg, args) => Promise */
export const COMMAND_HANDLERS = {
  help: (b: any, msg: any) => msg.reply(b.getHelpText()),
  menu: (b: any, msg: any) => b.handleMenu(msg),
  dashboard: (b: any, msg: any) => b.handleMenu(msg),
  1: (b: any, msg: any) => b.handleGroupCommands(msg, '1'),
  2: (b: any, msg: any) => b.handleGroupCommands(msg, '2'),
  3: (b: any, msg: any) => b.handleGroupCommands(msg, '3'),
  4: (b: any, msg: any) => b.handleGroupCommands(msg, '4'),
  recover: (b: any, msg: any, args: any) => b.handleRecover(msg, args),
  restore: (b: any, msg: any) => b.handleRestore(msg, callbacks()),
  status: (b: any, msg: any) => b.handleStatus(msg),
  health: (b: any, msg: any, args: any) => b.handleHealthStatus(msg, args),
  accounts: (b: any, msg: any) => b.handleAccounts(msg),
  stats: (b: any, msg: any, args: any) => b.handleStats(msg, args),
  relink: (b: any, msg: any, args: any) => b.handleRelink(msg, args, callbacks()),
  goraha: (b: any, msg: any, args: any) => b.handleGoraha(msg, args, callbacks()),
  analytics: (b: any, msg: any, args: any) => b.handleAnalytics(msg, args, callbacks()),
  sheets: (b: any, msg: any, args: any) => b.handleSheets(msg, args, callbacks()),
  link: (b: any, msg: any, args: any) => b.handleLink(msg, args, callbacks()),
  add: (b: any, msg: any, args: any) => b.handleLink(msg, args, callbacks()),
  list: (b: any, msg: any) => b.handleList(msg),
  device: (b: any, msg: any, args: any) => b.handleDevice(msg, args),
  'bridge-stats': (b: any, msg: any) => b.handleBridgeStats(msg),
};

/**
 * Parse "linda <command> [args...]". Returns { command, args } where an empty
 * command means help.
 */
export function parseCommand(body: any, prefix: any) {
  const afterPrefix = body.substring(prefix.length).trim();
  if (!afterPrefix) {
    return { command: '', args: [] };
  }
  const parts = afterPrefix.split(/\s+/);
  return { command: (parts[0] || '').toLowerCase(), args: parts.slice(1) };
}

