/**
 * AEGIS V6.0 Unified Process Supervisor (PM2)
 * Launches White-Caves-Server (:5000) and Cloudflare Tunnel (1c455631-5076-4685-aa69-64fed903b346)
 * with exponential backoff restarts and single-instance port safety.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const portsManifestPath = path.resolve(__dirname, '..', 'ports.manifest.json');
const portsManifest = JSON.parse(fs.readFileSync(portsManifestPath, 'utf8'));
const serverPort = String(portsManifest.ports.server);

try {
  const frontendDir = path.resolve(__dirname, '..', '..', 'White-Caves-Frontend');
  spawnSync('npx', ['tsx', 'scripts/syncCloudflaredIngress.ts'], {
    cwd: frontendDir,
    stdio: 'inherit',
    shell: true,
    timeout: 8000,
  });
} catch {
  // Non-blocking preflight: never prevent PM2 from booting the stack
}

module.exports = {
  apps: [
    {
      name: 'white-caves-server',
      script: 'npx',
      args: 'tsx server/index.ts',
      cwd: '..',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_restarts: 20,
      min_uptime: '10s',
      restart_delay: 3000,
      exp_backoff_restart_delay: 2000,
      kill_timeout: 12000,
      max_memory_restart: '320M',
      node_args: '--max-old-space-size=256',
      env: {
        NODE_ENV: 'production',
        HOST: '0.0.0.0',
        PORT: serverPort,
        CF_TUNNEL_ACTIVE: 'true',
        PUBLIC_SERVER_URL: 'https://api.whitecaves.com',
      },
    },
    {
      name: 'white-caves-tunnel',
      script: 'cloudflared',
      args: 'tunnel run 1c455631-5076-4685-aa69-64fed903b346',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_restarts: 20,
      min_uptime: '10s',
      restart_delay: 3000,
      exp_backoff_restart_delay: 2000,
    },
  ],
};
