import type { CliMenuPage } from './devCliRenderer.fp.js';
import { campaignTelemetryCollector } from '../services/whatsapp/campaignTelemetryCollector.service.js';

export interface CliMenuContext {
  menuPage: CliMenuPage;
  port: number;
  filterMode: string;
  navigateToMenu: (page: CliMenuPage) => void;
  pauseCampaign: (part: string) => string[];
  resumeCampaign: (part: string) => string[];
  executeCommand: (cmd: string) => string[];
  pushLog: (entry: { channel: 'WHATSAPP' | 'SERVER' | 'CAMPAIGNS' | 'SYSTEM'; level: 'INFO' | 'WARN' | 'ERROR'; message: string }) => void;
}

export function handleCliMenuDigit(ctx: CliMenuContext, digit: string): string[] {
    if (ctx.menuPage === 'HOME') {
      if (digit === '1') {
        ctx.navigateToMenu('WHATSAPP');
        const snap = campaignTelemetryCollector.getSnapshot();
        return [
          `┌─ KEYPAD [1: WHATSAPP & FLEET] — WhatsApp & Fleet menu ─────────────────────────┐`,
          `│ Primary: ${snap.whatsappConnected ? 'CONNECTED' : 'DISCONNECTED'}                                                    │`,
          `│ [1] Fleet & Sessions (Accounts, Active Sessions, Online/Disconnected)          │`,
          `│ [2] Reconnect Primary (+971505760056)                                          │`,
          `│ [3] Connect All Fleet (connectAllAccounts)                                     │`,
          `│ [4] Pair Primary w/ Pairing Code (+971505760056)                               │`,
          `│ [5] Pair Specific Account (type: pair <phone|index>)                           │`,
          `│ NAV: [0] Back  [00] Home                                                       │`,
          `└────────────────────────────────────────────────────────────────────────────────┘`,
        ];
      }
      if (digit === '2') {
        ctx.navigateToMenu('CAMPAIGNS');
        const snap = campaignTelemetryCollector.getSnapshot();
        return [
          `Campaigns menu | P1 [${snap.parts.part1.status}] ${snap.parts.part1.sent}/${snap.parts.part1.total} | P6 [${snap.parts.part6.status}] ${snap.parts.part6.sent}/${snap.parts.part6.total}`,
        ];
      }
      if (digit === '3') {
        ctx.navigateToMenu('SERVER');
        return [`Server & Logs menu | Port :${ctx.port} | Filter: ${ctx.filterMode}`];
      }
      if (digit === '4') {
        void import('../services/whatsapp/LindaMultiSimPoolService.js')
          .then(({ lindaMultiSimPool }) => lindaMultiSimPool.connectAccount('971505760056'))
          .catch((err: unknown) => {
            ctx.pushLog({
              channel: 'WHATSAPP',
              level: 'ERROR',
              message: err instanceof Error ? err.message : 'Primary reconnect failed',
            });
          });
        return ['Triggered Primary Master (+971505760056) reconnect...'];
      }
      if (digit === '5') return ctx.pauseCampaign('ALL');
      if (digit === '6') return ctx.resumeCampaign('ALL');
      if (digit === '7') return ctx.executeCommand('retry');
      if (digit === '8') return ctx.executeCommand('filter err');
      if (digit === '9') {
        ctx.navigateToMenu('WHITE_CAVES');
        void import('../database.js')
          .then(({ prisma }) => prisma.organizationDivision.findMany({ include: { organization: true }, orderBy: { code: 'asc' } }))
          .then((divs) => {
            if (divs.length > 0) {
              divs.forEach((d: any, idx: number) => {
                ctx.pushLog({
                  channel: 'SERVER',
                  level: 'INFO',
                  message: `[9.${idx + 1}] ${d.name} (${d.code}) -> Parent: ${d.organization?.companyName ?? 'White Caves Real Estate LLC'} | Kind: ${d.kind}`,
                });
              });
            }
          })
          .catch(() => { /* fallback already shown */ });
        return [
          'White Caves Root -> 2 Child Divisions:',
          '  [1] White Caves HQ (WHITE_CAVES_HQ) — 13-Floor Tower (Floors 1-12 Departments + Floor 13 MD Suite)',
          '  [2] AICC-Sanctum (AICC_SANCTUM) — Autonomous AI Command & Control Mesh (Levels 0-5)',
        ];
      }
      return [`Invalid HOME option "${digit}". Use 1-9, 0 (Back), or 00 (Home).`];
    }

    if ((ctx.menuPage as CliMenuPage) === 'WHITE_CAVES') {
      if (digit === '1') {
        ctx.navigateToMenu('WHITE_CAVES_HQ');
        return [
          '┌─ WHITE CAVES HQ (13-FLOOR TOWER) — 12 LOCKED DEPARTMENTS ──────────────────────┐',
          '│ [1] DEPT-01 Customer Experience, Concierge & Hospitality (Fl 1)                │',
          '│ [2] DEPT-02 Marketing, Branding & Digital Acquisition (Fl 2)                   │',
          '│ [3] DEPT-03 Human Resources, Performance & Recruiting (Fl 3)                   │',
          '│ [4] DEPT-04 Technology, Systems & Digital Infrastructure (Fl 4)                │',
          '│ [5] DEPT-05 Sales, Services & Operations (Fl 5)                                │',
          '│ [6] DEPT-06 Inventory, Portfolio & Asset Management (Fl 6)                     │',
          '│ [7] DEPT-07 Partnerships, Alliances & Capital Growth (Fl 7)                    │',
          '│ [8] DEPT-08 Media, Public Relations & Communications (Fl 8)                    │',
          '│ [9] DEPT-09 Research, Analytics & Market Intelligence (Fl 9)                   │',
          '│ [10] DEPT-10 Accounting, Finance & Tax (Fl 10)                                 │',
          '│ [11] DEPT-11 Legal, Compliance & Audit (Fl 11)                                 │',
          '│ [12] DEPT-12 Executive, Governance & Strategy (Fl 12)                          │',
          '│ [13] Floor 13 — Arslan Malik (MD-01 Executive Suite)                           │',
          '│ NAV: [0] Back  [00] Home                                                       │',
          '└────────────────────────────────────────────────────────────────────────────────┘',
        ];
      }
      if (digit === '2') {
        ctx.navigateToMenu('AICC_SANCTUM');
        return [
          '┌─ AICC-SANCTUM (AUTONOMOUS AI MESH) ────────────────────────────────────────────┐',
          '│ Level 0: AI Zoe (COO) | Level 1: 12 Directors | Level 2: 108 Managers          │',
          '│ Level 3: 1,296 Assistant Managers | Level 4: 11,664 Supervisors                │',
          '│ NAV: [0] Back  [00] Home                                                       │',
          '└────────────────────────────────────────────────────────────────────────────────┘',
        ];
      }
      return [`Invalid WHITE_CAVES option "${digit}". Use 1 (White Caves HQ), 2 (AICC-Sanctum), 0 (Back), or 00 (Home).`];
    }

    if (ctx.menuPage === 'WHATSAPP') {
      if (digit === '1') {
        const snap = campaignTelemetryCollector.getSnapshot();
        void import('../services/whatsapp/LindaMultiSimPoolService.js')
          .then(({ lindaMultiSimPool }) => {
            const telemetry = lindaMultiSimPool.getPoolTelemetry();
            const disconnectedCount = Math.max(0, telemetry.poolSize - telemetry.connectedCount);
            ctx.pushLog({
              channel: 'WHATSAPP',
              level: 'INFO',
              message: `Fleet Summary: ${telemetry.poolSize} accounts | ${telemetry.connectedCount} online | ${disconnectedCount} disconnected | Active: ${telemetry.activeAccount ?? 'none'}`,
            });
            telemetry.accounts.forEach((acc, idx: number) => {
              ctx.pushLog({
                channel: 'WHATSAPP',
                level: acc.isConnected ? 'INFO' : 'WARN',
                message: `  [${idx + 1}] ${acc.phoneNumber} (${acc.simTier}) — ${acc.isConnected ? 'ONLINE' : 'DISCONNECTED'}`,
              });
            });
          })
          .catch((err: unknown) => {
            ctx.pushLog({
              channel: 'WHATSAPP',
              level: 'ERROR',
              message: err instanceof Error ? err.message : 'Failed to fetch WhatsApp fleet telemetry',
            });
          });
        return [
          `WhatsApp Fleet & Sessions | Primary: ${snap.whatsappConnected ? 'CONNECTED' : 'DISCONNECTED'}`,
          'Fetching 10-SIM fleet accounts, active sessions, and online/disconnected counts -> check Server Logs.',
          'Tip: Type "pair <phone|index>" (e.g. "pair 2" or "pair 971505760056") to reconnect any disconnected line with a pairing code.',
        ];
      }
      if (digit === '2') {
        void import('../services/whatsapp/LindaMultiSimPoolService.js')
          .then(async ({ lindaMultiSimPool }) => {
            lindaMultiSimPool.switchActiveAccount('971505760056');
            const res = await lindaMultiSimPool.connectAccount('971505760056');
            ctx.pushLog({
              channel: 'WHATSAPP',
              level: res.isConnected ? 'INFO' : 'WARN',
              message: `Primary Master (+971505760056) active | status=${res.status} | connected=${res.isConnected} | qrAvailable=${res.qrAvailable}`,
            });
          })
          .catch((err: unknown) => {
            ctx.pushLog({
              channel: 'WHATSAPP',
              level: 'ERROR',
              message: err instanceof Error ? err.message : 'Primary reconnect failed',
            });
          });
        return ['Triggered Primary Master (+971505760056) session restore & set active...'];
      }
      if (digit === '3') {
        void import('../services/whatsapp/LindaMultiSimPoolService.js')
          .then(async ({ lindaMultiSimPool }) => {
            const results = await lindaMultiSimPool.connectAllAccounts();
            const connected = Array.isArray(results) ? results.filter((r: { isConnected?: boolean }) => r.isConnected).length : 0;
            const total = Array.isArray(results) ? results.length : 0;
            ctx.pushLog({
              channel: 'WHATSAPP',
              level: connected === total ? 'INFO' : 'WARN',
              message: `Fleet session restore complete: ${connected}/${total} accounts connected.`,
            });
          })
          .catch((err: unknown) => {
            ctx.pushLog({
              channel: 'WHATSAPP',
              level: 'ERROR',
              message: err instanceof Error ? err.message : 'Fleet connect failed',
            });
          });
        return ['Triggered connectAllAccounts() to restore all saved WhatsApp fleet sessions...'];
      }
      if (digit === '4') {
        return ctx.executeCommand('pair 971505760056');
      }
      if (digit === '5') {
        return [
          'Pair Specific WhatsApp Account:',
          '  Type "pair <phone|index>" and press Enter (e.g. "pair 1", "pair 2", or "pair 971505760056").',
          '  Use [1] Fleet & Sessions first to view account indices and online/disconnected status.',
        ];
      }
      return [`Invalid WHATSAPP option "${digit}". Use 1-5, 0 (Back), or 00 (Home).`];
    }

    if (ctx.menuPage === 'CAMPAIGNS') {
      if (digit === '1') return ctx.executeCommand('status');
      if (digit === '2') return ctx.pauseCampaign('ALL');
      if (digit === '3') return ctx.resumeCampaign('ALL');
      if (digit === '4') return ctx.pauseCampaign('part1');
      if (digit === '5') return ctx.resumeCampaign('part1');
      if (digit === '6') return ctx.pauseCampaign('part6');
      if (digit === '7') return ctx.resumeCampaign('part6');
      if (digit === '8') return ctx.executeCommand('retry');
      return [`Invalid CAMPAIGNS option "${digit}". Use 1-8, 0 (Back), or 00 (Home).`];
    }

    if (ctx.menuPage === 'SERVER') {
      if (digit === '1') {
        return [`Server :${ctx.port} [ONLINE] | Filter: ${ctx.filterMode} | Logs: ${this.entries.length}`];
      }
      if (digit === '2') return ctx.executeCommand('filter all');
      if (digit === '3') return ctx.executeCommand('filter err');
      if (digit === '4') return ctx.executeCommand('filter p1');
      if (digit === '5') return ctx.executeCommand('filter p6');
      if (digit === '6') return ctx.executeCommand('clear');
      if (digit === '7') return ctx.executeCommand('dump');
      return [`Invalid SERVER option "${digit}". Use 1-7, 0 (Back), or 00 (Home).`];
    }

    if ((ctx.menuPage as CliMenuPage) === 'WHITE_CAVES') {
      if (digit === '1') {
        return [`White Caves Ecosystem: Server :${ctx.port} [ONLINE] | CRM :3000 | Web :3001`];
      }
      if (digit === '2') {
        return ['Canonical Ports: Server :5001 | CRM :3000 | Web :3001 | Aegis :3333 | Mobile :8081'];
      }
      if (digit === '3') {
        return ['Statutory & AED Status: UAE 5% VAT + 9% Corp Tax | DLD/Ejari Idempotency ACTIVE'];
      }
      return [`Invalid WHITE_CAVES option "${digit}". Use 1-3, 0 (Back), or 00 (Home).`];
    }

    return [`Unknown menu state.`];
}
