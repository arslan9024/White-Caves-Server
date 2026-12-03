import registry from '../commands/LindaCommandRegistry.js';
import services from '../core/ServiceRegistry.js';

const action = (label: any, command: any, fields: any[] = [], extra: Record<string, any> = {}) => ({ label, command, fields, ...extra });
const field = (label: any, defaultValue?: any, pattern?: any) => ({ label, defaultValue, pattern });
const phoneField = field('Phone number including country code', undefined, /^\+?[1-9]\d{6,14}$/);
const spreadsheetField = field('Spreadsheet ID (no spaces)', undefined, /^\S+$/);
const numberField = field('Number (digits, optional +)', undefined, /^\+?\d{5,15}$/);
const sheetField = field('Sheet name (no spaces)', undefined, /^\S+$/);

export default class TerminalNumberMenu {
  [key: string]: any;
    summary: any;
  catalogNode: any;
dashboard: any;
  output: any;
  path: any;
  pending: any;
  root: any;

  constructor(dashboard: any, output = console.log) {
    this.dashboard = dashboard;
    this.output = output;
    this.path = [];
    this.pending = null;
    this.root = null;
  }

  refresh(show = true) {
    const accounts = this.dashboard.accountConfigManager?.getAllAccounts() || [];
    const devices = this.dashboard.deviceManager?.getAllDevices() || [];
    const commands = registry.getAllCommands();
    const handler = services.get('commandHandler');
    const categories = [...new Set(commands.map((command: any) => command.category))].sort();
    const knownPhones = new Set(accounts.map((account: any) => account.phoneNumber));
    const entries = [...accounts, ...devices.filter((device: any) => !knownPhones.has(device.phoneNumber))];
    const accountNodes = entries.map((account: any) => {
      const phone = account.phoneNumber;
      const role = ['primary', 'master'].includes(account.role) ? 'master' : 'servant';
      const manager = this.dashboard.connectionManagers?.get(phone);
      const active = this.dashboard.accountClients?.has(phone) && manager?.state === 'CONNECTED';
      const busy = manager?.isInitializing || manager?.isReconnecting;
      return {
        label: `${account.displayName || account.name || phone} (${phone})`,
        children: [
          action('Device details', `device ${phone}`),
          action('Account health', `health ${phone}`),
          action('Account metrics', `stats ${phone}`),
          busy ? { label: 'Recovery in progress', info: 'Wait for the current connection attempt to finish.' } :
            active ? { label: 'Session is active', info: 'No session recovery is needed.' } : action('Recover saved session', `recover ${phone}`),
          active || busy ? { label: 'Device linking not needed', info: 'Keep the current active or connecting session.' } :
            action(`Authenticate ${role} (choose QR/code)`, `relink ${role} ${phone}`),
          action('Disconnect locally (keep session)', `disconnect ${phone}`, [], { confirm: true }),
          action('Account analytics', `analytics account ${phone}`),
          { label: 'Conversations (local, read-only)', children: [
            action('List chats (refresh numbers)', `chats ${phone}`),
            action('More chats by page', `chats ${phone}`, [field('Page number', '2', /^[1-9]\d*$/)]),
            action('Analyze selected chat', `analyze ${phone}`, [
              field('Chat number from current list', undefined, /^[1-9]\d*$/),
              field('Message sample limit (1-500)', '100', /^(?:[1-9]\d?|[1-4]\d{2}|500)$/),
            ]),
          ] },
        ].map((item: any) => ({ ...item, phone })),
      };
    });
    this.summary = `Accounts: ${accounts.length} | Devices: ${devices.length} | WhatsApp commands: ${commands.length}`;
    this.root = {
      label: 'Linda numbered menu',
      children: [
        { label: 'Devices and accounts', children: [
          action('All accounts', 'accounts'),
          action('All devices', 'list'),
          action('Master accounts', 'masters'),
          action('Servant accounts', 'servants'),
          action('Link primary master', 'link master'),
          action('Add master account', 'link master', [phoneField, field('Display name', '')]),
          action('Restore all sessions', 'restore-sessions'),
          { label: `Select account/device (${entries.length})`, children: accountNodes },
          action('Relink master by phone', 'relink master', [phoneField]),
          action('Relink servant by phone', 'relink servant', [phoneField]),
          action('Relink device by phone', 'relink', [phoneField]),
          action('Request pairing code by phone', 'code', [phoneField]),
          action('Device details by phone', 'device', [phoneField]),
          action('Account health by phone', 'health', [phoneField]),
          action('Account metrics by phone', 'stats', [phoneField]),
          action('Recover session by phone', 'recover', [phoneField]),
          action('Disconnect by phone (keep session)', 'disconnect', [phoneField], { confirm: true }),
          action('Health of all accounts', 'health'),
          action('Restore master (reactivate saved session, no new code)', 'restore master'),
          action('Check master live before continuing', 'master check'),
          action('Make master ready (check, then restore if offline)', 'master ready'),
        ] },
        { label: 'Link master directly (no saved preference)', children: [
          action('Link with pairing code', 'link-code'),
          action('Link with QR code', 'link-qr'),
        ] },
        { label: 'Contacts / Goraha', children: [
          action('Contact status', 'goraha status'),
          action('Verify and recount', 'goraha verify'),
          action('Contact count', 'goraha contacts'),
          action('Search contacts', 'goraha filter', [field('Search text')]),
        ] },
        { label: 'Analytics', children: [
          action('Real-time dashboard', 'analytics'),
          action('Full report', 'analytics report'),
          action('Uptime report', 'analytics uptime'),
          action('Account analytics by phone', 'analytics account', [phoneField]),
        ] },
        { label: 'Google Sheets', children: [
          action('Read data', 'sheets read', [spreadsheetField, field('Range (no spaces)', 'Sheet1', /^\S+$/)]),
          action('Add row', 'sheets add', [spreadsheetField, sheetField, field('Row values separated by spaces')]),
          action('Update cell', 'sheets update', [spreadsheetField, field('Cell, e.g. Sheet1!A1 (no spaces)', undefined, /^\S+$/), field('Value')]),
          action('Delete row', 'sheets delete', [spreadsheetField, sheetField, field('Positive row number', '1', /^[1-9]\d*$/)], { confirm: true }),
          action('Search data', 'sheets search', [spreadsheetField, field('Range (no spaces)', 'Sheet1', /^\S+$/), field('Search text')]),
          action('Spreadsheet metadata', 'sheets info', [spreadsheetField]),
        ] },
        { label: 'System', children: [
          action('Health dashboard', 'status'),
          action('Text command help', 'help'),
          action('Exit terminal monitoring', 'quit', [], { confirm: true }),
          action('Campaigns (terminal only; headless sending)', 'campaigns'),
          action('All features: numbered list with counters', 'features'),
        ] },
        { label: `WhatsApp command catalog (${commands.length}; reference only)`, children: categories.map((category: any) => ({
          label: category,
          children: commands.filter((command: any) => command.category === category)
            .sort((a: any, b: any) => a.name.localeCompare(b.name))
            .map((command: any) => ({
              label: `!${command.name}${command.enabled ? '' : ' [disabled]'}`,
              info: [
                command.description, `Usage: ${command.usage}`,
                `Examples: ${(command.examples || []).join(' | ')}`,
                `Enabled: ${command.enabled ? 'yes' : 'no'} | Authentication: ${command.requiresAuth ? 'required' : 'not required'}`,
                `Handler registered: ${handler?.commandHandlers?.has(command.name) ? 'yes (may still be a placeholder)' : 'no'}`,
                command.helpText,
                'WhatsApp-only reference: not executed by this terminal menu.',
              ].filter(Boolean).join('\n'),
            })),
        })) },
        { label: 'Messaging & intelligence (restored)', children: [
          action('Send one message (confirm first)', 'send', [numberField, field('Message')]),
          action('Validate a number', 'validate', [numberField]),
          action('Health scores (all accounts)', 'score'),
          action('Sentiment of text', 'sentiment', [field('Text')]),
          action('Intent of text', 'intent', [field('Text')]),
          action('Compare names/phones', 'similar', [field('Two values separated by |, e.g. Ali Khan | Aly Khan')]),
          action('Find duplicate contacts in file', 'dedupe', [field('CSV/XLSX/JSON file path')]),
          action('Health score by phone', 'score', [phoneField]),
          action('List chats by phone', 'chats', [phoneField, field('Page number', '', /^[1-9]\d*$/)]),
          action('Analyze chat by phone', 'analyze', [
            phoneField,
            field('Chat number from the chats list', undefined, /^[1-9]\d*$/),
            field('Message sample limit (1-500)', '', /^(?:[1-9]\d?|[1-4]\d{2}|500)$/),
          ]),
          action('Conversation report (all chats, message counts)', 'convos', [
            field('Phone (blank = master account)', '', /^\+?[1-9]\d{6,14}$/),
          ]),
        ] },
        { label: 'Area owner outreach (owners sheet, new-conversation plan)', children: [
          action('Plan a project (existing chat / today / hold)', 'outreach', [
            field('Project name(s) or abbreviation, e.g. VARDON or JNP SYM'),
          ]),
          action('Owners sheet projects (owner counts)', 'outreach projects'),
          action('New-conversation budget (today / this month)', 'outreach budget'),
          action('Daily run now: plan + sheet status + draft campaign', 'outreach daily', [
            field('Project name(s), e.g. VARDON (empty = saved daily projects)', ''),
          ]),
          action('Daily run now: plan + sheet status + send today\'s picks', 'outreach send-today', [
            field('Project name(s), e.g. VARDON (empty = saved daily projects)', ''),
          ]),
          action('Automatic daily run: status', 'outreach auto'),
          action('Automatic daily run: draft mode', 'outreach auto draft', [
            field('Project name(s), e.g. VARDON'),
          ]),
          action('Automatic daily run: send mode', 'outreach auto send', [
            field('Project name(s), e.g. VARDON'),
          ]),
          action('Automatic daily run: off', 'outreach auto off'),
          action('Owners sheet changes since the last snapshot', 'outreach changes', [
            field('Project name(s) (empty = whole sheet)', ''),
          ]),
          action('Inbound wa.me link (owner messages first, no budget used)', 'outreach link', [
            field('Project name (optional)', ''),
          ]),
        ] },
      ],
    };
    this.catalogNode = this.root.children[6];
    const terminalActions = this.root.children.filter((node: any) => node !== this.catalogNode)
      .reduce((total: any, node: any) => total + this.countActions(node), 0);
    this.summary += ` | Terminal actions: ${terminalActions}`;
    this.path = [];
    this.pending = null;
    if (show) this.render();
  }

  /**
   * Every menu entry with its dotted code (type the code to run it), e.g. `1.13`, `8.2`.
   * `count(command)` returns a usage counter shown as ×n; the WhatsApp catalog is collapsed.
   */
  fullListLines(count: any = null) {
    if (!this.root) this.refresh(false);
    const lines = ['LINDA · ALL FEATURES · type a code (e.g. 8.2) and press Enter', this.summary];
    const walk = (node: any, prefix: any) => node.children.forEach((child: any, index: any) => {
      const codePath = [...prefix, index + 1];
      const code = codePath.join('.');
      const pad = '  '.repeat(prefix.length);
      if (!prefix.length) lines.push('', `[${code}] ${child.label.toUpperCase()}`);
      if (child === this.catalogNode) {
        lines.push(`  ${code}.x  ${child.children.length} categories (reference only) - type ${code} to browse`);
      } else if (child.children) {
        if (prefix.length) lines.push(`${pad}${code}  ${child.label}`);
        walk(child, codePath);
      } else if (child.info) {
        lines.push(`${pad}${code}  ${child.label} (info)`);
      } else {
        const args = child.fields.length ? ` ${child.fields.map((f: any) => f.defaultValue === undefined ? '<…>' : '[…]').join(' ')}` : '';
        const uses = count ? `  ×${count(child.command)}` : '';
        lines.push(`${pad}${code}  ${child.label}  → ${child.command}${args}${uses}`);
      }
    });
    walk(this.root, []);
    lines.push('', 'Type a full code (8.2) or a section number then item number. 0 = back | 00 = home | menu = current level | features = this list');
    return lines;
  }

  /** Short `code command ×n` cells for the pinned FEATURES panel (no per-account or catalog entries). */
  gridCells(count: (cmd?: any) => number = () => 0) {
    if (!this.root) this.refresh(false);
    const cells: any[] = [];
    this.root.children.forEach((section: any, s: any) => {
      if (section === this.catalogNode) return;
      section.children.forEach((child: any, i: any) => {
        if (child.children || child.info) return;
        cells.push(`${s + 1}.${i + 1} ${child.command} ×${count(child.command)}`);
      });
    });
    return cells;
  }

  /**
   * Top-level sections for the INPUT board: `{ code, label, uses, actions, cells }` where each
   * cell is `code command ×n` (submenus show `code ▸label`). The WhatsApp catalog has no cells.
   */
  sections(count: (cmd?: any) => number = () => 0) {
    if (!this.root) this.refresh(false);
    return this.root.children.map((section: any, s: any) => {
      const code = String(s + 1);
      if (section === this.catalogNode) {
        return { code, label: section.label, uses: 0, actions: 0, cells: [], reference: true };
      }
      let uses = 0;
      const cells = section.children.map((child: any, i: any) => {
        const childCode = `${code}.${i + 1}`;
        if (child.children) return `${childCode} ▸${child.label.replace(/\s*\(.*\)$/, '')} (${child.children.length})`;
        if (child.info) return `${childCode} ${child.label}`;
        const used = count(child.command);
        uses += used;
        return `${childCode} ${child.command} ×${used}`;
      });
      return { code, label: section.label, uses, actions: this.countActions(section), cells };
    });
  }

  nodeAt(path: any) {
    return path.reduce((node: any, number: any) => node?.children?.[number - 1], this.root);
  }

  countActions(node: any) {
    return node.children ? node.children.reduce((sum: any, child: any) => sum + this.countActions(child), 0) : 1;
  }

  render() {
    const node = this.nodeAt(this.path);
    this.output(`\n${node.label}\n${this.summary}`);
    node.children.forEach((child: any, index: any) => {
      const code = [...this.path, index + 1].join('.');
      const counts = child.children
        ? ` [${child.children.length} items; ${this.countActions(child)} actions/references]` : '';
      this.output(`  ${index + 1}. [${code}] ${child.label}${counts}`);
    });
    this.output('Number = select | dotted code = direct | 0 = back/cancel | 00 = home | menu = refresh counts');
    this.output('Typed commands still work. Codes stay fixed until you refresh the menu.');
  }

  promptField() {
    const { item, values } = this.pending;
    const next = item.fields[values.length];
    this.output(`${next.label}${next.defaultValue !== undefined ? ` [${next.defaultValue || 'optional'}]` : ''} (0 cancels):`);
  }

  finishAction(item: any, values: any) {
    if (item.phone) {
      const accounts = this.dashboard.accountConfigManager?.getAllAccounts() || [];
      const devices = this.dashboard.deviceManager?.getAllDevices() || [];
      if (![...accounts, ...devices].some((account: any) => account.phoneNumber === item.phone)) {
        this.output('That account/device is no longer available. Type menu to refresh the list.');
        return { handled: true };
      }
    }
    const command = [item.command, ...values].filter((value: any) => value !== '').join(' ');
    if (item.confirm) {
      this.pending = { confirmation: command };
      this.output(`Confirm "${command}": 1 = execute, 0 = cancel`);
      return { handled: true };
    }
    this.output(`Selected: ${command}`);
    return { handled: true, command };
  }

  handleInput(input: any) {
    const text = input.trim();
    if (this.pending) {
      if (text === '0' || text.toLowerCase() === 'cancel') {
        this.pending = null;
        this.output('Cancelled.');
        this.render();
        return { handled: true };
      }
      if (this.pending.confirmation) {
        if (text !== '1') {
          this.output('Enter 1 to confirm, or 0 to cancel.');
          return { handled: true };
        }
        const command = this.pending.confirmation;
        this.pending = null;
        return { handled: true, command };
      }
      const next = this.pending.item.fields[this.pending.values.length];
      const value = text || next.defaultValue;
      if (value === undefined) {
        this.output('A value is required.');
        this.promptField();
        return { handled: true };
      }
      if (/\r|\n/.test(value) || (value !== '' && next.pattern && !next.pattern.test(value))) {
        this.output(`Invalid value for ${next.label}. Enter a valid single-line value, or 0 to cancel.`);
        return { handled: true };
      }
      this.pending.values.push(value);
      if (this.pending.values.length < this.pending.item.fields.length) {
        this.promptField();
        return { handled: true };
      }
      const { item, values } = this.pending;
      this.pending = null;
      return this.finishAction(item, values);
    }
    if (text.toLowerCase() === 'menu') {
      this.refresh();
      return { handled: true };
    }
    if (!/^\d+(?:\.\d+)*$/.test(text)) {
      if (/^\d+\./.test(text)) {
        this.output('Invalid number code. Use whole-number paths such as 1.8.1.');
        return { handled: true };
      }
      return { handled: false };
    }
    if (!this.root) {
      this.refresh();
    }
    if (text === '0' || text === '00') {
      this.path = text === '00' ? [] : this.path.slice(0, -1);
      this.render();
      return { handled: true };
    }
    const selectedPath = text.includes('.') ? text.split('.').map(Number) : [...this.path, Number(text)];
    if (selectedPath.some((number: any) => !Number.isSafeInteger(number) || number < 1)) {
      this.output('Invalid number code. Type menu to view available choices.');
      return { handled: true };
    }
    const item = this.nodeAt(selectedPath);
    if (!item) {
      this.output('Unknown number code. Type menu to view available choices.');
      return { handled: true };
    }
    if (item.children) {
      this.path = selectedPath;
      this.render();
    } else if (item.info) {
      this.output(item.info);
    } else if (item.fields.length) {
      this.pending = { item, values: [] };
      this.promptField();
    } else {
      return this.finishAction(item, []);
    }
    return { handled: true };
  }
}
