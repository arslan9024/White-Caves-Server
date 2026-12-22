# White-Caves-Server — AEGIS V6.0 Satellite Pointer

> **Governance Authority**: Canonical sovereign intelligence, statutory rules (`AEG-001`..`AEG-052`), and topological DAG orchestration reside in **`Aegis-Sterling`**.

- **Sovereign Brain**: `Aegis-Sterling`
- **Manifest**: `.agents/manifest.json` (Checksum: `2bb176e03b5498e8`)
- **Shared Contracts**: `shared/contracts/akoyaPmsCodec.fp.ts` & `shared/contracts/openapi.json`
- **Canonical Ports**: `ports.manifest.json`
- **AEG-047 (Atomic Typecheck-First Gate)**: Verify DTOs/contracts before writing; run `npm run typecheck` after every single `.ts`/`.tsx` file change; split `*.types.ts` first on `>= 350`-line files; zero `@ts-ignore`/`@ts-nocheck`/unsafe `any`.
- **AEG-051 (3-Tier Need-to-Know & Fail-Closed Allowlist Law)**: Every API endpoint/SSR loader declares `PUBLIC | INTERNAL | CONFIDENTIAL`, emits `X-Data-Classification`, and projects responses through fail-closed `*.fp.ts` allowlist DTOs. React Contexts (`AEG-003`/`AEG-041`) never gate restricted data.
- **AEG-052 (Entity vs. Collection Cardinality & RUP Action Binding)**: Strictly distinguish single `Entity<T>` (1 DB row / singular naming) from `EntityCollection<T>` (`readonly T[]` / `Map<ID, T>` / plural naming). Unit `RUPAction` operates on 1 actor/object; batch `RUPAction` operates on a collection via pure `*.fp.ts` transforms without N+1 DB calls.

<!-- AEGIS:METRICS:START -->
**AEGIS V6.1 Live Telemetry** (generated `2026-12-22T10:29:19.423Z`)
- **Symbols Indexed:** 16645 across 6935 files
- **Architecture:** 805 OOP classes | 1699 FP functions | 2446 React components | 143 Prisma models
- **AI Actors:** 1683 total (12 Directors, 133 Subagents, 1538 Zoe Business Assistants)
- **RUP Triads:** 499 actions | 0 domain objects | 499 linked symbols
<!-- AEGIS:METRICS:END -->
