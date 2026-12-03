const positiveInteger = (value: any, maximum: any, label: any) => {
  if (!/^[1-9]\d*$/.test(String(value)) || Number(value) > maximum) {
    throw new Error(`${label} must be an integer between 1 and ${maximum}`);
  }
  return Number(value);
};
const safeLabel = (value: any) => String(value).replace(/[\x00-\x1f\x7f-\x9f]/g, ' ').slice(0, 100);
const envInteger = (name: any, fallback: any, maximum: any) => {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value > 0 ? Math.min(value, maximum) : fallback;
};
const preview = (message: any) => {
  if (!message) return '';
  const body = String(message.body || '').replace(/[\x00-\x1f\x7f-\x9f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (body) return body.length > 48 ? `${body.slice(0, 47)}…` : body;
  return message.hasMedia ? `[${message.type || 'media'}]` : `[${message.type || 'message'}]`;
};
const timeAgo = (seconds: any, now = Date.now()) => {
  if (!seconds) return 'unknown time';
  const diff = Math.max(0, Math.round(now / 1000 - seconds));
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
};
const formatCount = (entry: any) => (entry.messages === null ? '?' : `${entry.messages}${entry.capped ? '+' : ''}`);
const isConversationId = (id: any) => typeof id === 'string' && /@(c\.us|g\.us|lid)$/.test(id);
const unreadOf = (chat: any) => Math.max(0, Number(chat?.unreadCount) || 0);
const applyEntry = (totals: any, entry: any, sign: any) => {
  totals.totalChats += sign;
  if (entry.group) totals.groups += sign;
  else totals.people += sign;
  if (entry.unread > 0) totals.unreadChats += sign;
  totals.unreadMessages += sign * entry.unread;
};

/** Short summary lines of a conversation report for the OUTPUT panel. */
export function conversationSummaryLines(report: any, { top = 5, now = Date.now() }: Record<string, any> = {}) {
  if (!report) return [];
  const last = report.last;
  const lines = [
    `Conversations: ${report.totalChats} (${report.individualChats} people, ${report.groupChats} groups) | ` +
      `Unread: ${report.unreadMessages} in ${report.unreadChats} chats | Messages counted: ${report.totalMessages}` +
      `${report.cappedChats ? '+' : ''} (in ${report.incoming} / out ${report.outgoing})`,
    last ? `Last conversation: #${last.number} ${last.name}${last.group ? ' [group]' : ''} · ${timeAgo(last.timestamp, now)} · ` +
      `${last.lastFromMe === null ? '' : last.lastFromMe ? 'you: ' : 'them: '}${last.lastPreview || '(no preview)'} · ${formatCount(last)} msgs` :
      'Last conversation: none',
  ];
  const ranked = report.entries.filter((entry: any) => entry.messages !== null).slice(0, top);
  if (ranked.length) {
    lines.push(`Recent chats (messages each): ${ranked.map((entry: any) => `#${entry.number} ${entry.name.slice(0, 18)} ${formatCount(entry)}`).join(' | ')}`);
  }
  lines.push(`Report ${new Date(report.generatedAt).toLocaleTimeString()} · ${(report.durationMs / 1000).toFixed(1)}s · ` +
    `count limit ${report.perChatLimit}/chat${report.skippedChats ? ` · ${report.skippedChats} chats not counted` : ''} · full list: convos`);
  return lines;
}

/** Full per-conversation table for the `convos` command. */
export function conversationReportLines(report: any, { now = Date.now() }: Record<string, any> = {}) {
  if (!report) return ['No conversation report yet. Run: convos [phone]'];
  const lines = [`CONVERSATION REPORT | ${report.phone}`, ...conversationSummaryLines(report, { top: 0, now }), ''];
  lines.push(`${'#'.padStart(4)}  ${'Chat'.padEnd(32)} ${'Msgs'.padStart(6)} ${'In'.padStart(5)} ${'Out'.padStart(5)} ${'Unread'.padStart(6)}  Last activity`);
  for (const entry of report.entries) {
    lines.push(`${String(entry.number).padStart(4)}  ${`${entry.name}${entry.group ? ' [g]' : ''}`.slice(0, 32).padEnd(32)} ` +
      `${formatCount(entry).padStart(6)} ${String(entry.messages === null ? '-' : entry.incoming).padStart(5)} ` +
      `${String(entry.messages === null ? '-' : entry.outgoing).padStart(5)} ${String(entry.unread).padStart(6)}  ${timeAgo(entry.timestamp, now)}`);
  }
  lines.push('', `"+" = at least this many (raise LINDA_CHAT_REPORT_LIMIT to count more). Analyze one chat: analyze ${report.phone} <#>`);
  return lines;
}

export class TerminalConversationAnalysis {
  accountClients: any;
  getFlowDeps: any;
  output: any;
  snapshots: any;
  reports: any;
  inboxes: any;
  listenedClients: any;
  onInboxChange: any;

  constructor({ accountClients, getFlowDeps, output = console.log, onInboxChange = null }: any) {
    this.accountClients = accountClients;
    this.getFlowDeps = getFlowDeps;
    this.output = output;
    this.snapshots = new Map();
    this.reports = new Map();
    this.inboxes = new Map();
    this.listenedClients = new WeakSet();
    this.onInboxChange = onInboxChange;
  }

  async connected(requestedPhone: any) {
    const deps = this.getFlowDeps();
    const configs = deps.sharedContext.accountConfigManager;
    const requested = requestedPhone || configs?.getMasterPhoneNumber();
    if (!requested) throw new Error('Configure a master account before inspecting conversations');
    const phone = configs?.getAllAccounts().find((account: any) =>
      account.phoneNumber.replace(/^\+/, '') === requested.replace(/^\+/, ''))?.phoneNumber || requested;
    const client = this.accountClients.get(phone);
    if (!client || deps.connectionManagers.get(phone)?.state !== 'CONNECTED' ||
        await client.getState() !== 'CONNECTED') {
      throw new Error(`Account ${phone} is not active; recover its saved session first`);
    }
    return { phone, client };
  }

  async list(phoneNumber: any, requestedPage = '1') {
    const page = positiveInteger(requestedPage, 10000, 'Page');
    const { phone, client } = await this.connected(phoneNumber);
    let snapshot = this.snapshots.get(phone);
    if (page === 1) {
      const chats = [...await client.getChats()].sort((a: any, b: any) => (b.timestamp || 0) - (a.timestamp || 0));
      if (this.accountClients.get(phone) !== client || this.getFlowDeps().connectionManagers.get(phone)?.state !== 'CONNECTED') {
        throw new Error('Account connection changed while listing chats; retry after recovery');
      }
      const seen = new Set();
      const entries: any[] = [];
      for (const chat of chats) {
        const id = chat.id?._serialized;
        if (!id || seen.has(id) || !/@(c\.us|g\.us|lid)$/.test(id)) continue;
        seen.add(id);
        entries.push({ id, name: safeLabel(chat.name || id), group: chat.isGroup === true });
      }
      snapshot = { client, entries };
      this.snapshots.set(phone, snapshot);
    }
    if (!snapshot || snapshot.client !== client) throw new Error('Run chats for this account again to refresh chat numbers');
    const pages = Math.max(1, Math.ceil(snapshot.entries.length / 20));
    if (page > pages) throw new Error(`Chat page does not exist; available pages: ${pages}`);
    const lines = [`CHATS | ${phone} | ${snapshot.entries.length} available | page ${page}/${pages}`];
    for (let i = (page - 1) * 20; i < Math.min(page * 20, snapshot.entries.length); i++) {
      const chat = snapshot.entries[i];
      lines.push(`${i + 1}. ${chat.name}${chat.group ? ' [group]' : ''}`);
    }
    lines.push('Use analyze <phone> <chat-number> [limit]. Local read-only statistics; no replies or external AI.');
    this.output(lines.join('\n'));
    return snapshot.entries.length;
  }

  async analyze(phoneNumber: any, requestedNumber: any, requestedLimit = '100') {
    const number = positiveInteger(requestedNumber, 1000000, 'Chat number');
    const limit = positiveInteger(requestedLimit, 500, 'Message limit');
    const { phone, client } = await this.connected(phoneNumber);
    const snapshot = this.snapshots.get(phone);
    if (!snapshot || snapshot.client !== client) throw new Error('Run chats for this account first; chat numbers are bound to the active session');
    const selected = snapshot.entries[number - 1];
    if (!selected) throw new Error('Unknown chat number; use the current chats list');
    const chat = await client.getChatById(selected.id);
    const fetched = await chat.fetchMessages({ limit });
    if (this.accountClients.get(phone) !== client || this.getFlowDeps().connectionManagers.get(phone)?.state !== 'CONNECTED') {
      throw new Error('Account connection changed during analysis; retry with a fresh chats list');
    }
    const seen = new Set();
    const messages = fetched.filter((message: any) => {
      const id = message.id?._serialized;
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    }).slice(-limit).sort((a: any, b: any) => (a.timestamp || 0) - (b.timestamp || 0));
    const incoming = messages.filter((message: any) => !message.fromMe).length;
    const report = {
      messages: messages.length, incoming, outgoing: messages.length - incoming,
      media: messages.filter((message: any) => message.hasMedia).length,
      incomingQuestions: messages.filter((message: any) => !message.fromMe && /\?/.test(message.body || '')).length,
      latestDirection: messages.length ? (messages.at(-1).fromMe ? 'outgoing' : 'incoming') : 'none',
    };
    this.output([
      `LOCAL ANALYSIS | ${selected.name} | ${phone}`,
      `Available sample: ${report.messages}/${limit} requested | Incoming: ${report.incoming} | Outgoing: ${report.outgoing}`,
      `Media: ${report.media} | Incoming messages containing "?": ${report.incomingQuestions} | Latest message: ${report.latestDirection}`,
      'Sample statistics only, not an AI summary or proof of an unanswered question.',
      'No message bodies printed or saved, no media downloaded, no external AI calls, no replies sent.',
      'WhatsApp may expose only part of the history. Read requests still communicate with WhatsApp.',
    ].join('\n'));
    return report;
  }

  /**
   * Analyze every conversation of an active account: total chats, last conversation and the
   * number of messages per chat (counted up to `perChatLimit`; `capped` marks "or more").
   * Chat numbers match the `chats` list, so `analyze <phone> <n>` works afterwards.
   */
  async overview(phoneNumber: any, {
    perChatLimit = envInteger('LINDA_CHAT_REPORT_LIMIT', 200, 5000),
    maxChats = envInteger('LINDA_CHAT_REPORT_MAX_CHATS', 500, 100000),
    concurrency = 3,
    onProgress = null,
  }: Record<string, any> = {}) {
    const { phone, client } = await this.connected(phoneNumber);
    const startedAt = Date.now();
    const stillConnected = () => this.accountClients.get(phone) === client &&
      this.getFlowDeps().connectionManagers.get(phone)?.state === 'CONNECTED';
    const chats = await client.getChats();
    if (!stillConnected()) throw new Error('Account connection changed while reading chats; retry after recovery');
    const seen = new Set();
    const valid: any[] = [];
    for (const chat of chats) {
      const id = chat.id?._serialized;
      if (!id || seen.has(id) || !/@(c\.us|g\.us|lid)$/.test(id)) continue;
      seen.add(id);
      valid.push(chat);
    }
    valid.sort((a: any, b: any) => (b.timestamp || 0) - (a.timestamp || 0));
    const entries = valid.map((chat: any, index: any) => ({
      number: index + 1,
      id: chat.id._serialized,
      name: safeLabel(chat.name || chat.id.user || chat.id._serialized),
      group: chat.isGroup === true,
      unread: Number(chat.unreadCount) || 0,
      timestamp: chat.timestamp || chat.lastMessage?.timestamp || 0,
      lastFromMe: chat.lastMessage ? chat.lastMessage.fromMe === true : null,
      lastPreview: preview(chat.lastMessage),
      messages: null,
      incoming: 0,
      outgoing: 0,
      capped: false,
    }));
    this.snapshots.set(phone, { client, entries: entries.map(({ id, name, group }: any) => ({ id, name, group })) });

    const toCount = entries.slice(0, maxChats);
    let next = 0;
    let done = 0;
    const worker = async () => {
      while (next < toCount.length) {
        const entry = toCount[next++];
        try {
          const fetched = await valid[entry.number - 1].fetchMessages({ limit: perChatLimit });
          const ids = new Set();
          const messages = fetched.filter((message: any) => {
            const id = message.id?._serialized;
            if (!id) return true;
            if (ids.has(id)) return false;
            ids.add(id);
            return true;
          });
          const msgCount = messages.length;
          entry.outgoing = messages.filter((message: any) => message.fromMe).length;
          entry.messages = msgCount;
          entry.incoming = msgCount - entry.outgoing;
          entry.capped = fetched.length >= perChatLimit;
        } catch {
          entry.messages = null;
        }
        done++;
        if (onProgress && (done % 25 === 0 || done === toCount.length)) onProgress(done, toCount.length);
        if (!stillConnected()) throw new Error('Account connection changed during the conversation report');
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, toCount.length)) }, worker));

    const counted = toCount.filter((entry: any) => entry.messages !== null);
    const report = {
      phone,
      generatedAt: Date.now(),
      durationMs: Date.now() - startedAt,
      perChatLimit,
      totalChats: entries.length,
      individualChats: entries.filter((entry: any) => !entry.group).length,
      groupChats: entries.filter((entry: any) => entry.group).length,
      unreadChats: entries.filter((entry: any) => entry.unread > 0).length,
      unreadMessages: entries.reduce((sum: any, entry: any) => sum + entry.unread, 0),
      countedChats: counted.length,
      skippedChats: entries.length - counted.length,
      totalMessages: counted.reduce((sum: any, entry: any) => sum + entry.messages, 0),
      incoming: counted.reduce((sum: any, entry: any) => sum + entry.incoming, 0),
      outgoing: counted.reduce((sum: any, entry: any) => sum + entry.outgoing, 0),
      cappedChats: counted.filter((entry: any) => entry.capped).length,
      last: entries[0] || null,
      busiest: [...counted].sort((a: any, b: any) => b.messages - a.messages)[0] || null,
      entries,
    };
    this.reports.set(phone, report);
    return report;
  }

  /**
   * Inbox counters (total conversations, unread messages) for an active account.
   *
   * Algorithm: one O(n) baseline over the chat list (no message fetching), then O(1) delta
   * updates driven by WhatsApp events, so there is no polling loop:
   *   unread_count(chat) → set that chat's exact unread value (authoritative)
   *   message(msg)       → discover a new conversation; never guess its unread count
   *   chat_removed(chat) → drop the chat from both totals
   * Totals are kept as running sums, so each event adjusts them by the per-chat delta.
   */
  async counts(phoneNumber: any, { refresh = false }: Record<string, any> = {}) {
    const { phone, client } = await this.connected(phoneNumber);
    const existing = this.inboxes.get(phone);
    if (existing?.client === client && (existing.loading || !refresh)) return existing.loading || existing.totals;
    const inbox: any = {
      client, chats: new Map(), ready: false, touched: new Set(), discovered: new Set(),
      totals: { phone, at: Date.now(), totalChats: 0, people: 0, groups: 0, unreadChats: 0, unreadMessages: 0 },
    };
    this.inboxes.set(phone, inbox);
    // Subscribe before the snapshot request so updates received while it loads win.
    this.listenForInboxChanges(phone, client);
    inbox.loading = (async () => {
      try {
        const chats = await client.getChats();
        if (this.accountClients.get(phone) !== client || this.inboxes.get(phone) !== inbox ||
            this.getFlowDeps().connectionManagers.get(phone)?.state !== 'CONNECTED') {
          throw new Error('Account connection changed while reading chats');
        }
        for (const chat of chats) {
          const id = chat.id?._serialized;
          if (!isConversationId(id) || inbox.chats.has(id) || inbox.touched.has(id)) continue;
          const entry = { group: chat.isGroup === true || id.endsWith('@g.us'), unread: unreadOf(chat) };
          inbox.chats.set(id, entry);
          applyEntry(inbox.totals, entry, 1);
        }
        for (const id of inbox.discovered) {
          if (inbox.chats.has(id) || inbox.touched.has(id)) continue;
          const entry = { group: id.endsWith('@g.us'), unread: 0 };
          inbox.chats.set(id, entry);
          applyEntry(inbox.totals, entry, 1);
        }
        inbox.touched.clear();
        inbox.discovered.clear();
        inbox.ready = true;
        inbox.totals.at = Date.now();
        return inbox.totals;
      } catch (error: any) {
        if (this.inboxes.get(phone) === inbox) this.inboxes.delete(phone);
        throw error;
      } finally {
        inbox.loading = null;
      }
    })();
    return inbox.loading;
  }

  listenForInboxChanges(phone: any, client: any) {
    if (this.listenedClients.has(client) || typeof client.on !== 'function') return;
    this.listenedClients.add(client);
    const current = () => {
      const inbox: any = this.inboxes.get(phone);
      return inbox?.client === client && this.accountClients.get(phone) === client &&
        this.getFlowDeps().connectionManagers.get(phone)?.state === 'CONNECTED' ? inbox : null;
    };
    const update = (inbox: any, id: any, change: any) => {
      const before = inbox.chats.get(id);
      const after = change(before);
      if (before?.group === after?.group && before?.unread === after?.unread) return;
      if (before) applyEntry(inbox.totals, before, -1);
      if (after) {
        inbox.chats.set(id, after);
        applyEntry(inbox.totals, after, 1);
      } else {
        inbox.chats.delete(id);
      }
      inbox.totals.at = Date.now();
      if (inbox.ready) this.onInboxChange?.(phone, inbox.totals);
    };
    client.on('unread_count', (chat: any) => {
      const inbox: any = current();
      const id = chat?.id?._serialized;
      if (!inbox || !isConversationId(id)) return;
      if (!inbox.ready) inbox.touched.add(id);
      update(inbox, id, (before: any) => ({
        group: before?.group ?? (chat.isGroup === true || id.endsWith('@g.us')),
        unread: unreadOf(chat),
      }));
    });
    const discover = (message: any) => {
      const inbox: any = current();
      const remote = message?.id?.remote;
      const id = remote?._serialized || remote || (message?.fromMe ? message?.to : message?.from);
      if (!inbox || !isConversationId(id)) return;
      if (!inbox.ready) {
        inbox.discovered.add(id);
      } else if (!inbox.chats.has(id)) {
        update(inbox, id, () => ({ group: id.endsWith('@g.us'), unread: 0 }));
      }
    };
    client.on('message', discover);
    client.on('message_create', discover);
    client.on('chat_removed', (chat: any) => {
      const inbox: any = current();
      const id = chat?.id?._serialized;
      if (!inbox || !isConversationId(id)) return;
      if (!inbox.ready) inbox.touched.add(id);
      if (inbox.chats.has(id)) update(inbox, id, () => null);
    });
  }

  getCounts(phone: any) {
    if (!phone) return null;
    const bare = String(phone).replace(/^\+/, '');
    for (const [key, inbox] of this.inboxes) {
      if (key.replace(/^\+/, '') === bare && inbox.ready &&
          this.accountClients.get(key) === inbox.client &&
          this.getFlowDeps().connectionManagers.get(key)?.state === 'CONNECTED') return inbox.totals;
    }
    return null;
  }

  getReport(phone: any) {
    if (!phone) return null;
    if (this.reports.has(phone)) return this.reports.get(phone);
    const bare = String(phone).replace(/^\+/, '');
    for (const [key, report] of this.reports) if (key.replace(/^\+/, '') === bare) return report;
    return null;
  }

  clear(phone: any) {
    this.snapshots.delete(phone);
    this.reports.delete(phone);
    this.inboxes.delete(phone);
  }
}
