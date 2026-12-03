import { lindaMultiSimPool } from '../../services/whatsapp/LindaMultiSimPoolService.js';
import { getRecentDeliveryLogs } from '../../services/whatsapp/dh2CampaignSequencesService.js';
import { loadNinaPendingDraftsSummary } from '../../services/nina/ninaPendingDraftsView.js';
import { getGateTelemetryStats } from '../../services/nina/preConversationGates.js';
import { getOldConversationAuditStats } from '../../services/nina/oldConversationAuditService.js';
import {
  ANSI,
  AgentName,
  MAX_AGENT_OUTPUTS,
  MAX_SERVER_OUTPUTS,
  OutputLevel,
  formatTime,
  formatUptime,
  rawStdoutWrite,
  terminalState as st,
} from './lindaTerminal.state.js';

export function truncate(text: string, maxLen: number): string {
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

export function levelColor(level: OutputLevel): string {
  switch (level) {
    case 'OK':
    case 'SENT':
      return ANSI.green;
    case 'WARN':
      return ANSI.yellow;
    case 'ERR':
      return ANSI.red;
    case 'PAIR':
    case 'SYS':
      return ANSI.cyan;
    default:
      return ANSI.slate;
  }
}

function normalizeLogMessage(raw: string): string {
  return raw
    .replace(/\[\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?\]\s*/g, '')
    .replace(/\[(INFO|WARN|ERROR|DEBUG)\]\s*/gi, '')
    .trim()
    .replace(/\s+/g, ' ');
}

function detectAgentLog(message: string): AgentName | null {
  if (/henry/i.test(message)) return 'henry';
  if (/daisy|dasiy/i.test(message)) return 'daisy';
  if (/diana/i.test(message)) return 'diana';
  if (/zoe/i.test(message)) return 'zoe';
  if (/linda|whatsapp|sim|qr|pairing|outreach|campaign/i.test(message)) return 'linda';
  return null;
}

export function pushUniqueOutput(level: OutputLevel, message: string): boolean {
  const normalized = normalizeLogMessage(message);
  if (!normalized) return false;
  const key = `${level}:${normalized}`;
  const agent = detectAgentLog(normalized);
  const keySet = agent ? st.agentKeys[agent] : st.uniqueServerKeys;
  const feed = agent ? st.agentFeeds[agent] : st.serverFeed;
  const maxItems = agent ? MAX_AGENT_OUTPUTS : MAX_SERVER_OUTPUTS;

  if (keySet.has(key)) {
    st.suppressedDuplicates += 1;
    scheduleRender();
    return false;
  }
  keySet.add(key);
  st.lastEventTime = formatTime();
  feed.push({ key, level, message: normalized, time: st.lastEventTime });
  if (feed.length > maxItems) {
    const removed = feed.shift();
    if (removed) keySet.delete(removed.key);
  }
  scheduleRender();
  return true;
}

export function scheduleRender(): void {
  if (st.renderTimer) return;
  st.renderTimer = setTimeout(() => {
    st.renderTimer = null;
    if (!st.inputBuffer && st.pairingSelectMode === 'none' && !st.viewSelectMode) {
      renderDashboard();
    }
  }, 1000);
}

export function interceptConsoleLogs(): void {
  const formatArgs = (args: unknown[]) =>
    args.map((a: any) => (typeof a === 'string' ? a : a instanceof Error ? a.message : JSON.stringify(a))).join(' ');

  console.log = (...args: unknown[]) => { pushUniqueOutput('INFO', formatArgs(args)); };
  console.info = (...args: unknown[]) => { pushUniqueOutput('INFO', formatArgs(args)); };
  console.warn = (...args: unknown[]) => { pushUniqueOutput('WARN', formatArgs(args)); };
  console.error = (...args: unknown[]) => { pushUniqueOutput('ERR', formatArgs(args)); };
}

function stripAnsi(str: string): string {
  return str.replace(/\x1b\[[0-9;]*m/g, '');
}

export function padAnsi(str: string, width: number): string {
  const visible = stripAnsi(str).length;
  return visible >= width ? str : str + ' '.repeat(width - visible);
}

function buildColALines(memMb: number, uptime: string, primaryBadge: string, filteredAccounts: ReturnType<typeof lindaMultiSimPool.listPoolAccounts>): string[] {
  const colALines: string[] = [
    `${ANSI.magenta}${ANSI.bold}SERVER (:5001)${ANSI.reset}`,
    `  RAM: ${ANSI.white}${memMb}MB${ANSI.reset}`,
    `  Uptime: ${ANSI.dim}${uptime}${ANSI.reset}`,
    `  Dupes: ${ANSI.dim}${st.suppressedDuplicates}${ANSI.reset}`,
    '',
  ];

  if (st.campaignMenuMode) {
    colALines.push(
      `${ANSI.slate}ROOT > CAMPAIGNS${ANSI.reset}`,
      `${ANSI.yellow}${ANSI.bold}Campaign Controls:${ANSI.reset}`,
      `  ${ANSI.cyan}[1]${ANSI.reset} Play Part 1 (DH2)`,
      `  ${ANSI.cyan}[2]${ANSI.reset} Pause Part 1 (DH2)`,
      `  ${ANSI.cyan}[3]${ANSI.reset} Campaign ETA`,
      `  ${ANSI.cyan}[4]${ANSI.reset} Phone-by-Phone Stats`,
      `  ${ANSI.cyan}[0]${ANSI.reset} Back  | ${ANSI.cyan}[00]${ANSI.reset} Home`,
      '',
      `  ${ANSI.red}${ANSI.bold}act>${ANSI.reset} ${ANSI.white}${st.inputBuffer}${ANSI.reset}`
    );
  } else if (st.viewSelectMode) {
    colALines.push(
      `${ANSI.slate}ROOT > VIEWS${ANSI.reset}`,
      `${ANSI.yellow}${ANSI.bold}Output Panel View:${ANSI.reset}`,
      `  ${ANSI.cyan}[1]${ANSI.reset} All (Multi-Panel)`,
      `  ${ANSI.cyan}[2]${ANSI.reset} Nodemon/Server`,
      `  ${ANSI.cyan}[3]${ANSI.reset} WhatsApp Fleet`,
      `  ${ANSI.cyan}[4]${ANSI.reset} AI Linda`,
      `  ${ANSI.cyan}[5]${ANSI.reset} Sanctum (${st.activeAgent})`,
      `  ${ANSI.cyan}[6]${ANSI.reset} Campaign Stats`,
      `  ${ANSI.cyan}[7]${ANSI.reset} Nina Drafts`,
      `  ${ANSI.cyan}[0]${ANSI.reset} Back  | ${ANSI.cyan}[00]${ANSI.reset} Home`,
      '',
      `  ${ANSI.red}${ANSI.bold}view>${ANSI.reset} ${ANSI.white}${st.inputBuffer}${ANSI.reset}`
    );
  } else if (st.pairingSelectMode === 'category') {
    colALines.push(
      `${ANSI.slate}ROOT > PAIR > ROLE${ANSI.reset}`,
      `${ANSI.yellow}${ANSI.bold}Role Category:${ANSI.reset}`,
      `  ${ANSI.cyan}[1]${ANSI.reset} Master Closers`,
      `  ${ANSI.cyan}[2]${ANSI.reset} Employees`,
      `  ${ANSI.cyan}[3]${ANSI.reset} Hunters`,
      `  ${ANSI.cyan}[4]${ANSI.reset} All Accounts`,
      `  ${ANSI.cyan}[5]${ANSI.reset} + Add Number`,
      `  ${ANSI.cyan}[0]${ANSI.reset} Back  | ${ANSI.cyan}[00]${ANSI.reset} Home`,
      '',
      `  ${ANSI.red}${ANSI.bold}cat>${ANSI.reset} ${ANSI.white}${st.inputBuffer}${ANSI.reset}`
    );
  } else if (st.pairingSelectMode === 'method_choice') {
    colALines.push(
      `${ANSI.slate}ROOT > PAIR > METHOD${ANSI.reset}`,
      `${ANSI.yellow}${ANSI.bold}Pair Method:${ANSI.reset}`,
      `  ${ANSI.cyan}[1]${ANSI.reset} Pairing Code`,
      `  ${ANSI.cyan}[2]${ANSI.reset} QR Code`,
      `  ${ANSI.cyan}[0]${ANSI.reset} Back  | ${ANSI.cyan}[00]${ANSI.reset} Home`,
      '',
      `  ${ANSI.red}${ANSI.bold}opt>${ANSI.reset} ${ANSI.white}${st.inputBuffer}${ANSI.reset}`
    );
  } else if (st.pairingSelectMode === 'account_list') {
    colALines.push(`${ANSI.slate}ROOT > PAIR > SELECT${ANSI.reset}`, `${ANSI.yellow}${ANSI.bold}Select Account:${ANSI.reset}`);
    filteredAccounts.slice(0, 5).forEach((a: any, idx: any) => {
      colALines.push(`  ${ANSI.cyan}[${idx + 1}]${ANSI.reset} ${a.id}`);
    });
    colALines.push(`  ${ANSI.cyan}[n]${ANSI.reset} Add Number`, `  ${ANSI.cyan}[0]${ANSI.reset} Back  | ${ANSI.cyan}[00]${ANSI.reset} Home`, '', `  ${ANSI.red}${ANSI.bold}acc>${ANSI.reset} ${ANSI.white}${st.inputBuffer}${ANSI.reset}`);
  } else if (st.pairingSelectMode === 'manual_phone') {
    colALines.push(`${ANSI.slate}ROOT > PAIR > MANUAL${ANSI.reset}`, `${ANSI.yellow}${ANSI.bold}New Phone:${ANSI.reset}`, `  ${ANSI.dim}0563616136${ANSI.reset}`, `  ${ANSI.cyan}[0]${ANSI.reset} Back  | ${ANSI.cyan}[00]${ANSI.reset} Home`, '', `  ${ANSI.red}${ANSI.bold}ph>${ANSI.reset} ${ANSI.white}${st.inputBuffer}${ANSI.reset}`);
  } else {
    colALines.push(
      `${ANSI.slate}ROOT MENU${ANSI.reset}`,
      `${ANSI.red}${ANSI.bold}CONTROLS KEYPAD${ANSI.reset}`,
      `  ${ANSI.cyan}[1]${ANSI.reset} Pair/Add`,
      `  ${ANSI.cyan}[2]${ANSI.reset} Switch View`,
      `  ${ANSI.cyan}[3]${ANSI.reset} Health`,
      `  ${ANSI.cyan}[4]${ANSI.reset} Clear Logs`,
      `  ${ANSI.cyan}[6]${ANSI.reset} Cycle Agent`,
      `  ${ANSI.cyan}[7]${ANSI.reset} Campaigns`,
      '',
      `${ANSI.green}${ANSI.bold}SANCTUM${ANSI.reset}`,
      `  Agent: ${ANSI.green}${st.activeAgent.toUpperCase()}${ANSI.reset}`,
      `  Primary: ${primaryBadge}`,
      '',
      st.rawKeypadActive ? `  ${ANSI.red}${ANSI.bold}cmd>${ANSI.reset} ${ANSI.white}${st.inputBuffer}${ANSI.reset}` : `  ${ANSI.red}${ANSI.bold}choice>${ANSI.reset} ${ANSI.white}${st.inputBuffer}${ANSI.reset}`
    );
  }
  return colALines;
}

export function renderDashboard(): void {
  const width = Math.max(90, Math.min(process.stdout.columns || 112, 130));
  const colGap = ' │ ';
  const leftW = Math.max(22, Math.floor((width - 3) * 0.25));
  const rightW = width - 3 - leftW;
  const divider = `${ANSI.slate}${'─'.repeat(width)}${ANSI.reset}`;
  const accounts = lindaMultiSimPool.listPoolAccounts();
  const connectedCount = accounts.filter((a: any) => a.isConnected).length;
  const totalSent = accounts.reduce((sum: any, a: any) => sum + a.messagesSent, 0);
  const totalRecv = accounts.reduce((sum: any, a: any) => sum + a.messagesReceived, 0);
  const memMb = Math.round(process.memoryUsage().rss / 1024 / 1024);
  const uptime = formatUptime(Date.now() - st.startedAt);
  const liveDot = st.tickCount % 2 === 0 ? `${ANSI.green}● LIVE${ANSI.reset}` : `${ANSI.dim}○ LIVE${ANSI.reset}`;

  const primaryCfg = lindaMultiSimPool.getPrimaryAccount();
  const primaryAcc = accounts.find((a: any) => a.phoneNumber === primaryCfg.phoneNumber) || accounts[0];
  const primaryBadge = primaryAcc?.isConnected ? `${ANSI.green}● READY${ANSI.reset}` : `${ANSI.yellow}○ ${primaryAcc?.engineStatus || 'OFFLINE'}${ANSI.reset}`;
  const filteredAccounts = st.selectedCategory === 'all' ? accounts : accounts.filter((a: any) => a.role === st.selectedCategory);

  const initSequence = st.hasRenderedOnce ? '\x1b[H' : ANSI.clearScreen;
  st.hasRenderedOnce = true;

  const simHealthColor = connectedCount < 5 ? ANSI.red : connectedCount < accounts.length ? ANSI.yellow : ANSI.green;
  const lines: string[] = [
    initSequence,
    `${ANSI.red}${ANSI.bold}╔═ WHITE CAVES CRM & REALTIME (:5001) ═${'═'.repeat(Math.max(0, width - 42))}╗${ANSI.reset}\x1b[K`,
    `${ANSI.red}${ANSI.bold}║${ANSI.reset} ${liveDot} | Up: ${uptime} | RAM: ${memMb}MB | SIMs: ${simHealthColor}${connectedCount}/${accounts.length}${ANSI.reset} | View: ${ANSI.cyan}[${st.activePanelView.toUpperCase()}]${ANSI.reset} | S:${totalSent} R:${totalRecv}\x1b[K`,
    `${ANSI.red}${ANSI.bold}╚${'═'.repeat(width - 2)}╝${ANSI.reset}\x1b[K`,
  ];
  if (connectedCount < 5) {
    lines.push(`${ANSI.red}${ANSI.bold}⚠ ALERT: Only ${connectedCount}/${accounts.length} SIMs connected (< 5). Re-pair disconnected Hunter SIMs!${ANSI.reset}\x1b[K`);
  }

  const maxRightMsg = Math.max(30, rightW - 14);
  const colALines = buildColALines(memMb, uptime, primaryBadge, filteredAccounts);
  const termHeight = Math.max(16, Math.min(process.stdout.rows || 25, 45));
  const maxOutputLines = termHeight - 8;

  if (st.activePanelView === 'all') {
    const row1Left = [`${ANSI.magenta}${ANSI.bold}Server (:5001)${ANSI.reset}`, `  RAM: ${ANSI.white}${memMb}MB${ANSI.reset}`, `  Uptime: ${ANSI.dim}${uptime}${ANSI.reset}`, `  Watch: ${ANSI.dim}src, server${ANSI.reset}`];
    const nodemonRows = [
      `${ANSI.cyan}${ANSI.bold}Nodemon & Server Logs${ANSI.reset} ${ANSI.dim}(${st.suppressedDuplicates} dupes filtered)${ANSI.reset}`,
      ...(st.serverFeed.length === 0 ? [`  ${ANSI.dim}Waiting for server activity...${ANSI.reset}`] : st.serverFeed.slice(-3).map((e: any) => `  ${ANSI.dim}${e.time}${ANSI.reset} ${levelColor(e.level)}[${e.level.padEnd(4)}]${ANSI.reset} ${ANSI.white}${truncate(e.message, maxRightMsg)}${ANSI.reset}`)),
    ];
    const rosterRows = [
      `${ANSI.yellow}${ANSI.bold}WhatsApp Roster${ANSI.reset} ${ANSI.dim}(${connectedCount}/${accounts.length} online)${ANSI.reset} | Primary: ${primaryBadge}`,
      ...accounts.slice(0, 3).map((acc: any) => {
        const badge = acc.isConnected ? `${ANSI.green}● LIVE${ANSI.reset}` : `${ANSI.yellow}○ OFF ${ANSI.reset}`;
        const roleTag = acc.role === 'master' ? `${ANSI.red}M${ANSI.reset}` : acc.role === 'employee' ? `${ANSI.cyan}E${ANSI.reset}` : `${ANSI.slate}H${ANSI.reset}`;
        return `  ${ANSI.white}${acc.id.padEnd(8)}${ANSI.reset} ${badge} [${roleTag}] +${acc.phoneNumber.replace(/\D/g, '').padEnd(12)} ${ANSI.dim}(S:${acc.messagesSent} R:${acc.messagesReceived})${ANSI.reset}`;
      }),
    ];
    const activeFeed = st.agentFeeds[st.activeAgent];
    const gateStats = getGateTelemetryStats();
    const auditStats = getOldConversationAuditStats();
    const sanctumRows = [
      `${ANSI.cyan}${ANSI.bold}AI ${st.activeAgent.toUpperCase()} Feed${ANSI.reset}`,
      `  ${ANSI.yellow}Gates:${ANSI.reset} ${ANSI.green}PASS=${gateStats.passed}${ANSI.reset} ${ANSI.red}BLOCK=${gateStats.blocked}${ANSI.reset}  ${ANSI.yellow}Audit:${ANSI.reset} ${ANSI.white}${auditStats.totalAudited}${ANSI.reset} (${ANSI.red}H:${auditStats.hotLeads}${ANSI.reset} ${ANSI.yellow}W:${auditStats.warmLeads}${ANSI.reset} ${ANSI.cyan}C:${auditStats.coldLeads}${ANSI.reset} ${ANSI.magenta}Unans:${auditStats.unansweredReplies}${ANSI.reset})`,
      ...(activeFeed.length === 0 ? [`  ${ANSI.dim}No ${st.activeAgent} events recorded yet.${ANSI.reset}`] : activeFeed.slice(-2).map((e: any) => `  ${ANSI.dim}${e.time}${ANSI.reset} ${levelColor(e.level)}[${e.level.padEnd(4)}]${ANSI.reset} ${ANSI.white}${truncate(e.message, maxRightMsg)}${ANSI.reset}`)),
    ];
    const renderMultiSection = (title: string, leftRows: string[], rightRows: string[]) => {
      lines.push(`${ANSI.slate}┌─ ${ANSI.white}${ANSI.bold}${title}${ANSI.reset} ${ANSI.slate}${'─'.repeat(Math.max(0, width - title.length - 6))}┐${ANSI.reset}\x1b[K`);
      const maxRows = Math.max(leftRows.length, rightRows.length);
      for (let i = 0; i < maxRows; i++) lines.push(`${padAnsi(leftRows[i] || '', leftW)}${ANSI.slate}${colGap}${ANSI.reset}${rightRows[i] || ''}\x1b[K`);
    };
    renderMultiSection('SERVER STATUS & NODEMON LOGS', row1Left, nodemonRows);
    renderMultiSection('INPUT OPTIONS & WHATSAPP FLEET', colALines, rosterRows);
    renderMultiSection('AICC-SANCTUM ORCHESTRATION', [`${ANSI.green}${ANSI.bold}Sanctum${ANSI.reset}`, `  ${ANSI.green}${st.activeAgent.toUpperCase()}${ANSI.reset}`], sanctumRows);
  } else {
    let colBTitle = 'OUTPUT';
    const colBLines: string[] = [];
    if (st.activePanelView === 'accounts') {
      colBTitle = `WHATSAPP FLEET (${connectedCount}/${accounts.length} ONLINE)`;
      if (st.activeQrDisplay) {
        colBLines.push(`${ANSI.green}${ANSI.bold}LINK DEVICE (+${st.activeQrDisplay.phone})${ANSI.reset} | WhatsApp → Linked Devices → Link a Device:`);
        st.activeQrDisplay.lines.forEach((line: any) => colBLines.push(`  ${line}`));
        colBLines.push(`  ${ANSI.dim}Press [4] or 'qr' to refresh, [2] to return to All panels.${ANSI.reset}`);
      } else {
        colBLines.push(`${ANSI.yellow}${ANSI.bold}ID        STATUS  ROLE  PHONE          SENT/RECV${ANSI.reset}`);
        accounts.forEach((acc: any) => {
          const badge = acc.isConnected ? `${ANSI.green}● LIVE${ANSI.reset}` : `${ANSI.yellow}○ OFF ${ANSI.reset}`;
          const roleTag = acc.role === 'master' ? `${ANSI.red}[MASTER]  ${ANSI.reset}` : acc.role === 'employee' ? `${ANSI.cyan}[EMPLOYEE]${ANSI.reset}` : `${ANSI.slate}[HUNTER]  ${ANSI.reset}`;
          colBLines.push(`  ${ANSI.white}${acc.id.padEnd(9)}${ANSI.reset} ${badge}  ${roleTag} +${acc.phoneNumber.replace(/\D/g, '').padEnd(12)}  ${ANSI.dim}S:${acc.messagesSent} R:${acc.messagesReceived}${ANSI.reset}`);
        });
      }
    } else if (st.activePanelView === 'linda' || st.activePanelView === 'sanctum') {
      const target = st.activePanelView === 'linda' ? 'linda' : st.activeAgent;
      colBTitle = st.activePanelView === 'linda' ? 'AI LINDA (LEASING & OUTREACH FEED)' : `AICC-SANCTUM (AI ${st.activeAgent.toUpperCase()} FEED)`;
      const feed = st.agentFeeds[target].filter((e: any) => !st.filterQuery || e.message.toLowerCase().includes(st.filterQuery.toLowerCase()));
      if (feed.length === 0) colBLines.push(`  ${ANSI.dim}No events recorded yet.${ANSI.reset}`);
      else feed.slice(-maxOutputLines).forEach((e: any) => colBLines.push(`  ${ANSI.dim}${e.time}${ANSI.reset} ${levelColor(e.level)}[${e.level.padEnd(4)}]${ANSI.reset} ${ANSI.white}${truncate(e.message, maxRightMsg)}${ANSI.reset}`));
    } else if (st.activePanelView === 'gates') {
      const gs = getGateTelemetryStats();
      colBTitle = `PRE-CONVERSATION GATES (PASS: ${gs.passed} | BLOCK: ${gs.blocked})`;
      colBLines.push(`  ${ANSI.green}Passed:${ANSI.reset} ${gs.passed}   ${ANSI.red}Blocked:${ANSI.reset} ${gs.blocked}`);
      Object.entries((gs as any).reasons || {}).slice(0, maxOutputLines - 2).forEach(([reason, count]: any) => {
        colBLines.push(`  ${ANSI.yellow}${reason}:${ANSI.reset} ${ANSI.white}${count}${ANSI.reset}`);
      });
    } else if (st.activePanelView === 'audit') {
      const as = getOldConversationAuditStats();
      colBTitle = `CONVERSATION AUDIT (TOTAL: ${as.totalAudited} | UNANS: ${as.unansweredReplies})`;
      colBLines.push(`  ${ANSI.red}HOT:${as.hotLeads}${ANSI.reset}  ${ANSI.yellow}WARM:${as.warmLeads}${ANSI.reset}  ${ANSI.cyan}COLD:${as.coldLeads}${ANSI.reset}  ${ANSI.dim}Last:${as.lastRunAt || 'Never'}${ANSI.reset}`);
      colBLines.push(`  ${ANSI.dim}Missing Prefs -> Cluster:${as.missingPreferenceCounts.cluster} Budget:${as.missingPreferenceCounts.budget} BR:${as.missingPreferenceCounts.bedrooms} MoveIn:${as.missingPreferenceCounts.moveInDate}${ANSI.reset}`);
    } else if (st.activePanelView === 'stats') {
      colBTitle = 'DH2 CAMPAIGN STATS: PHONE-BY-PHONE OUTREACH LOGS';
      try {
        const logs = getRecentDeliveryLogs(maxOutputLines);
        if (logs.length === 0) colBLines.push(`  ${ANSI.dim}No dispatched messages in buffer yet.${ANSI.reset}`);
        else {
          colBLines.push(`${ANSI.yellow}${ANSI.bold}TIME      STATUS       TO (PHONE)      SIM           RESULT${ANSI.reset}`);
          logs.forEach((l: any) => {
            const statusBadge = l.status === 'sent' ? `${ANSI.green}✓ SENT   ${ANSI.reset}` : l.status === 'dry_run' ? `${ANSI.cyan}○ DRY_RUN${ANSI.reset}` : `${ANSI.red}✗ FAILED ${ANSI.reset}`;
            colBLines.push(`  ${ANSI.dim}${l.timestamp.slice(11, 19)}${ANSI.reset} ${statusBadge} ${ANSI.white}${padAnsi(truncate(l.to, 14), 14)}${ANSI.reset} ${ANSI.dim}${padAnsi(truncate(l.assignedSim.replace(/\D/g, '').slice(-6), 8), 8)}${ANSI.reset} ${l.error ? `${ANSI.red}${truncate(l.error, 25)}${ANSI.reset}` : `${ANSI.slate}${truncate(l.message, 25)}${ANSI.reset}`}`);
          });
        }
      } catch (err: any) {
        colBLines.push(`  ${ANSI.red}Failed to load delivery logs: ${err instanceof Error ? err.message : String(err)}${ANSI.reset}`);
      }
    } else if (st.activePanelView === 'nina_drafts') {
      const summary = loadNinaPendingDraftsSummary(undefined, Math.max(4, maxOutputLines - 6));
      colBTitle = `AI NINA DRAFTS (${summary.totalDrafts} PENDING | SENT: ${summary.dispatchedCount})`;
      if (!summary.loaded || summary.totalDrafts === 0) colBLines.push(`  ${ANSI.dim}No pending Nina drafts found in vault.${ANSI.reset}`);
      else {
        colBLines.push(`  ${ANSI.yellow}Batch:${ANSI.reset} ${ANSI.white}${summary.batchId}${ANSI.reset}  ${ANSI.green}[${summary.mode}]${ANSI.reset}  ${ANSI.red}ZERO AUTO-SEND${ANSI.reset}`);
        summary.sampleDrafts.forEach((d: any) => colBLines.push(`  ${ANSI.white}${padAnsi(truncate(d.recipientPhone, 15), 15)}${ANSI.reset} ${ANSI.cyan}${padAnsi(truncate(d.senderAccountPhone.slice(-10), 10), 10)}${ANSI.reset} ${ANSI.magenta}${padAnsi(truncate(d.lifecycleStage.replace('STAGE_', 'S'), 9), 9)}${ANSI.reset} ${ANSI.dim}${truncate(d.messagePreview, Math.max(15, maxRightMsg - 40))}${ANSI.reset}`));
      }
    } else {
      const fq = st.filterQuery ? ` | FILTER: "${st.filterQuery}"` : '';
      colBTitle = `NODEMON & SERVER LOGS (${st.suppressedDuplicates} DUPES FILTERED${fq})`;
      const filteredFeed = st.serverFeed.filter((e: any) => !st.filterQuery || e.message.toLowerCase().includes(st.filterQuery.toLowerCase()));
      if (filteredFeed.length === 0) colBLines.push(`  ${ANSI.dim}Waiting for nodemon or server activity...${ANSI.reset}`);
      else filteredFeed.slice(-maxOutputLines).forEach((e: any) => colBLines.push(`  ${ANSI.dim}${e.time}${ANSI.reset} ${levelColor(e.level)}[${e.level.padEnd(4)}]${ANSI.reset} ${ANSI.white}${truncate(e.message, maxRightMsg)}${ANSI.reset}`));
    }
    lines.push(`${ANSI.slate}┌─ ${ANSI.white}${ANSI.bold}CONTROLS${ANSI.reset} ${ANSI.slate}${'─'.repeat(Math.max(0, leftW - 10))}┬─ ${ANSI.white}${ANSI.bold}${colBTitle}${ANSI.reset} ${ANSI.slate}${'─'.repeat(Math.max(0, rightW - colBTitle.length - 5))}┐${ANSI.reset}\x1b[K`);
    const totalRows = Math.max(colALines.length, colBLines.length);
    for (let i = 0; i < totalRows; i++) lines.push(`${padAnsi(colALines[i] || '', leftW)}${ANSI.slate}${colGap}${ANSI.reset}${colBLines[i] || ''}\x1b[K`);
    lines.push(`${ANSI.slate}└─${'─'.repeat(leftW)}┴─${'─'.repeat(rightW)}┘${ANSI.reset}\x1b[K`);
  }

  lines.push(`${divider}\x1b[K`);
  rawStdoutWrite(lines.join('\n') + '\x1b[J\n');
  if (st.rlInstance && !st.rawKeypadActive) st.rlInstance.prompt(true);
}
