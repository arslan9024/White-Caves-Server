import readline from 'node:readline';
import { lindaMultiSimPool } from '../../services/whatsapp/LindaMultiSimPoolService.js';
import { ANSI, AgentName, formatUptime, terminalState as st } from './lindaTerminal.state.js';
import { interceptConsoleLogs, pushUniqueOutput, renderDashboard } from './lindaTerminal.render.js';
import { handleCommand } from './lindaTerminal.commands.js';

export function getServerStatusSnapshot(): string {
  const accounts = lindaMultiSimPool.listPoolAccounts();
  const online = accounts.filter((a: any) => a.isConnected).length;
  const totalSent = accounts.reduce((s: any, a: any) => s + a.messagesSent, 0);
  const totalRecv = accounts.reduce((s: any, a: any) => s + a.messagesReceived, 0);
  const memMb = Math.round(process.memoryUsage().rss / 1024 / 1024);
  return [
    `*WHITE CAVES SERVER* (:5001)`,
    `Up: ${formatUptime(Date.now() - st.startedAt)} | RAM: ${memMb}MB`,
    `SIMs: ${online}/${accounts.length} online | S:${totalSent} R:${totalRecv}`,
    `Dupes suppressed: ${st.suppressedDuplicates}`,
  ].join('\n');
}

export function getAgentOutputSnapshot(agent: AgentName): string {
  const feed = st.agentFeeds[agent] || [];
  if (feed.length === 0) return `*AI ${agent.toUpperCase()}*: No recent unique events.`;
  const lines = feed.slice(-5).map((e: any) => `• [${e.time}] [${e.level}] ${e.message}`);
  return `*AI ${agent.toUpperCase()} OUTPUT*\n${lines.join('\n')}`;
}

export function attachLindaInteractiveTerminal(): void {
  if (st.attached) return;
  st.attached = true;

  interceptConsoleLogs();
  const primary = lindaMultiSimPool.getPrimaryAccount();
  pushUniqueOutput('SYS', `Server booted on :${process.env.PORT || '5001'} (Master +${primary.phoneNumber.replace(/\D/g, '')})`);

  if (process.stdin.isTTY) {
    try {
      readline.emitKeypressEvents(process.stdin);
      if (typeof process.stdin.setRawMode === 'function') {
        process.stdin.setRawMode(true);
        st.rawKeypadActive = true;
      }
    } catch {
      st.rawKeypadActive = false;
    }
  }

  if (st.rawKeypadActive) {
    process.stdin.resume();
    process.stdin.on('keypress', async (str: string, key: readline.Key) => {
      if (key?.ctrl && key.name === 'c') { process.stdin.setRawMode?.(false); process.exit(0); }
      if (key?.name === 'escape') {
        st.inputBuffer = '';
        if (st.pairingSelectMode !== 'none' || st.viewSelectMode) {
          st.pairingSelectMode = 'none';
          st.viewSelectMode = false;
          pushUniqueOutput('INFO', 'Menu reset.');
        }
        renderDashboard();
        return;
      }
      if (key?.name === 'backspace') { st.inputBuffer = st.inputBuffer.slice(0, -1); renderDashboard(); return; }
      if (key?.name === 'return' || key?.name === 'enter') {
        const trimmed = st.inputBuffer.trim();
        st.inputBuffer = '';
        if (trimmed) {
          const t0 = Date.now();
          st.lastInputCommand = trimmed;
          await handleCommand(trimmed);
          st.lastCommandMs = Date.now() - t0;
        }
        renderDashboard();
        return;
      }
      if (str && !key?.ctrl && !key?.meta) { st.inputBuffer += str; renderDashboard(); }
    });
  } else {
    st.rlInstance = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      prompt: `${ANSI.red}${ANSI.bold}choice>${ANSI.reset} `,
    });

    st.rlInstance.on('line', async (line: string) => {
      const t0 = Date.now();
      const trimmed = line.trim();
      if (!trimmed) { renderDashboard(); return; }
      st.lastInputCommand = trimmed;
      await handleCommand(trimmed);
      st.lastCommandMs = Date.now() - t0;
      renderDashboard();
    });
  }

  renderDashboard();
  setInterval(() => {
    st.tickCount += 1;
    if (!st.inputBuffer && st.pairingSelectMode === 'none' && !st.viewSelectMode) {
      renderDashboard();
    }
  }, 2000).unref();
}
