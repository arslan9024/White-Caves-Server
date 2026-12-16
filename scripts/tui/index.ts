import readline from 'node:readline';
import { TuiApiClientService } from './tuiApiClient.service.js';
import {
  TUI_COMMANDS,
  formatApiResponse,
  formatTuiBanner,
  normalizeCustomPath,
} from './tuiCommands.fp.js';

const POLL_INTERVAL_MS = 4000;

async function runInteractiveTui(): Promise<void> {
  const client = new TuiApiClientService();
  let online = await client.checkOnline();
  let tailEnabled = false;
  let tailTimer: NodeJS.Timeout | null = null;
  let retryTimer: NodeJS.Timeout | null = null;

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: 'tui> ',
  });

  const renderHeader = (): void => {
    console.log(formatTuiBanner(client.port, online, tailEnabled));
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
        console.log(`\n[TUI] Connected to server :${client.port}`);
        renderHeader();
        rl.prompt();
      }
    }
  }, POLL_INTERVAL_MS);

  const toggleTail = (): void => {
    tailEnabled = !tailEnabled;
    if (tailEnabled) {
      console.log('\n[TUI] Live Fleet/Health tail enabled (polling every 4s)...');
      tailTimer = setInterval(async () => {
        const res = await client.request('GET', '/api/whatsapp/fleet/health');
        online = !res.offline;
        if (res.offline) {
          console.log(`\n[TAIL] Server :${client.port} Offline — waiting for npm run dev...`);
        } else {
          console.log(formatApiResponse('Live Fleet Tail', res.status, res.data));
        }
        rl.prompt();
      }, POLL_INTERVAL_MS);
    } else if (tailTimer) {
      clearInterval(tailTimer);
      tailTimer = null;
      console.log('\n[TUI] Live tail disabled.');
    }
  };

  renderHeader();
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
          console.log(`\nServer :${client.port} Offline — waiting for npm run dev...`);
        } else {
          console.log(formatApiResponse(`GET ${targetPath}`, res.status, res.data));
        }
        rl.prompt();
      });
      return;
    }

    const cmd = TUI_COMMANDS.find((c) => c.key === input);
    if (cmd) {
      const res = await client.request(cmd.method, cmd.path);
      online = !res.offline;
      if (res.offline) {
        console.log(`\nServer :${client.port} Offline — waiting for npm run dev...`);
      } else {
        console.log(formatApiResponse(cmd.label, res.status, res.data));
      }
    } else if (input.length > 0) {
      console.log(`Unknown command "${input}". Enter 1-5 or q.`);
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
