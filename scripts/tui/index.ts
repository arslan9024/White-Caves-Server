import readline from 'node:readline';
import { TuiApiClientService } from './tuiApiClient.service.js';
import {
  TUI_COMMANDS,
  formatApiResponse,
  normalizeCustomPath,
  renderSplitTuiScreen,
} from './tuiCommands.fp.js';

const POLL_INTERVAL_MS = 4000;

async function runInteractiveTui(): Promise<void> {
  const client = new TuiApiClientService();
  let online = await client.checkOnline();
  let tailEnabled = false;
  let tailTimer: NodeJS.Timeout | null = null;
  let retryTimer: NodeJS.Timeout | null = null;
  const outputLines: string[] = [];

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: 'tui> ',
  });

  const appendOutput = (text: string): void => {
    const lines = text.split('\n');
    outputLines.push(...lines);
    if (outputLines.length > 120) {
      outputLines.splice(0, outputLines.length - 120);
    }
  };

  const renderScreen = (): void => {
    if (process.stdout.isTTY) {
      process.stdout.write('\x1B[2J\x1B[H');
    }
    console.log(
      renderSplitTuiScreen({
        port: client.port,
        online,
        tailEnabled,
        outputLines,
      })
    );
  };

  const stopTimers = (): void => {
    if (tailTimer) clearInterval(tailTimer);
    if (retryTimer) clearInterval(retryTimer);
    tailTimer = null;
    retryTimer = null;
  };

  retryTimer = setInterval(async () => {
    if (!online) {
      const nowOnline = await client.checkOnline();
      if (nowOnline) {
        online = true;
        appendOutput(`[TUI] Connected to server :${client.port}`);
        renderScreen();
        rl.prompt();
      }
    }
  }, POLL_INTERVAL_MS);

  const toggleTail = (): void => {
    tailEnabled = !tailEnabled;
    if (tailEnabled) {
      appendOutput('[TUI] Live Fleet/Health tail enabled (polling every 4s)...');
      renderScreen();
      tailTimer = setInterval(async () => {
        const res = await client.request('GET', '/api/whatsapp/fleet/health');
        online = !res.offline;
        if (res.offline) {
          appendOutput(`[TAIL] Server :${client.port} Offline — waiting for npm run dev...`);
        } else {
          appendOutput(formatApiResponse('Live Fleet Tail', res.status, res.data));
        }
        renderScreen();
        rl.prompt();
      }, POLL_INTERVAL_MS);
    } else if (tailTimer) {
      clearInterval(tailTimer);
      tailTimer = null;
      appendOutput('[TUI] Live tail disabled.');
      renderScreen();
    }
  };

  renderScreen();
  rl.prompt();

  rl.on('line', async (line: string) => {
    const input = line.trim();
    if (input.toLowerCase() === 'q' || input.toLowerCase() === 'quit' || input.toLowerCase() === 'exit') {
      stopTimers();
      rl.close();
      return;
    }

    if (input === '4') {
      toggleTail();
      rl.prompt();
      return;
    }

    if (input === '5') {
      rl.question('Enter GET path (e.g. /api/aegis/health): ', async (rawPath) => {
        const targetPath = normalizeCustomPath(rawPath);
        const res = await client.request('GET', targetPath);
        online = !res.offline;
        if (res.offline) {
          appendOutput(`Server :${client.port} Offline — waiting for npm run dev...`);
        } else {
          appendOutput(formatApiResponse(`GET ${targetPath}`, res.status, res.data));
        }
        renderScreen();
        rl.prompt();
      });
      return;
    }

    if (input === '6') {
      rl.question('Enter AEGIS/Keypad command (e.g. health, 1, pair +971...): ', async (rawCmd) => {
        const command = rawCmd.trim();
        if (!command) {
          renderScreen();
          rl.prompt();
          return;
        }
        const res = await client.request('POST', '/api/system/tui/execute', { command });
        online = !res.offline;
        if (res.offline) {
          appendOutput(`Server :${client.port} Offline — waiting for npm run dev...`);
        } else {
          appendOutput(formatApiResponse(`TUI Execute: ${command}`, res.status, res.data));
        }
        renderScreen();
        rl.prompt();
      });
      return;
    }

    const cmd = TUI_COMMANDS.find((c) => c.key === input);
    if (cmd) {
      const res = await client.request(cmd.method, cmd.path);
      online = !res.offline;
      if (res.offline) {
        appendOutput(`Server :${client.port} Offline — waiting for npm run dev...`);
      } else {
        appendOutput(formatApiResponse(cmd.label, res.status, res.data));
      }
      renderScreen();
    } else if (input.toLowerCase() === 'clear' || input.toLowerCase() === 'cls') {
      outputLines.length = 0;
      renderScreen();
    } else if (input.startsWith('/')) {
      const targetPath = normalizeCustomPath(input);
      const res = await client.request('GET', targetPath);
      online = !res.offline;
      if (res.offline) {
        appendOutput(`Server :${client.port} Offline — waiting for npm run dev...`);
      } else {
        appendOutput(formatApiResponse(`GET ${targetPath}`, res.status, res.data));
      }
      renderScreen();
    } else if (input.length > 0) {
      const res = await client.request('POST', '/api/system/tui/execute', { command: input });
      online = !res.offline;
      if (res.offline) {
        appendOutput(`Server :${client.port} Offline — waiting for npm run dev...`);
      } else {
        appendOutput(formatApiResponse(`TUI Execute: ${input}`, res.status, res.data));
      }
      renderScreen();
    }

    rl.prompt();
  });

  rl.on('close', () => {
    stopTimers();
    console.log('\n[TUI] Exited cleanly. Backend server untouched.');
    process.exit(0);
  });
}

runInteractiveTui().catch((err) => {
  console.error('[TUI] Fatal startup error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
