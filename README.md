# White Caves Real Estate LLC — API & Backend Server (AEGIS V6.0)

[![CI](https://github.com/arslan9024/White-Caves-Server/actions/workflows/ci.yml/badge.svg)](https://github.com/arslan9024/White-Caves-Server/actions/workflows/ci.yml)
[![RERA](https://img.shields.io/badge/RERA_ORN-44483-blue.svg)](https://whitecaves.com)
[![DET](https://img.shields.io/badge/DET_License-1388443-red.svg)](https://whitecaves.com)

---

## Sovereign Governance & AEGIS V6.0 Architecture

| Rule | Detail |
|------|--------|
| **Sovereign Brain** | `Aegis-Sterling` orchestrates all governance |
| **Statutory Rules** | 46 Rules (`AEG-001`–`AEG-046`) |
| **Single-Purpose Law** | Every source file strictly `< 350` lines (`AEG-042`) |
| **Hybrid OOP/FP** | OOP classes for services/queues/sockets; Pure FP (`*.fp.ts`) for math/codecs/masking (`AEG-046`) |
| **Privacy Law** | Strict masking on `doorNumber`, `plotNumber`, `sdNumber`, `municipalityNo`, `dewaPremiseNo`, landlord contacts (`AEG-043-P`) |
| **Canonical Port** | Server runs on `:5000` (see `ports.manifest.json`) |
| **Contract Source** | Authoritative `shared/contracts/openapi.json`, `akoyaPmsCodec.fp.ts`, `ports.manifest.json` |

---

## Canonical Port Lock

```jsonc
// ports.manifest.json
{
  "server": 5000,     // White-Caves-Server (this repo)
  "frontend": 5173,   // White-Caves-Frontend (Vite CRM)
  "web": 3001,        // White-Caves-Web (Next.js Portal)
  "studio": 5555      // Prisma Studio
}
```

---

## Quick Commands

```bash
npm ci                     # Install dependencies
npm run dev                # Start server on :5000
npm run build              # Production TypeScript build
npm run typecheck          # 0 TS errors gate
npm test                   # Vitest unit + integration suites
npm run check:limits       # 0 files >= 350 lines (AEG-042)
npm run aegis:health       # AEGIS V6.0 governance health check
npm run aegis:compliance   # AEG-001..AEG-046 compliance export
```

---

## Tier 4 Enterprise Modules (Gaps 31–45)

| Module | File | Type |
|--------|------|------|
| DLD PDF Overlay (Form A/B/I/Tenancy) | `server/services/dld/dldPdfOverlay.service.ts` | OOP |
| DLD PDF Coordinate Maps | `server/services/dld/dldCoordinates.data.ts` | Data |
| DNFBP AML/KYC Compliance Logger | `server/services/compliance/amlCompliance.service.ts` | OOP |
| Digital Signature & OTP Audit | `server/services/compliance/signatureAudit.service.ts` | OOP |
| FTA 5% VAT Invoice Calculator | `server/services/compliance/vatInvoice.fp.ts` | FP |
| RERA Decree 43 / 90-Day Renewal | `server/services/compliance/reraRenewalMath.fp.ts` | FP |
| PDC Cheque Lifecycle & Deposit Ledger | `server/services/tenancy/pdcLedger.service.ts` | OOP |
| Portal XML Syndication Feed | `server/services/syndication/portalXmlFeed.fp.ts` | FP |
| AI Commitment Guardrail | `server/services/ai/aiGuardrail.fp.ts` | FP |
| Token & API Cost Circuit Breaker | `server/services/ai/tokenGovernor.service.ts` | OOP |
| Lead Deduplicator + Intent Extractor | `server/services/ai/leadDeduplicator.fp.ts` | FP |
| Morning Briefing Scheduler | `server/services/orchestrator/morningBriefing.scheduler.ts` | OOP |
| IDOR & RBAC Security Tests | `server/__tests__/idor.test.ts` | Test |
| Health-Checked Deploy Rollback Guard | `scripts/deploy-verify.ps1` | Script |

---

## Production Infrastructure

- **Dockerfile**: `Dockerfile.prod` — multi-stage Node 22 Alpine, non-root user, `EXPOSE 5000`
- **Health endpoint**: `GET /api/aegis/health` — reports DB, cloudflared tunnel, watchdog liveness
- **Infra archives**: Inactive k8s / helm / prometheus manifests archived to `docs/archive-infra/`
- **Secret scanning**: `AEG-044` blocks any committed `.env` or MongoDB URI

### Resilient Stack Supervision (`:5000` + Cloudflare Tunnel)

- **PM2 (`scripts/ecosystem.aegis.cjs`)**:
  ```powershell
  pm2 start scripts/ecosystem.aegis.cjs
  pm2 save
  pm2-startup install   # via pm2-windows-startup for boot persistence
  ```
- **PowerShell Watchdog (`scripts/start-aegis-stack.ps1`)**:
  ```powershell
  pwsh -NoProfile -ExecutionPolicy Bypass -File scripts/start-aegis-stack.ps1
  ```
- **Windows Task Scheduler**:
  ```powershell
  schtasks /Create /TN "AEGIS-WhiteCaves-Stack" /TR "pwsh.exe -NoProfile -ExecutionPolicy Bypass -File C:\Users\Dell\Documents\antigravity\White-Caves\White-Caves-Server\scripts\start-aegis-stack.ps1" /SC ONLOGON /RL HIGHEST /F
  ```

<!-- AEGIS:METRICS:START -->
**AEGIS V6.1 Live Telemetry** (generated `2026-12-22T10:29:19.423Z`)
- **Symbols Indexed:** 16645 across 6935 files
- **Architecture:** 805 OOP classes | 1699 FP functions | 2446 React components | 143 Prisma models
- **AI Actors:** 1683 total (12 Directors, 133 Subagents, 1538 Zoe Business Assistants)
- **RUP Triads:** 499 actions | 0 domain objects | 499 linked symbols
<!-- AEGIS:METRICS:END -->
