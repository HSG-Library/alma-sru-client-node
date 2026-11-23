# alma-sru-client (TypeScript)

TypeScript/Node port of the Java library in `../alma-sru-client`.
**Source of truth: `MIGRATION_PLAN.md`.** Read it before doing anything (current status is at its top). Work phase by phase (§5).

## Working rules

- Work only on the phase(s) you were asked for. Stop at the end and report deviations from the plan.
- When a phase is done: tick its items / Definition-of-Done boxes in `MIGRATION_PLAN.md`, then commit (one commit per phase, Conventional Commits).
- If reality contradicts the plan (e.g. Phase 0 live checks), update the plan in the same commit and say so in the report. Don't silently diverge.
- Decisions in plan §2 (D1–D16, O1–O4) and §10 are settled. Don't re-open them; flag problems instead.

## Hard constraints

- **Node-only library** (Node 26; browser/C2 out of scope). Core dirs `src/index.ts`, `src/query`, `src/marc`, `src/sru`, `src/client`, `src/util`, `src/generated` must not import `node:*` (enforced by Biome `noRestrictedImports`); Node-only code lives in `src/node`, `src/excel`, `src/generator`.
- **Erasable TypeScript only** (`erasableSyntaxOnly`): no `enum`, no `namespace`, no constructor parameter properties. Use `as const` objects + union types.
- Relative imports use the `.ts` extension.
- ESM only.
- **Tests run offline.** Fake `fetch` / local `node:http` server. Live Alma calls only in tests guarded by `ALMA_SRU_LIVE=1`.
- XML parsing goes through one central `fast-xml-parser` config (plan Phase 3): MMS IDs must stay strings, no trimming.
- **npm only.** No new runtime dependency without justification (plan §7).
- Index access is a property: `Idx.title`, not `Idx.title()`.
- `src/generated/idx.ts` is generated (`npm run gen:idx`), never edited by hand, and never generated during build/test.

## Read-only references (never modify)

- `../alma-sru-client`: Java source, tests and fixtures (`src/test/resources`).
- `../sru-scripts`: consumer C1 (real-life script usage).
- `../alma-bib-hierarchy`: consumer C2 (Ex Libris Cloud App, browser): out of scope, at most a fixture source.

## Commands (available after Phase 1)

- `npm run check`: typecheck + lint + tests. Must be green at the end of each phase.
- `npm test`, `npm run build`, `npm run test:consumers`, `npm run gen:idx`.
- `npm run gen:idx` needs network (live HSG explain) and is run by hand, never by build/test. Offline alternative: `node src/generator/cli.ts --from test/fixtures/explain/hsg-explain.xml --out <file>`.
- Live tests (`test/live/`): `ALMA_SRU_LIVE=1 npm test`; skipped otherwise.
- `src/generator/*` is Node-only and not exported from the main entry; tests import it directly.
- Run a TS file directly: `node path/to/file.ts` (Node 26; `engines` ≥ 26).

## SRU endpoints (public, no auth)

- HSG IZ: `https://slsp-hsg.alma.exlibrisgroup.com/view/sru/41SLSP_HSG`
- SLSP NZ: `https://eu03.alma.exlibrisgroup.com/view/sru/41SLSP_NETWORK`
