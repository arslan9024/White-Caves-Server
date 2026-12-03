import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

interface PortsManifest {
  services?: {
    server?: { port?: number };
    frontend?: { port?: number };
    web?: { port?: number };
  };
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ROOT = path.resolve(__dirname, '..');
const MANIFEST_PATH = path.resolve(SERVER_ROOT, '..', 'ports.manifest.json');
const TUNNEL_ID = '1c455631-5076-4685-aa69-64fed903b346';

function resolveServerPort(): number {
  try {
    const raw = fs.readFileSync(MANIFEST_PATH, 'utf8');
    const parsed = JSON.parse(raw) as PortsManifest;
    return parsed.services?.server?.port ?? 5000;
  } catch {
    return 5000;
  }
}

const SERVER_PORT = resolveServerPort();
const HEALTH_URL = `http://127.0.0.1:${SERVER_PORT}/api/aegis/health`;

let serverProc: ChildProcess | null = null;
let tunnelProc: ChildProcess | null = null;
let shuttingDown = false;

function startServer(): void {
  if (shuttingDown) return;
  console.log(`[AEGIS] Starting White-Caves-Server on :${SERVER_PORT}...`);
  serverProc = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
    cwd: SERVER_ROOT,
    stdio: 'inherit',
    env: { ...process.env, PORT: String(SERVER_PORT) },
  });
  serverProc.on('exit', code => {
    if (shuttingDown) return;
    console.error(`[AEGIS] Server exited (${code}). Restarting in 3s...`);
    setTimeout(startServer, 3000);
  });
}

function startTunnel(): void {
  if (shuttingDown) return;
  console.log(`[AEGIS] Starting cloudflared tunnel ${TUNNEL_ID} (IPv4)...`);
  tunnelProc = spawn('cloudflared', ['tunnel', '--edge-ip-version', '4', 'run', TUNNEL_ID], {
    stdio: 'inherit',
  });
  tunnelProc.on('exit', code => {
    if (shuttingDown) return;
    console.error(`[AEGIS] cloudflared exited (${code}). Restarting in 3s...`);
    setTimeout(startTunnel, 3000);
  });
}

async function pollHealth(): Promise<void> {
  if (shuttingDown) return;
  try {
    const res = await fetch(HEALTH_URL, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) console.warn(`[AEGIS] Health HTTP ${res.status} on ${HEALTH_URL}`);
  } catch {
    console.warn(`[AEGIS] Waiting for ${HEALTH_URL}...`);
  }
}

process.on('SIGINT', () => {
  shuttingDown = true;
  serverProc?.kill();
  tunnelProc?.kill();
  process.exit(0);
});

startServer();
startTunnel();
setInterval(() => void pollHealth(), 10_000);
