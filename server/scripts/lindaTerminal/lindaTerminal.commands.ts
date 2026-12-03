import os from 'node:os';
import qrcodeTerminal from 'qrcode-terminal';
import { lindaMultiSimPool } from '../../services/whatsapp/LindaMultiSimPoolService.js';
import { AGENTS, AgentName, formatUptime, terminalState as st } from './lindaTerminal.state.js';
import { pushUniqueOutput } from './lindaTerminal.render.js';

export async function handleCommand(trimmed: string): Promise<void> {
  const accounts = lindaMultiSimPool.listPoolAccounts();

  if (trimmed === '00' || trimmed.toLowerCase() === 'home') {
    st.campaignMenuMode = false;
    st.viewSelectMode = false;
    st.pairingSelectMode = 'none';
    st.pendingTargetPhone = '';
    st.pendingTargetAccId = '';
    pushUniqueOutput('INFO', 'Returned to ROOT HOME menu.');
    return;
  }

  if (st.campaignMenuMode) {
    if (trimmed === '0' || trimmed.toLowerCase() === 'back' || trimmed.toLowerCase() === 'q') {
      st.campaignMenuMode = false;
      pushUniqueOutput('INFO', 'Returned to ROOT menu.');
      return;
    }
    const { NinaAreaTargetManager } = await import('../../services/nina/ninaAreaTargetManager.js');
    const targetMgr = new NinaAreaTargetManager();
    const camp = targetMgr.getOrCreateAreaCampaign('DAMAC_HILLS_2');
    if (trimmed === '1') {
      targetMgr.setCampaignStatus(camp.campaignId, 'running', 'part-1-discovery-greeting');
      targetMgr.setCampaignStatus(camp.campaignId, 'running');
      process.env.LINDA_OUTREACH_PAUSED = 'false';
      const { triggerDh2Part1TickNow } = await import('../../services/nina/dh2Part1LiveRunner.js');
      void triggerDh2Part1TickNow();
      pushUniqueOutput('OK', '✓ DH2 Campaign Part 1 is now RUNNING.');
      return;
    }
    if (trimmed === '2') {
      targetMgr.setCampaignStatus(camp.campaignId, 'paused', 'part-1-discovery-greeting');
      targetMgr.setCampaignStatus(camp.campaignId, 'paused');
      process.env.LINDA_OUTREACH_PAUSED = 'true';
      pushUniqueOutput('WARN', '⏸ DH2 Campaign Part 1 is now PAUSED.');
      return;
    }
    if (trimmed === '3') {
      const { calculateCampaignEta } = await import('../../services/whatsapp/anti-ban/dubaiBusinessHoursGuard.js');
      const eta = calculateCampaignEta(camp.pendingCount, 48);
      pushUniqueOutput('INFO', `[DH2 Campaign ETA] Total: ${camp.totalUniqueOwnersCount} | Pending: ${eta.pendingCount} | Daily Cap: ${eta.dailyCapacity}/day | Est: ~${eta.remainingDays} days`);
      return;
    }
    if (trimmed === '4') {
      st.activePanelView = 'stats';
      st.campaignMenuMode = false;
      pushUniqueOutput('OK', 'Output Panel switched to: DH2 Campaign Stats');
      return;
    }
    pushUniqueOutput('WARN', 'Choose: [1] Play Part 1 | [2] Pause Part 1 | [3] Campaign ETA | [4] Phone-by-Phone Stats | [0] Back');
    return;
  }

  if (st.viewSelectMode) {
    if (trimmed === '0' || trimmed.toLowerCase() === 'back' || trimmed.toLowerCase() === 'q') {
      st.viewSelectMode = false;
      pushUniqueOutput('INFO', 'Returned to ROOT menu.');
      return;
    }
    const views: Record<string, typeof st.activePanelView> = { '1': 'all', '2': 'nodemon', '3': 'accounts', '4': 'linda', '5': 'sanctum', '6': 'stats', '7': 'nina_drafts', '8': 'gates', '9': 'audit' };
    if (views[trimmed]) {
      st.activePanelView = views[trimmed];
      st.viewSelectMode = false;
      pushUniqueOutput('OK', `Output Panel switched to: ${views[trimmed].toUpperCase()}`);
      return;
    }
    pushUniqueOutput('WARN', 'Choose [1] All | [2] Nodemon | [3] Accounts | [4] Linda | [5] Sanctum | [6] Stats | [7] Nina Drafts | [0] Back');
    return;
  }

  if (st.pairingSelectMode === 'category') {
    if (trimmed === '0' || ['cancel', 'back', 'q'].includes(trimmed.toLowerCase())) {
      st.pairingSelectMode = 'none';
      pushUniqueOutput('INFO', 'Returned to ROOT menu.');
      return;
    }
    const cats: Record<string, typeof st.selectedCategory> = { '1': 'master', '2': 'employee', '3': 'servant', '4': 'all' };
    if (cats[trimmed]) {
      st.selectedCategory = cats[trimmed];
      st.pairingSelectMode = 'account_list';
      pushUniqueOutput('INFO', `${cats[trimmed]} category selected.`);
      return;
    }
    if (trimmed === '5') {
      st.selectedCategory = 'master';
      st.pairingSelectMode = 'manual_phone';
      pushUniqueOutput('INFO', 'Enter phone number for new Master account:');
      return;
    }
    pushUniqueOutput('WARN', 'Choose [1] Master | [2] Employee | [3] Hunter | [4] All | [5] Manual | [0] Cancel');
    return;
  }

  if (st.pairingSelectMode === 'account_list') {
    if (trimmed === '0' || ['back', 'cancel'].includes(trimmed.toLowerCase())) {
      st.pairingSelectMode = 'category';
      pushUniqueOutput('INFO', 'Returned to Role Category menu.');
      return;
    }
    if (['n', 'add'].includes(trimmed.toLowerCase())) {
      st.pairingSelectMode = 'manual_phone';
      pushUniqueOutput('INFO', `Enter phone number for new ${st.selectedCategory.toUpperCase()} account:`);
      return;
    }
    const filtered = st.selectedCategory === 'all' ? accounts : accounts.filter((a: any) => a.role === st.selectedCategory);
    const selectedIdx = parseInt(trimmed, 10);
    if (!Number.isNaN(selectedIdx) && selectedIdx >= 1 && selectedIdx <= filtered.length) {
      const targetAcc = filtered[selectedIdx - 1];
      st.pendingTargetAccId = targetAcc.id;
      st.pendingTargetPhone = targetAcc.phoneNumber.replace(/\D/g, '');
      st.pairingSelectMode = 'method_choice';
      pushUniqueOutput('INFO', `[${st.pendingTargetAccId}] +${st.pendingTargetPhone} selected. Choose: [1] Pairing Code | [2] QR Code`);
      return;
    }
    pushUniqueOutput('WARN', `Invalid selection "${trimmed}". Choose 1-${filtered.length}, "n" to add, or "0" back.`);
    return;
  }

  if (st.pairingSelectMode === 'method_choice') {
    if (trimmed === '0' || ['cancel', 'back'].includes(trimmed.toLowerCase())) {
      st.pairingSelectMode = 'account_list';
      pushUniqueOutput('INFO', 'Returned to account list.');
      return;
    }
    const phone = st.pendingTargetPhone;
    const accId = st.pendingTargetAccId;
    st.pairingSelectMode = 'none';

    if (trimmed === '1') {
      pushUniqueOutput('INFO', `Requesting 8-digit pairing code for [${accId}] +${phone}...`);
      try {
        const result = await lindaMultiSimPool.requestAccountPairingCode(phone);
        pushUniqueOutput('PAIR', `🔑 [${accId}] +${phone} PAIRING CODE: ${result.pairingCode}`);
      } catch (err: any) {
        pushUniqueOutput('ERR', `Pairing failed for +${phone}: ${err instanceof Error ? err.message : String(err)}`);
      }
      return;
    }
    if (trimmed === '2') {
      pushUniqueOutput('INFO', `Fetching small QR code for [${accId}] +${phone}...`);
      try {
        const qrRes = await lindaMultiSimPool.getAccountQr(phone);
        if (qrRes?.isConnected) {
          st.activeQrDisplay = null;
          pushUniqueOutput('OK', `[${accId}] +${phone} is already linked and ready.`);
        } else if (qrRes?.rawQr) {
          qrcodeTerminal.generate(qrRes.rawQr, { small: true }, (asciiQr: string) => {
            st.activeQrDisplay = { phone, lines: asciiQr.split('\n').filter(Boolean) };
          });
          st.activePanelView = 'accounts';
          pushUniqueOutput('PAIR', `✓ Small QR for +${phone} ready in WhatsApp Fleet panel.`);
        } else {
          pushUniqueOutput('WARN', `[${accId}] +${phone} engine not ready yet (${qrRes?.status}).`);
        }
      } catch (err: any) {
        pushUniqueOutput('ERR', `QR fetch failed for +${phone}: ${err instanceof Error ? err.message : String(err)}`);
      }
      return;
    }
    pushUniqueOutput('WARN', 'Please choose: [1] Pairing Code | [2] QR Code | [0] Back');
    return;
  }

  if (st.pairingSelectMode === 'manual_phone') {
    if (trimmed === '0' || trimmed.toLowerCase() === 'cancel') { st.pairingSelectMode = 'category'; return; }
    const cleanDigits = trimmed.replace(/[:@].*/, '').replace(/\D/g, '');
    const normalizedDigits = cleanDigits.startsWith('05') && cleanDigits.length === 10 ? `971${cleanDigits.slice(1)}` : cleanDigits;
    if (!normalizedDigits || normalizedDigits.length < 9) {
      pushUniqueOutput('WARN', `Invalid phone "${trimmed}". Enter e.g. 0563616136 or 971563616136 (or 0 to cancel)`);
      return;
    }
    const role = st.selectedCategory === 'all' ? 'master' : st.selectedCategory;
    const added = lindaMultiSimPool.addAccount({ phoneNumber: normalizedDigits, role, displayName: `${role} (+${normalizedDigits})` });
    pushUniqueOutput('OK', `✓ Added [${added.id}] +${normalizedDigits} as ${role.toUpperCase()}.`);
    st.pendingTargetAccId = added.id;
    st.pendingTargetPhone = normalizedDigits;
    st.pairingSelectMode = 'method_choice';
    pushUniqueOutput('INFO', `Choose pairing method for +${normalizedDigits}: [1] Pairing Code | [2] QR Code`);
    return;
  }

  if (/^campaign\b/i.test(trimmed)) {
    try {
      const { handleCampaignCommand } = await import('../../services/whatsapp/mdCampaignCommands.js');
      const out = await handleCampaignCommand(trimmed);
      for (const line of (out || '').split('\n').filter(Boolean)) pushUniqueOutput('INFO', `[Linda Campaign] ${line}`);
    } catch (err: any) {
      pushUniqueOutput('ERR', `Campaign failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    return;
  }

  const primary = lindaMultiSimPool.getPrimaryAccount();
  const [rawCmd, ...rest] = trimmed.split(/\s+/);
  const cmdMap: Record<string, string> = { '1': 'pair_menu', '2': 'view_menu', '3': 'health', '4': 'clear', '5': 'help', '6': 'cycle_agent', '7': 'campaign_menu', '0': 'q' };
  const cmd = cmdMap[rawCmd] || rawCmd;

  if (cmd === 'campaign_menu') { st.campaignMenuMode = true; pushUniqueOutput('INFO', 'Campaign Controls: [1] Play | [2] Pause | [3] ETA | [0] Back'); }
  else if (cmd === 'pair_menu') { st.pairingSelectMode = 'category'; pushUniqueOutput('INFO', 'Select Role: [1] Master | [2] Employee | [3] Hunter | [4] All | [5] + Add'); }
  else if (cmd === 'view_menu') { st.viewSelectMode = true; pushUniqueOutput('INFO', 'Select Output Panel: [1] All | [2] Nodemon | [3] Accounts | [4] Linda | [5] Sanctum'); }
  else if (cmd === 'cycle_agent') { st.activeAgent = AGENTS[(AGENTS.indexOf(st.activeAgent) + 1) % AGENTS.length]; }
  else if (cmd === 'g' || cmd === 'gates') {
    st.activePanelView = 'gates';
    pushUniqueOutput('OK', 'Output Panel switched to: GATES TELEMETRY');
  } else if (cmd === 'audit' || (cmd === 'a' && !rest[0])) {
    st.activePanelView = 'audit';
    const { runOldConversationAuditOnce } = await import('../../services/nina/oldConversationAuditService.js');
    const res = runOldConversationAuditOnce();
    pushUniqueOutput('OK', `Audit refreshed: ${res.totalAudited} audited (HOT:${res.hotLeads} WARM:${res.warmLeads} COLD:${res.coldLeads})`);
  } else if (cmd === 'r' || cmd === 'refresh') {
    pushUniqueOutput('OK', 'Dashboard refreshed.');
  } else if (cmd === '/filter') {
    const term = rest.join(' ').trim();
    st.filterQuery = !term || term.toLowerCase() === 'clear' ? '' : term;
    pushUniqueOutput('INFO', st.filterQuery ? `Filter active: "${st.filterQuery}"` : 'Filter cleared.');
  } else if (cmd === 'a' && rest[0]) {
    const candidate = rest[0].toLowerCase() as AgentName;
    if (AGENTS.includes(candidate)) st.activeAgent = candidate;
    else pushUniqueOutput('WARN', `Unknown agent "${rest[0]}". Choose: ${AGENTS.join(', ')}`);
  } else if (cmd === 'clear') {
    st.uniqueServerKeys.clear(); st.serverFeed.length = 0;
    for (const ag of AGENTS) { st.agentKeys[ag].clear(); st.agentFeeds[ag].length = 0; }
    st.suppressedDuplicates = 0;
    pushUniqueOutput('INFO', 'Server & Agent output feeds cleared.');
  } else if (cmd === 'status') {
    const online = accounts.filter((a: any) => a.isConnected).length;
    pushUniqueOutput('OK', `Status: ${online}/${accounts.length} SIM(s) connected.`);
  } else if (cmd === 'health') {
    const mem = process.memoryUsage();
    pushUniqueOutput('SYS', `Up ${formatUptime(Date.now() - st.startedAt)} | RSS ${Math.round(mem.rss / 1024 / 1024)}MB | Load ${os.loadavg()[0].toFixed(2)}`);
  } else if (cmd === 'sim') {
    pushUniqueOutput('INFO', accounts.map((a: any) => `${a.id}:${a.isConnected ? 'ON' : 'OFF'}(S${a.messagesSent}/R${a.messagesReceived})`).join(' | '));
  } else if (cmd === 'p') {
    const targetPhone = (rest[0] || primary.phoneNumber).replace(/\D/g, '');
    try { const res = await lindaMultiSimPool.requestAccountPairingCode(targetPhone); pushUniqueOutput('PAIR', `+${targetPhone} pairing code: ${res.pairingCode}`); }
    catch (err: any) { pushUniqueOutput('ERR', `Pairing failed: ${err instanceof Error ? err.message : String(err)}`); }
  } else if (cmd === 's' && rest.length >= 2) {
    const [to, ...msgParts] = rest;
    const best = lindaMultiSimPool.getBestConnectedEngine(primary.phoneNumber);
    if (!best) pushUniqueOutput('WARN', 'No connected WhatsApp engine. Press [1] to pair first.');
    else {
      try { const msgId = await best.engine.sendMessage(to, msgParts.join(' ')); pushUniqueOutput('SENT', `-> ${to} (id: ${msgId})`); }
      catch (err: any) { pushUniqueOutput('ERR', `Send failed: ${err instanceof Error ? err.message : String(err)}`); }
    }
  } else if (cmd === 'help') {
    pushUniqueOutput('INFO', 'Choices: [1] Pair | [2] Status | [3] Health | [4] Clear | s <phone> <msg> | sim | qr');
  } else {
    pushUniqueOutput('WARN', `Unknown choice "${rawCmd}". Press [5] for help.`);
  }
}
