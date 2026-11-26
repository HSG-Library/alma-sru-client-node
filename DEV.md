# Development

## Setup

```sh
node --version   # 26 (see .node-version); engines >= 26, engine-strict is on
npm ci
npm run check    # typecheck + lint + tests, must be green
```

`.npmrc` sets `ignore-scripts=true` (no dependency needs install scripts) and `save-exact=true`. Explicit `npm run …` still works.

## Commands

| Command | What it does |
|---|---|
| `npm run check` | typecheck + Biome lint + all tests (offline) |
| `npm test` | tests only (`node --test`, `node:test` + `node:assert`) |
| `npm run test:coverage` | tests with line coverage (target ≥ 90 % on `src/`) |
| `npm run build` | emits `dist/` (`tsconfig.build.json`) |
| `npm run test:consumers` | builds, packs, installs the tarball into a temp project, type-checks it under `nodenext` and runs a smoke file. **Needs network** (npm install) |
| `npm run format` | Biome formatter |
| `npm run gen:idx` | regenerates `src/generated/idx.ts` from the live HSG explain. **Needs network**, run by hand |
| `ALMA_SRU_LIVE=1 npm test` | also runs `test/live/*` against real Alma; skipped otherwise |
| `node path/to/file.ts` | run a TypeScript file directly (Node strips the types) |

Regular tests never touch the network: they use a fake `fetch`, a local `node:http` server and fixtures in `test/fixtures` (see `test/fixtures/README.md`).

## Rules

- **Erasable TypeScript only** (`erasableSyntaxOnly`): no `enum`, no `namespace`, no constructor parameter properties. Use `as const` objects and union types.
- Relative imports use the `.ts` extension. ESM only.
- **Layering:** `src/index.ts`, `src/query`, `src/marc`, `src/sru`, `src/client`, `src/util` and `src/generated` must not import `node:*` or use `process` / `Buffer` (Biome `noRestrictedImports` / `noRestrictedGlobals`). Node-only code lives in `src/node`, `src/excel`, `src/generator`.
- XML parsing goes through the one parser config in `src/util/xml.ts` (MMS IDs stay strings, no trimming).
- No new runtime dependency without a reason (`fast-xml-parser`, `exceljs` only).
- `src/generated/idx.ts` is generated and never edited by hand.

## Regenerate the index list

The list is **never** generated during build, install or test.

```sh
npm run gen:idx          # needs network
git diff src/generated/idx.ts
npm run check
```

Review the diff and commit it. Offline alternative from a saved explain response:

```sh
node src/generator/cli.ts --from test/fixtures/explain/hsg-explain.xml --out /tmp/idx.ts --import-from ../query/sru-index.ts
```

Versioning of index changes: an index added is a minor release; an index removed or renamed by Alma is a minor release with an explicit CHANGELOG note (consumer code using it stops compiling; the change comes from Alma).

## Local co-development with a consumer (`npm link`)

```sh
# in the consumer project (e.g. sru-scripts)
npm link ../alma-sru-client-node                 # lives only in node_modules
node --conditions=source scripts/foo.ts        # runs the library's src/*.ts directly, no build

# without --conditions=source, and for the alma-sru-generate command, build the library first
(cd ../alma-sru-client-node && npm run build)    # dist/ is not committed, and there is no prepare script

npm ci                                         # back to the committed release
```

Never commit a `file:` dependency or the link in a consumer; check `git diff package.json package-lock.json` after linking. Suggested consumer scripts: `"lib:link": "npm link ../alma-sru-client-node"`, `"lib:unlink": "npm ci"`.

## Release

Consumers install a GitHub release tarball (no npm registry).

1. `npm run check` and `npm run test:consumers` are green; `CHANGELOG.md` is up to date.
2. Tag: `git tag v1.2.3 && git push origin v1.2.3`.
3. The release workflow (`.github/workflows/release.yml`) checks, builds, sets the version from the tag, runs `npm pack`, attests the tarball (build provenance) and creates the GitHub release with `alma-sru-client-1.2.3.tgz`.
4. Consumers change the version in the URL of their dependency, run `npm i` and commit `package.json` and the lockfile.

Verify a download: `gh attestation verify alma-sru-client-1.2.3.tgz --repo HSG-Library/alma-sru-client-node`.

Every manual pack is preceded by `npm run build`: `npm pack` must never produce a tarball without `dist/` (there is no `prepare` script because `ignore-scripts=true`).

## Dependency updates

Dependabot (npm and GitHub Actions, weekly, 7-day cooldown) opens the PRs. Check `npm run check` and `npm run test:consumers` before merging; read the changelog of `fast-xml-parser` and `exceljs` updates (parsing options and cell handling are covered by tests, but not every change).
