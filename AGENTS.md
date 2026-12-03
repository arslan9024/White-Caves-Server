# White-Caves-Server — AEGIS V6.0 Satellite Pointer

> **Governance Authority**: Canonical sovereign intelligence, statutory rules (`AEG-001`..`AEG-051`), and topological DAG orchestration reside in **`Aegis-Sterling`**.

- **Sovereign Brain**: `Aegis-Sterling`
- **Manifest**: `.agents/manifest.json` (Checksum: `2bb176e03b5498e8`)
- **Shared Contracts**: `shared/contracts/akoyaPmsCodec.fp.ts` & `shared/contracts/openapi.json`
- **Canonical Ports**: `ports.manifest.json`
- **AEG-047 (Atomic Typecheck-First Gate)**: Verify DTOs/contracts before writing; run `npm run typecheck` after every single `.ts`/`.tsx` file change; split `*.types.ts` first on `>= 350`-line files; zero `@ts-ignore`/`@ts-nocheck`/unsafe `any`.
- **AEG-051 (3-Tier Need-to-Know & Fail-Closed Allowlist Law)**: Every API endpoint/SSR loader declares `PUBLIC | INTERNAL | CONFIDENTIAL`, emits `X-Data-Classification`, and projects responses through fail-closed `*.fp.ts` allowlist DTOs. React Contexts (`AEG-003`/`AEG-041`) never gate restricted data.
