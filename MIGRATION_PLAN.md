# Migration Plan: alma-sru-client (Java) → TypeScript

**Status (2026-12-17): Phases 0–10 done; `v1.0.0` released (immutable, attested) from `HSG-Library/alma-sru-client-node`; Java repo archived. `npm run check` green: 234 tests passed (1 live test skipped), `test:consumers` green, line coverage 98.6 % (as of 2026-11-24).** *Update this line in every phase commit.* Each finished phase heading carries a results / deviations note; read those before starting the next phase.

Source: `../alma-sru-client` (Java 17, Maven, latest tag `0.3.0`, last commit 2024-06-25)
Target: this directory (`alma-sru-client-node`)
Status of source: **build currently broken**. The index generator fails on Alma index `interface` (Java keyword):
`exec-maven-plugin:3.3.0:java (generate) ... not a valid name: interface`

Scope: this plan covers the migration of **the library only**. Migrating its consumers is out of scope, but the library must be able to serve every one of their use cases (§1) without workarounds.

---

## 0. Goals and non-goals

### Goals
- Feature parity with the Java library: query builder, SRU client (single / page / all records, explain), MARC record model incl. editing, index code generator, Excel in/out, XML out.
- Serve the known consumer (C1, Node scripts) fully (§1).
- Builds and tests run **offline**. No live Alma call at build time.
- Minimal maintenance: few dependencies, no npm registry publishing (but kept npm-ready).
- Fix known bugs of the Java version along the way (§12).

### Non-goals
- New convenience features beyond parity (e.g. batch ID lookup, Excel "enrich" helpers, `record.mmsId` shortcuts). Candidates are collected separately, not here.
- Fixing or porting the consumer projects themselves.
- 1:1 port of Java idioms (Creator/Factory inner classes, `equals`/`hashCode`, getters, `Optional`).
- Browser / Ex Libris Cloud App support (C2). Node-only library; the layering (D16, Biome-enforced no `node:*` in core) keeps a later browser port possible, but nothing tests it in a browser.
- rxjs or any framework coupling (see D15).
- Typed models for record schemas other than MARCXML (raw XML stays available, as today).

---

## 1. Consumers and use cases (requirements)

Known consumers (C2 is out of scope, see below):
- **C1 `sru-scripts`** (`../sru-scripts`): Java scripts using `alma-sru-client 0.3.0` via JitPack; also runs the index generator in its own build. Real-life usage: Excel in → SRU → Excel/XML out, often chained (output of one script is input of the next).
- **C2 `alma-bib-hierarchy`** (`../alma-bib-hierarchy`): Ex Libris Cloud App (Angular 18, browser). **Out of scope**: the library is Node-only. C2 keeps its own SRU code. Its use cases (count-only query, own HTTP stack, browser bundling, partial index bundling, progress) were dropped; IDs U21–U24 and U26 are intentionally unused and not renumbered.
- **C3 the library's own `scripts` package** (`FindRootRecords`, `FindRelatedRecords`, `FindSomething`): older copies of C1 scripts. Not ported (see D14), but its use cases are covered by C1.

Use case matrix. Every row must be covered by the library API **and** by at least one test (Phase 7).

| ID | Use case | Consumer (example) | Library capability required |
|---|---|---|---|
| U1 | Fetch one record by MMS ID | C1 all Excel scripts (`getRecord`), `HasHoldings` | `getSingleRecord()`; `getAllRecords()` + take first |
| U2 | Build OR query in a loop from a list, starting from an empty builder | C1 `FindRelatedRecords` (`other_system_number`) | `SruQueryBuilder.create()` without clause; first clause's bool op dropped |
| U3 | Add clauses conditionally after `create(clause)` | C1 `FindRootRecords` (OR `mms_id` only if numeric) | mutable builder (`or`, `and`, `add`) |
| U4 | Retrieve complete large result sets | C1 `GetAllTitlesFromHSGProfs*` (creator / subjects), `HSGDissImport` | lazy paging `getAllRecords()`; failure must not truncate silently |
| U5 | Follow linking fields: 773/776/800/810/811/830 `$w`, 035 `$a` | C1 `FindRootRecords`, `FindRelatedRecords`, `GetNzMmsId` | `findSubFields(tag, code)` |
| U6 | Read whole data fields and join all subfields | C1 `GetAllTitles*` (245, 1xx, 7xx), examples | `findDataFields(tag)` → `subFields[].text` |
| U7 | Read leader positions (bibliographic level) | C1 `GetType`, `GetAllTitles*` | `getLeader()?.bibliographicLevel` |
| U8 | Query **non-numeric local tags** (`AVE`, `AVA`) and 852 holdings | C1 `GetType`, `HasHoldings`, `HSGDissImport` | `findDataFields('AVE')` etc. work for any tag string |
| U9 | Edit records: remove data/control fields, remove parent data field of a subfield, add data field + subfield, change subfield text | C1 `HSGDissImport` | mutable model, `remove()`, `parent`, `addDataField`, `addSubField`, `text` setter |
| U10 | Write edited records grouped into several XML files; `&` etc. escaped exactly once | C1 `HSGDissImport` (`saveSingleFile` per group, comment: escaping "happens on save") | `saveSingleFile(iterable, path)` callable repeatedly; correct XML escaping |
| U11 | Write records to one file / one file per record | C1 example `BasicQueryWithXMLResult`, C3 `FindSomething` | `saveSingleFile`, `saveEachRecord` |
| U12 | Read one Excel column (all values / numbers only / custom filter); first sheet | C1 all Excel scripts | `loadColumn`, `loadNumbersColumn`, `loadColumnWithFilter` |
| U13 | Read **two columns and pair them by row index**; rows with missing cells must not crash and must not shift alignment | C1 `HSGDissImport` (columns A + D), `GetNzMmsId` (comment: helper crashes on missing cell) | `loadColumn` returns one entry per row, `''` for missing cells |
| U14 | Write Excel rows, and rows with bold lead column from a map; output is input for the next script | C1 `GetNzMmsId` → `FindRootRecords` (column B) | `writeRows`, `writeRowsWithLead`, insertion order kept |
| U15 | Process many IDs concurrently | C1 3 scripts (`.parallel()`) | exported `mapConcurrent(items, limit, fn)` |
| U16 | Script skeleton: base URL, input/output file, `getRecord`, read IDs from Excel, write results | C1 implements `SruExcelInputOutputScript` from the library | equivalent helper functions (§3, `alma-sru-client/excel`) |
| U17 | Different base URLs / hosts for IZ and NZ (`slsp-hsg.alma…/41SLSP_HSG`, `eu03.alma…/41SLSP_NETWORK`) with an index list generated from HSG | C1 | any base URL per client; generated index not bound to a base URL |
| U18 | Log/inspect the built query | C1 example (`sruQuery.string()`) | `query.cql`, `toString()` |
| U19 | Fetch one page with custom size | C1 example (`maximumRecords(45).getRecords()`) | `maximumRecords`, `getRecords()` |
| U20 | Generate the index list for an institution in a consumer project | C1 (`RunGenerator`, Maven exec in build) | generator CLI with output path + import specifier |
| U25 | Cancel in-flight requests (script shutdown, timeouts) | C1 (generic) | `AbortSignal` on all client calls |
| U27 | Install in another project without npm registry | C1 | release tarball URL (committed), `npm link` for local dev (§10) |

---

## 2. Key decisions

| # | Decision | Choice | Rationale |
|---|---|---|---|
| D1 | Runtime | **Node only, Node 26 (LTS) everywhere: `engines` ≥ 26, `.node-version`, CI, `@types/node`** | Native type stripping, `fetch`, `AbortSignal.any`, `node:test`. Consumers are own Node scripts on machines we control, so one Node version and no CI matrix (C2 / browser dropped, §0). |
| D2 | Module system | ESM only, `"type": "module"` | Node standard. |
| D3 | TS syntax | Erasable syntax only (`erasableSyntaxOnly: true`) | Run `.ts` directly with Node. No `enum`, `namespace`, parameter properties. Java enums → `as const` objects + union types. |
| D4 | Imports | Relative imports with `.ts` extension; `rewriteRelativeImportExtensions: true` for build | Same source runs with `node` and compiles to `dist/`. |
| D5 | XML handling | `fast-xml-parser` → typed plain object model, own small serializer | No DOM / XPath needed; MARCXML has a fixed shape. |
| D6 | Excel | `exceljs`, regular dependency, used only by the `./excel` subpath | U12–U14, U16. |
| D7 | Tests | `node:test` + `node:assert` | Zero deps. |
| D8 | HTTP mocking | Injectable `fetch` + one integration test on local `node:http` server | Replaces mockserver. |
| D9 | Lint/format | Biome | One dev dep. |
| D10 | Logging | Tiny `Logger` interface, default `console`, injectable, `silent` option | No dependency. |
| D11 | Generated index | Generator writes one `idx.ts`, per-index named exports + `Idx` object; HSG default committed | Offline builds (U17, U20). |
| D12 | Error handling | Throw `SruHttpError` / `SruDiagnosticError` instead of returning empty | U4: Java silently truncated results. |
| D13 | Distribution | GitHub release tarball (decided), `npm link` for local dev, npm as package manager; workflow npm-ready (§10) | U27; no registry maintenance. |
| D14 | Scripts | **No scripts in the library repo.** Java `scripts` package is not ported; `SruExcelInputOutputScript` becomes helper functions | Real scripts live in `sru-scripts` (C1); the library only provides what they need (U16). |
| D15 | rxjs | **Not used.** Promises, `AsyncGenerator`, `AbortSignal` | Natural fit for `fetch` and lazy paging; no framework coupling. |
| D16 | Layering | 3 layers: (1) pure functions (query, URL building, response parsing, MARC model) · (2) optional `fetch` client · (3) Node-only helpers (Excel, files, generator CLI) | Testability (pure parts need no HTTP); keeps a later browser port possible. Core dirs (`src/index.ts`, `query`, `marc`, `sru`, `client`, `util`, `generated`) must not import `node:*`; enforced by a Biome `noRestrictedImports` override (no extra tsconfig or test). |

Decided:
- O1: Keep Java-style names (`SruQueryBuilder.create`, `getRecords`, `loadColumn`, …). **Yes** (eases porting C1).
- O2: Built-in retry/backoff for 429/5xx. **Yes, 3 tries, exponential, switchable off.**
- O3: `findSubFields` with indicators uses `(tag, code, { ind1, ind2 })` instead of Java `(tag, ind1, ind2, code)`. **Yes** (string overloads are ambiguous in TS; no known consumer uses the indicator variant).
- O4: Index access as **property** `Idx.title` instead of Java's factory call `Idx.title()`. In TS an index is a stateless constant object; the call would be pure ceremony. Porting consumer code is mechanical: regex `Idx\.(\w+)\(\)` → `Idx.$1`.

---

## 3. Package structure and entry points

```
alma-sru-client-node/
├─ package.json
├─ tsconfig.json              # typecheck all (noEmit)
├─ tsconfig.build.json        # emit dist/ (src only)
├─ biome.json
├─ README.md  DEV.md  CHANGELOG.md  MIGRATION_PLAN.md
├─ src/
│  ├─ index.ts                # entry "."         core (layers 1 + 2)
│  ├─ query/                  # relation, sort, bool-op, sru-index, clause, cql, sru-query-builder
│  ├─ marc/                   # marc-record, data-field, sub-field, control-field, leader, parse, serialize
│  ├─ sru/                    # params, url (buildSearchUrl, buildExplainUrl), response (parseSearchResponse), errors
│  ├─ client/                 # http (fetch, timeout, retry, signal), sru-client (SruClientBuilder, SruQueryClient)
│  ├─ util/                   # logger, xml (central parser config), concurrency (mapConcurrent, Phase 4)
│  ├─ generated/idx.ts        # entry "./idx"     HSG default index list (committed)
│  ├─ node/                   # entry "./node"    Node-only: xml-output (fs)
│  ├─ excel/                  # entry "./excel"   Node-only: excel helpers + script helpers (U16)
│  └─ generator/              # bin               Node-only: explain (parse), codegen (generateIdxSource), run (main), cli (shell); not exported from "."
├─ test/
│  ├─ fixtures/ (sru-responses, xlsx, explain, use-cases)
│  ├─ helpers/                # fixtures, fake-fetch (fake server incl. 10000 cap), logger capture, test indexes
│  ├─ live/                   # tests against real Alma, only with ALMA_SRU_LIVE=1
│  ├─ consumer/               # tarball install check (nodenext)
│  └─ **/*.test.ts
└─ .github/workflows/ ci.yml  release.yml  (optional) regenerate-idx.yml
```

Entry points:

| Import | Contents |
|---|---|
| `alma-sru-client` | query builder, indexes API (`defineIndex`, `customIndex`), MARC model, `buildSearchUrl`, `buildExplainUrl`, `parseSearchResponse`, `parseMarcRecord(s)`, `serializeRecord`, `SruClientBuilder` (fetch), errors, `mapConcurrent`, logger |
| `alma-sru-client/idx` | generated HSG index list (`Idx` + named exports) |
| `alma-sru-client/node` | `saveSingleFile`, `saveEachRecord` |
| `alma-sru-client/excel` | `ExcelInputHelper`, `ExcelOutputHelper`, script helpers (`getRecordByMmsId`, `readMmsIdsFromExcel`, `writeResultsToExcel`) |
| `alma-sru-generate` (bin) | generator CLI |

---

## 4. Target API

### Scripts (C1 style)
```ts
import { SruClientBuilder, SruQueryBuilder, Sort, mapConcurrent } from 'alma-sru-client';
import { Idx } from 'alma-sru-client/idx';
import { ExcelInputHelper, ExcelOutputHelper } from 'alma-sru-client/excel';
import { saveSingleFile } from 'alma-sru-client/node';

const client = SruClientBuilder.create('https://eu03.alma.exlibrisgroup.com/view/sru/41SLSP_NETWORK');

const builder = SruQueryBuilder.create(Idx.otherSystemNumberActive_035.equalTo(id));
if (/^[0-9]+$/.test(id)) builder.or(Idx.mmsId.equalTo(id));                  // U3
// sorting: .sort(Idx.title, Sort.ASCENDING)
const query = builder.build();
console.log(query.cql);                                                       // U18

for await (const rec of client.query(query).getAllRecords()) {               // U4
  rec.getControlField('001')?.text;
  rec.findSubFields('773', 'w').map(s => s.text);                            // U5
  rec.getLeader()?.bibliographicLevel;                                        // U7
  rec.findDataFields('AVE').length > 0;                                       // U8
}

const ids = await new ExcelInputHelper('in.xlsx').loadNumbersColumn('B');    // U12
const results = new Map<string, string[]>();
await mapConcurrent(ids, 4, async id => { results.set(id, await lookup(id)); });  // U15
await new ExcelOutputHelper('out.xlsx').writeRowsWithLead(results);          // U14
```

### Built-in client (cancel, progress)
```ts
const ac = new AbortController();
for await (const page of client.query(q).getAllPages({ signal: ac.signal })) {  // U25
  progress(page.startRecord + page.records.length - 1, page.numberOfRecords);
}
```

### Java → TS mapping

| Java | TypeScript |
|---|---|
| `Optional<T>` | `T \| undefined` |
| `Stream<MarcRecord> getAllRecords()` | `AsyncGenerator<MarcRecord>` (+ `getAllPages()`) |
| `Stream<MarcRecord> getRecords()` | `Promise<MarcRecord[]>` |
| `Optional<MarcRecord> getSingleRecord()` | `Promise<MarcRecord \| undefined>` |
| `Optional<Document> getXmlResponse()` | `Promise<string>` |
| `URI getSruUri()` | `getSruUrl(): URL`; pure `buildSearchUrl(base, query, opts): string` |
| enums `Relation`, `Sort`, `BoolOp`, `RecordSchema`, `Version`, `Operation` | `as const` objects + union types |
| `SruIndex` interface + generated class per index | `SruIndex` interface + `defineIndex(meta)`; `customIndex(set, name)` |
| `Idx.title()` (static factory, new instance per call) | `Idx.title` (constant object); or named import `import { title } from 'alma-sru-client/idx'` |
| `Clause`, `BoolOpWrapper` | `Clause` (immutable); wrapper dropped |
| `SruQuery.string()` (URL-encoded) | `SruQuery.cql` (raw) + `toString()` |
| `getControlField(tag)` | `getControlField(tag): ControlField \| undefined` |
| `findDataFields(tag[, ind1, ind2])` | `findDataFields(tag, { ind1?, ind2? }?)` |
| `findSubFields(tag, code)` / `(tag, ind1, ind2, code)` | `findSubFields(tag, code, { ind1?, ind2? }?)` |
| `getAllDataFields()`, `addDataField(tag[, ind1, ind2])` | same |
| `DataField.getSubfields() / findSubfield(code) / addSubField / remove` | `subFields`, `findSubField(code)`, `addSubField`, `remove()` |
| `SubField.getText()/setText()/remove()/getParentDataField()` | `text` (get/set), `remove()`, `parent` |
| `ControlField.getText()/setText()/remove()` | `text` (get/set), `remove()` |
| `Leader` getters | readonly getters + `raw` |
| `MarcRecord.getRecordNode()` / `toString()` | `toXml()` / `toString()` |
| `XmlOutputHelper.saveSingleFile / saveEachRecord` | `alma-sru-client/node`: same names, accept `Iterable \| AsyncIterable` |
| `ExcelInputHelper.loadColumn / loadNumbersColumn / loadColumnWithFilter` | `alma-sru-client/excel`: same names, `async` |
| `ExcelOutputHelper.writeToExcel(List<List<String>>)` / `(Map<…>)` | `writeRows(string[][])` / `writeRowsWithLead(Map<string, string[]>)` |
| `scripts.SruExcelInputOutputScript` (default methods) | `alma-sru-client/excel`: `getRecordByMmsId(client, id)`, `readMmsIdsFromExcel(path, column)`, `writeResultsToExcel(path, rowsOrMap)` |
| `SruIndexGenerator.generate(url, Path)` | `alma-sru-generate --url … --out … [--import-from …]` |
| `XPathHelper`, `XmlHelper` | dropped (internal parse/serialize) |
| `.parallel()` | `mapConcurrent(items, limit, fn)` |

---

## 5. Phases

Each phase ends green: `npm run check` (typecheck + lint + tests).

### Phase 0: Baseline capture (~0.5 day) — **done 2026-11-23**

Results and live-check evidence: `test/fixtures/README.md`. **Findings that changed the plan** (already applied below): Alma decodes the query twice (B2 reversed, double encoding is right; proven for `%`, assumed for `+`); hard paging cap of 10000 by absolute offset (cap is certain, `SruPagingLimitError` is unconditional); `maximumRecords=0` still returns `nextRecordPosition=1`; unbalanced quotes give 0 hits without a diagnostic. Step 6 (tag Java repo `java-final`) is **not done** and dropped (see Phase 10: the Java repo is archived, not replaced).

1. Capture explain response: `curl '<HSG base>?operation=explain&version=1.2' > test/fixtures/explain/hsg-explain.xml`.
2. Copy Java fixtures (`sru-responses/*`, `xlsx/*`) to `test/fixtures/`.
3. Derive expected index names (Java naming rules applied to the explain fixture) → `test/fixtures/explain/expected-index-names.txt`. Must contain every index used by consumers: `mmsId`, `otherSystemNumber`, `otherSystemNumberActive_035`, `creator`, `subjects`, `title`, `localField_990`, `mainPubDate`, `mmsMaterialType`, `inventoryNumber`, `inventoryDate`.
4. Create use-case fixtures (`test/fixtures/use-cases/`):
   - record with linking fields 773/776/800/810/811/830 `$w` and several 035 `$a` incl. `(EXLNZ-41SLSP_NETWORK)…`
   - record with local tags `AVE`, `AVA`, 852, 990, 502 `$o`, and `&` / `<` in subfield text
   - analytical record (leader pos. 7 = `a`)
   - count-only response (`maximumRecords=0`: `numberOfRecords` but no records)
   - diagnostics response (invalid query)
   - xlsx with header row, empty cells in the middle, missing trailing cells, numeric and text cells, 18-digit IDs as text
   - take over `alma-bib-hierarchy/example-data.xml` if suitable
5. Live checks against Alma (record results in `test/fixtures/README.md`):
   - single- vs double-encoded query (§12 B2) with `"`, `/`, `&`, umlauts, `%`, `+`, spaces as `+` vs `%20` → **double encoding is required**
   - `maximumRecords=0` response shape
   - deep paging: does Alma cap `startRecord` / total retrievable records for large sets (U4)? → **cap found: `startRecord + maximumRecords - 1 <= 10000`** (absolute offset; diagnostic `200835` "The results are limited to the first 10000 records", HTTP 200). Phase 4 enforces it (throw, see below) and the README documents a query-splitting recipe (e.g. by `mainPubDate` ranges).
6. Optional: tag Java repo `java-final` after fixing the generator so the last Java state is buildable. **Dropped**: the Java repo is archived as is, see Phase 10.

### Phase 1: Scaffold (~0.5 day) — **done 2026-11-23**

Results: `npm run check` and `npm run build` green. Verified: the Biome rules `style/noRestrictedImports` (pattern `node:*`) and `style/noRestrictedGlobals` (`process`, `Buffer`) flag violations in the core dirs (probe file, removed); the `source` export condition works through an `npm install <path>` symlink (`node --conditions=source t.ts` runs `src/*.ts` with type stripping, no build; without the condition it needs `dist/`). Choices not in the plan: TypeScript **7** (native compiler, `latest` on npm; the plan said `^5.9`; TS has no LTS branches; tried with this config: typecheck, build, `erasableSyntaxOnly` and `.ts` → `.js` import rewriting all work); Biome formats with 2 spaces, single quotes, line width 120; markdown, `.claude`, `test/fixtures` and `src/generated/idx.ts` are excluded from Biome; `src/index.ts` and `src/generator/cli.ts` are placeholders. `npm audit`: 2 moderate (transitive `uuid` via `exceljs` 4.4.0, buffer-bounds issue in v3/v5/v6 with a caller-provided buffer; exceljs uses v4/v8 without it; accepted, see risk table).

- `package.json`:
  ```json
  {
    "name": "alma-sru-client",
    "version": "0.0.0",
    "type": "module",
    "engines": { "node": ">=26" },
    "exports": {
      ".":       { "types": "./dist/index.d.ts",         "source": "./src/index.ts",         "default": "./dist/index.js" },
      "./idx":   { "types": "./dist/generated/idx.d.ts", "source": "./src/generated/idx.ts", "default": "./dist/generated/idx.js" },
      "./node":  { "types": "./dist/node/index.d.ts",    "source": "./src/node/index.ts",    "default": "./dist/node/index.js" },
      "./excel": { "types": "./dist/excel/index.d.ts",   "source": "./src/excel/index.ts",   "default": "./dist/excel/index.js" }
    },
    "bin": { "alma-sru-generate": "./dist/generator/cli.js" },
    "files": ["dist", "src", "LICENSE", "README.md"],
    "scripts": {
      "typecheck": "tsc -p tsconfig.json",
      "lint": "biome check .",
      "format": "biome format --write .",
      "test": "node --test 'test/**/*.test.ts'",
      "test:coverage": "node --test --experimental-test-coverage 'test/**/*.test.ts'",
      "test:consumers": "npm run build && node test/consumer/run.ts",
      "check": "npm run typecheck && npm run lint && npm test",
      "build": "tsc -p tsconfig.build.json",
      "gen:idx": "node src/generator/cli.ts --url https://slsp-hsg.alma.exlibrisgroup.com/view/sru/41SLSP_HSG --out src/generated/idx.ts --import-from ../query/sru-index.ts"
    },
    "dependencies": { "fast-xml-parser": "^5", "exceljs": "^4" },
    "devDependencies": { "typescript": "^7", "@types/node": "^26", "@biomejs/biome": "^2" }
  }
  ```
  - `source` condition: lets locally linked consumers (`npm link`) run against `src/*.ts` with `node --conditions=source` without building (verified in Phase 1: Node strips types for the symlink's real path outside `node_modules`).
  - Pin exact versions at install; commit lockfile.
- `tsconfig.json`: `target es2022`, `module`/`moduleResolution: nodenext`, `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `erasableSyntaxOnly`, `verbatimModuleSyntax`, `allowImportingTsExtensions`, `rewriteRelativeImportExtensions`, `noEmit`, `skipLibCheck`.
- `tsconfig.build.json`: emit `dist/`, `declaration`, `declarationMap`, `rootDir: src`.
- `biome.json` (incl. `noUndeclaredDependencies` and `noRestrictedImports` banning `node:*` imports and `process`/`Buffer` globals in the core dirs via a Biome override, D16), `.npmrc` (`ignore-scripts=true`, `engine-strict=true`; hence **no `prepare` script**: it would be skipped, and `npm pack` must never silently produce a tarball without `dist/`; every pack is preceded by an explicit `npm run build`), `.gitignore`, `.node-version` = `26`, same as `engines` (D1). Package manager: npm (§10.4).
- `LICENSE` file (same as Java repo) and `#!/usr/bin/env node` shebang in `src/generator/cli.ts` (bin target; `chmod +x` not needed via npm).
- **Done when:** `npm run check` green with one dummy test.

### Phase 2: Query module (~0.5 day) — **done 2026-11-23**

Results: 28 tests green (`npm run check`, `npm run build`). Deviations / decisions: (1) `src/util/logger.ts` (`Logger`, `consoleLogger`, `silentLogger`, `getDefaultLogger`/`setDefaultLogger`) was created here, not in Phase 4, because index methods and the builder need to warn; the Phase 4 client takes an explicit `logger` option on top. (2) `quoteTerm`: a value that starts **and** ends with `"` (length ≥ 2) is passed through unchanged (Java parity); everything else is wrapped and escaped (B8). A half-quoted value such as `"foo` is now escaped instead of silently producing broken CQL. (3) `defineIndex` uses a `const` generic so `relations: ['all', '=']` in the generated file gives the exact method set; indexes and clauses are frozen. (4) `customIndex` defaults: `sortable: false`, `emptyTerm: true`. (5) Test indexes in `test/helpers/indexes.ts` are copied from the explain fixture until Phase 5 generates `Idx`. (6) Escaped `\"` in a phrase could not be verified live (Alma's phrase tokenizer ignores quotes, so escaped and unescaped give the same hit count); escaping follows the CQL spec.

- `Relation` (`CONTAINS_WORDS: 'all'`, `CONTAINS_PHRASE: '='`, `LESS_THAN: '<'`, `GREATER_THAN: '>'`, `LESS_THAN_OR_EQUAL: '<='`, `GREATER_THAN_OR_EQUAL: '>='`, `EQUAL_TO: '=='`, `NOT_EQUAL_TO: '<>'`), `relationFromOperator(op)`.
- `Sort` (`ASCENDING: 'sort.ascending'`, `DESCENDING: 'sort.descending'`), `BoolOp` (`AND`, `OR`, `NONE`).
- `SruIndex` + `defineIndex(meta)`: returned object has methods only for supported relations (mapped type). Method names as Java generator: `containsWords`, `containsPhrase`, `lessThan`, `greaterThan`, `lessThanOrEqual`, `greaterThanOrEqual`, `equalTo`, `notEqualTo`. Warn on blank value if `!emptyTerm` (parity).
- `customIndex(set, name, opts?)`: all relations, `sortable` configurable (U17: other institutions / NZ).
- `cql.ts`: wrap term in `"` if missing (parity) and escape inner `\` and `"` (§12 B8).
- `Clause` immutable; `toCql()`.
- `SruQueryBuilder`: `create()` / `create(clause)`, `add`, `and`, `or`, `sort` (warn + ignore if not sortable), `build()` pure (§12 B10), returns `SruQuery { cql }` raw (§12 B2).
- Tests: port `SruQueryBuilderTest` (2 cases, expected strings decoded; plus assert `encodeURIComponent(cql)` equals the old Java builder string; the client's second encoding is tested in Phase 4), U2 (empty builder + loop), U3 (conditional add), escaping, sort ignore, `customIndex`.

### Phase 3: MARC model, parser, serializer (~1 day) — **done 2026-11-23**

Results: 92 tests green in total, line coverage 98% (`npm run test:coverage`). Deviations / findings: (1) **B15 (new, see §12): the Java `Leader` reads every position from 08 on one character too early**; the TS `Leader` follows the MARC 21 standard and adds `typeOfControl` (pos. 08); `LeaderTest` was ported with the corrected expectations plus a real-leader test. (2) **fast-xml-parser does not decode numeric character references** (`&#233;`, `&#xE9;`) with default options, and `htmlEntities: true` would also decode non-XML HTML entities (`&nbsp;`); the central parser therefore passes its own single-pass `entityDecoder` (five predefined entities + numeric references; unknown entities stay). (3) The central parser lives in `src/util/xml.ts` (not `marc/parse.ts`) because Phase 4 (`response.ts`) and Phase 5 (`explain.ts`) reuse it; its `isArray` list is extended there when needed. (4) `parseMarcRecord` throws if the document has no MARC record; the SRU wrapper `record` is told apart from a MARC `record` by its children (`leader` / `controlfield` / `datafield`), so a completely empty `<record/>` is ignored. (5) Blank or missing indicator attributes are normalized to `' '` when parsing. (6) Serialization writes attributes as `tag ind1 ind2` and also escapes `\r` (as `&#13;`, otherwise parsers normalize it away). (7) `MarcRecord.addControlField` was added (the parser needs it; symmetric to `addDataField`). (8) Child objects detach themselves via a callback; `parent` is `undefined` after `remove()`. (9) The 10-record fixture `example-data-10-records.xml` was renamed (it was misnamed `-20-`; `numberOfRecords` is 20, the page has 10 records). (10) The control-fields-first assumption (risk table) holds for all 147 fixture records; the test asserts it, so `preserveOrder` is not needed.

- No `node:*` imports (enforced by Biome, see D16).
- `parse.ts` (`fast-xml-parser`), mandatory options:
  - `ignoreAttributes: false`, `removeNSPrefix: true`
  - `parseTagValue: false`, `parseAttributeValue: false`: MMS IDs must stay strings (> 2^53)
  - `trimValues: false`: leader is exactly 24 chars; subfield text round-trips
  - `isArray` for `record`, `controlfield`, `datafield`, `subfield`
  - entities decoded once
- Exports: `parseMarcRecords(xml)` (any document containing MARC `record` elements, incl. a saved `<records>` file), `parseMarcRecord(xml)`.
- Model (mutable, U9): `MarcRecord { leader?, controlFields, dataFields }`, `ControlField`, `DataField`, `SubField` with `parent`, `remove()` via owner reference, `text` setter, `addDataField(tag, ind1 = ' ', ind2 = ' ')`, `addSubField(code, text)`.
  - Tags are arbitrary strings: `AVE`, `AVA` work like numeric tags (U8).
  - Indicator semantics as Java: omitted → any; blank/undefined in options → `' '`.
  - `getLeader()` → `undefined` if length ≠ 24; `new Leader(s)` throws `RangeError`.
- Field order preserved within control fields and within data fields (MARCXML: control fields first). Test it.
- `serialize.ts`: escape `& < > "` exactly once (U10); `xmlns="http://www.loc.gov/MARC21/slim"` on `record`; `pretty` option.
- Tests: port `MarcRecordTest` (3), `LeaderTest` (18); new: round trip deep-equal, editing pipeline of U9 (remove 035/001/005/AVA, remove parent of `990 $b iCapture`, add `857 $u`, regex-replace `990 $a`) then serialize and re-parse, `&` round trip (`&amp;` in source → `&` in model → `&amp;` once in output), 18-digit ID stays string, U5–U8 on use-case fixtures.

### Phase 4: SRU layer and client (~1 day) — **done 2026-11-23**

Results: 159 tests green + 1 live smoke test (skipped without `ALMA_SRU_LIVE=1`, run once against HSG: green); `npm run check` and `npm run build` green. Deviations / decisions: (1) `retries` = retries **after** the first attempt (default 3, so up to 4 requests); O2's "3 tries" was read that way; `retries: 0` switches retrying off. Extra option `retryDelayMs` (default 500, doubled per retry, `Retry-After` wins, capped at 60 s) so tests need no fake timers. (2) A timeout on every attempt surfaces as the platform `TimeoutError`, an abort as `signal.reason`; neither is wrapped. (3) `SruQueryClient` configuration uses chainable methods `startRecord(n)`, `maximumRecords(n)`, `recordSchema(s)` (Java style, O1), not properties. (4) `SruPagingLimitError extends SruDiagnosticError` (so `catch (SruDiagnosticError)` still sees it) and carries optional `numberOfRecords`; `url`/`diagnostics` are filled when it comes from a diagnostic. (5) `getAllPages` clamps the page size to the cap on **every** page (`min(50, 10000 - start + 1)`), not only on the opt-in path: with `startRecord=5` the plain pages 5, 55, … would otherwise make the last request cross position 10000 even for a result set of exactly 10000. `startRecord > 10000` without `allowPartial` is sent as is and ends in `SruPagingLimitError` via Alma's 200835. (6) `getAllPages` takes the next start from `nextRecordPosition` and stops if it is missing, `<= start` (loop guard) or `> numberOfRecords`. (7) `getXmlResponse` returns the raw text and does not check diagnostics. (8) The explain URL/`explain()` return raw XML only; parsing is Phase 5. (9) `parseSearchResponse` parses the XML twice (header, then `parseMarcRecords`); fine at 50 records per page. (10) `mapConcurrent` follows the spec above, incl. the U15 test in `test/use-cases/`. Not done: README recipe for query splitting (Phase 9, README).

Layer 1 (pure):
- `params.ts`: `Operation`, `Version` (`V1_2: '1.2'`), `RecordSchema` (`marcxml`, `dc`, `dcx`, `mods`, `unimarcxml`, `kormarcxml`, `cnmarcxml`, `isohold`).
- `url.ts`: `buildSearchUrl(base, query, { startRecord = 1, maximumRecords = 50, recordSchema = 'marcxml', version = '1.2' }): string` building the query string by hand with `encodeURIComponent` (not `URLSearchParams`). The `query` value is **encoded twice** (`encodeURIComponent(encodeURIComponent(cql))`), because Alma decodes it twice (§12 B2, Phase 0 result); all other parameters are encoded once. `maximumRecords` clamped to **0..50** with warning (0 = count only; cheap, used by `getNumberOfRecords`). `buildExplainUrl(base, version?)`.
- `response.ts`: `parseSearchResponse(xml): { numberOfRecords, nextRecordPosition?, records: MarcRecord[], diagnostics: Diagnostic[] }` (diagnostic responses have no `numberOfRecords` → `0`; diagnostics come with HTTP 200; `Diagnostic { uri, message, details? }`); `assertNoDiagnostics(resp)` / throwing variant `parseSearchResponseOrThrow` → `SruDiagnosticError` (§12 B5). Records parsed only for `marcxml`.
- `errors.ts`: `SruHttpError { status, url, body }`, `SruDiagnosticError { url?, diagnostics }`, `SruPagingLimitError { limit }` (diagnostic uri `200835`).

`util/concurrency.ts` (U15, was missing from the phase list): `mapConcurrent(items, limit, fn, opts?)`, `fn(item, index, signal?)`:
- Runs `fn` over an `Iterable`/array with at most `limit` in flight; returns results in input order; `limit` ≥ 1 and an integer (RangeError otherwise).
- **First error:** the returned promise rejects with that error; no new work is started; tasks already running are *not* awaited and not forcibly stopped, but an internal `AbortController` is aborted so `fn` can cancel them. Their later rejections are swallowed (no unhandled rejection) and only logged at `debug`.
- **Signal:** `opts.signal` (caller) is combined with the internal controller (`AbortSignal.any`) and passed to `fn` as third argument, so callers can forward it to `getRecords({ signal })`. If the caller signal aborts, no new work starts and the promise rejects with `signal.reason`. An already-aborted signal rejects immediately without calling `fn`.
- Tests: ordering, limit respected, `limit` validation, error stops scheduling, in-flight tasks see the aborted signal, no unhandled rejection from late failures, caller abort (incl. already aborted), empty input, sync iterable.
- Done when: exported from `src/index.ts` and covered by a named U15 test in `test/use-cases/` (counted in the global DoD item "every use case … named test").

Layer 2 (fetch client):
- `http.ts`: options `{ fetch?, timeoutMs = 30_000, retries = 3, logger?, signal? }`; timeout via `AbortSignal.timeout(timeoutMs)` **per attempt** (not for all retries plus backoff), combined with the caller signal via `AbortSignal.any`; backoff sleeps are abortable by the caller's signal; retry on network error / 429 / 5xx with backoff, honor `Retry-After`; non-2xx after retries → `SruHttpError`. Log `info` per call (parity).
- `sru-client.ts`: `SruClientBuilder.create(base, options?)`, `.version(v)`, `.query(q)`, `.explain()`.
  `SruQueryClient`: `startRecord`, `maximumRecords`, `recordSchema`, `getSruUrl()`, `getXmlResponse(opts?)`, `getNumberOfRecords(opts?)` (count-only), `getSingleRecord(opts?)`, `getRecords(opts?)`, `getAllRecords(opts?)`, `getAllPages(opts?)`. `opts = { signal? }`; `getAllRecords`/`getAllPages` additionally accept `allowPartial?` (see below).
  `getAllRecords`/`getAllPages`: page size 50, start at `startRecord`, stop on empty page / `start > numberOfRecords` / `nextRecordPosition` missing (§12 B6; note a count-only response still carries `nextRecordPosition=1`, so never rely on it alone); lazy. **Paging cap (Phase 0): Alma refuses `startRecord + maximumRecords - 1 > 10000`** (diagnostic `200835`, HTTP 200). The check runs **once on the first page, before yielding anything**: if `numberOfRecords > 10000` (counting from position 1, whatever `startRecord` is: the iterator runs to the end of the result set, so records beyond position 10000 are lost even when starting at 5001), throw `SruPagingLimitError { limit: 10000, numberOfRecords }` (no silent truncation, D12, no half-consumed iteration); `{ allowPartial: true }` instead warns and iterates up to position 10000, clamping the last page size so that `start + size - 1 <= 10000` (e.g. start 9951 size 50) and **stopping explicitly once `start > 10000`** (Alma still returns `nextRecordPosition=10001` on the last page; following it would produce a `200835` on the opt-in path). `startRecord > 10000` with `allowPartial` yields nothing. A diagnostic `200835` from any call (e.g. `getRecords` with `startRecord + maximumRecords - 1 > 10000`) is mapped to `SruPagingLimitError`, not a generic `SruDiagnosticError`. `getNumberOfRecords` is not affected. README: query-splitting recipe.
- Tests: port `SruClientTest` (5; `stopOnHttpError` now asserts throw), plus: clamp incl. 0, count-only fixture, diagnostics, retry, timeout, abort, URL encoding (wire query is double-encoded: space → `%2520`, `%` → `%2525`, per `test/fixtures/README.md` §1), paging cap (`paging-limit.xml`; 10000 boundary, last page clamped), no extra request after last page, `getAllPages` progress values, one integration test on local `node:http`, optional live smoke test (`ALMA_SRU_LIVE=1`).

### Phase 5: Index generator (~1 day) — **done 2026-11-23**

Results: 181 tests (180 green, 1 live test skipped), line coverage 98.5 % overall (`npm run test:coverage`); `npm run check` and `npm run build` green; `dist/generator/cli.js` runs. **Name parity re-derived independently:** the real Java regex logic (`java.util.regex` via a throw-away `java Derive.java` over the 452 names of the explain fixture) gives a list byte-identical to `expected-index-names.txt`; no duplicates, `interface` is the only reserved word. The committed `src/generated/idx.ts` was generated live from HSG (`npm run gen:idx`, 452 indexes) and is identical to the output for the fixture except for the header's source; all 9 indexes C1 uses exist (`creator`, `localField_990`, `mainPubDate`, `mmsId`, `mmsMaterialType`, `otherSystemNumber`, `otherSystemNumberActive_035`, `subjects`, `title`). Deviations / decisions: (1) `gen:idx` got `--import-from ../query/sru-index.ts` (the generated file lives inside the package; the default for consumers stays `alma-sru-client`). (2) The CLI logic is in `src/generator/run.ts` (`main(argv, io)` returns the exit code, testable); `cli.ts` is a 6-line shell. Progress/log output goes to stderr so that stdout carries only code when `--out` is missing. Exit codes: 0 ok, 1 runtime error (also: no indexes found), 2 usage. (3) Generator functions (`parseExplainResponse`, `generateIdxSource`, `deriveIdentifiers`) are **not** exported from the main entry (`src/generator` is a Node-only dir); tests import them directly. (4) Beyond the Java rule: names that are still no valid identifier are sanitized (`[^A-Za-z0-9_$]` → `_`, leading digit → `_` prefix), and an export name that is reserved, taken, or `defineIndex`/`Idx` gets trailing `_` until unique (the `Idx` key stays). None of this triggers for HSG. (5) `parseExplainResponse` collects every `index` element at any depth (Java `getElementsByTagName`), `sortable` = `sort` attribute present, unknown relations are skipped, Java fallbacks `no-title` / `no-name` / `no-set`; a diagnostic response throws `SruDiagnosticError`, other XML an `Error`. (6) Header `source:` is the URL or the `--from` path as given. (7) Not done on purpose: a test that the committed `idx.ts` equals the fixture output (it would fail after a legitimate regeneration); the "contains all consumer-used indexes" DoD item is covered by a smoke test of the used keys in `test/generator/cli.test.ts` and will be extended in Phase 7.

- `explain.ts`: explain XML → `SruIndexMeta[]` (title, name, set, sortable, emptyTerm, relations; same fallbacks as Java).
- `codegen.ts`: pure `generateIdxSource(metas, { source, importFrom })`:
  ```ts
  // @generated by alma-sru-generate. Do not edit.  source: <url>
  import { defineIndex } from '<importFrom>';
  export const title = defineIndex({ title: 'Title', name: 'title', set: 'alma', sortable: true, emptyTerm: false, relations: ['all', '=', '==', '<>'] });
  export const otherSystemNumberActive_035 = defineIndex({ … });
  …
  export const Idx = { title, otherSystemNumberActive_035, interface: interface_, … } as const;
  ```
  - Naming identical to Java: replace `([a-z])_([a-z])` by first letter + uppercased second letter, strip one leading/trailing `_`, lower-first, numeric suffix on duplicates. Underscores followed by a digit or an uppercase letter **stay** (`otherSystemNumberActive_035`, `current_Library`, `portfolio_POLineID`: 49 of 452 names keep an underscore; accessors keep it). Parity test against `expected-index-names.txt`; that list was derived by a port of the Java rule, not by running the Java generator, so Phase 5 re-derives it independently from the Java source before trusting it.
  - Index access is a property (`Idx.title`, O4).
  - Named exports (import single indexes); reserved words get a safe export name (`interface_`) while the `Idx` key keeps the original (`Idx.interface`), fixing §12 B1.
  - Fully deterministic output: **no timestamp** in the file (header has source URL only; the date is in git history). Same explain input → byte-identical file, so a regeneration without Alma changes produces no diff.
- `cli.ts` (Node): `--url <base>` | `--from <explain.xml>`, `--out <file.ts>`, `--import-from <spec>` (default `alma-sru-client`; repo-internal `../query/sru-index.ts`). Exposed as `bin` (U20).
- Generate and commit `src/generated/idx.ts`.
- Tests: explain parsing, snapshot of generated source, name parity, reserved word, duplicates, determinism (generate twice → identical); generated file is typechecked by `tsc`.

**Index lifecycle (after migration):**
- The index is **never** generated during `build`, `install` or `release`; all of them run offline.
- It is regenerated explicitly: manually via `npm run gen:idx` (review diff, commit), or by the optional weekly workflow that opens a PR when `src/generated/idx.ts` changes (Phase 9).
- A release ships exactly the committed `src/generated/idx.ts` at the tag: the HSG IZ index list (`41SLSP_HSG`), entry `alma-sru-client/idx`.
- Other institutions / NZ: `npx alma-sru-generate --url <base> --out <file.ts>` in the consumer project, or `customIndex(set, name)`.
- Versioning of index changes: index added → minor; index removed or renamed by Alma → minor with explicit CHANGELOG note (consumer code using it stops compiling; the change originates in Alma, not in the library).

### Phase 6: Node-only helpers (~0.5 day) — **done 2026-11-24**

Results: 208 tests green (`npm run check`, `npm run build`), line coverage 98.6 %. exceljs opens the hand-written `edge-cases.xlsx` and the real Java fixtures (shared strings). Deviations / findings: (1) **Java fixture `input-03.xlsx`: Java found 4713 IDs, TS finds 4714.** Cell `A3712` is stored as a number (`9.9104841424970547E+17`, digits already lost in Excel); Java read it as scientific-notation text, which fails `[0-9]+`, and dropped it silently. TS reads `cell.text` (`991048414249705500`), keeps it and warns (as planned). The test asserts 4714 + the warning. (2) `ExcelInputHelper` takes an optional `{ logger }` (default logger otherwise); column must match `[A-Za-z]{1,3}` (else `RangeError`). (3) `writeRows` / `writeRowsWithLead` / `writeResultsToExcel` return the file path (Java returned the `File`); `writeRows` accepts any `Iterable<readonly string[]>`. (4) `saveSingleFile` / `saveEachRecord` return the written path(s) and take `{ logger, pretty }`; write errors **throw** (Java logged and skipped; D12). Files start with an XML declaration; `saveEachRecord` replaces path separators / control characters in the 001 by `_`, a later record with the same 001 overwrites the earlier. (5) `getRecordByMmsId` imports `mmsId` from the generated HSG index (`src/generated/idx.ts`) and takes an optional `{ signal }`. (6) Test helper `test/helpers/tmp.ts` (`tempDir`, auto-removed). U10, U13, U14 and U16 are covered here by tests inside the Phase 6 test files; named `test/use-cases/` copies stay a Phase 7 item.

`alma-sru-client/excel`:
- `ExcelInputHelper(path)`: `loadColumn(col)`, `loadNumbersColumn(col)` (`/^[0-9]+$/`), `loadColumnWithFilter(col, pred)`; first sheet; column letters case-insensitive (`'a'` = `'A'`, used by C1).
  - `loadColumn` returns **one entry per row** up to the last used row; missing / empty cell → `''` (U13, §12 B14). Filtered variants drop non-matching entries (Java semantics).
  - Cell value: `cell.text`; warn when a numeric cell exceeds `Number.MAX_SAFE_INTEGER` (precision already lost in Excel).
- `ExcelOutputHelper(path)`: `writeRows(string[][])`, `writeRowsWithLead(Map<string, string[]>)` (lead bold, insertion order, entry with empty list → lead cell only); sheet `Sheet 1` (U14).
- Script helpers (U16): `getRecordByMmsId(client, mmsId)`, `readMmsIdsFromExcel(path, column)` (= `loadNumbersColumn`), `writeResultsToExcel(path, rows | map)`.

`alma-sru-client/node`:
- `saveSingleFile(records, file)`: `Iterable | AsyncIterable`; streams `<?xml…?><records>…</records>`; creates parent dirs; callable repeatedly for grouped output (U10, U11).
- `saveEachRecord(records, dir)`: `<mmsId>.xml` (§12 B9), fallback `record-<timestamp>-<random>.xml`.

Tests (run the input tests against the real Java `xlsx/input-0x.xlsx` as well as the hand-written, inline-string-only `edge-cases.xlsx`; real exports use `sharedStrings`; first thing in Phase 6: confirm exceljs opens `edge-cases.xlsx`): port `ExcelInputHelperTest` (5), `ExcelOutputHelperTest` (2), `XmlOutputHelperTest` (2); new: missing cells keep alignment of two columns (U13), lowercase column, header row present, write → read chain (U14: output column B readable as next input), grouped XML output written twice and re-parsed (U10).

### Phase 7: Consumer coverage verification (~0.5 day) — **done 2026-11-24**

Results: 234 tests green (`npm run check`), `npm run test:consumers` green. **Use-case tests:** `test/use-cases/u01-u04-fetching`, `u05-u08-reading`, `u09-u11-editing-output`, `u12-u14-u16-excel`, `u15-map-concurrent` (Phase 4), `u17-u20-u25-config`; every test name starts with its use-case ID (U1–U20, U25), the C1 snippet it mirrors is named in a comment. **Install check (U27):** `test/consumer/run.ts` (+ `smoke.ts`) packs the library, installs the tarball plus `typescript` / `@types/node` (versions from our `devDependencies`) into a temp project, type-checks `smoke.ts` under `nodenext` (strict, `skipLibCheck: false`), runs it with node and calls `alma-sru-generate --help`; all four entry points (`.`, `./idx`, `./node`, `./excel`) resolve. It needs network for `npm install` and is not part of `npm test`. **Manual live smoke (once, 2026-11-24):** C1 `BasicQueryWithXMLResult` query (`mainPubDate` 1790–1800, `mmsMaterialType` BK): IZ 4547 hits, `getAllRecords` iterated 4547, equal to a raw `curl` with Java-style double encoding; NZ 95938 hits (also equal to `curl`; `getAllRecords` would throw `SruPagingLimitError` there, by design); `FindRootRecords`-style flow IZ record → 035 NZ-ID → NZ query on `other_system_number_active_035 OR mms_id` returns that record; `100%` title query works (1611 hits). **Deviation: the comparison with the Java version's counts was not done** (the Java build is broken, B1, and its repo is read-only); the independent `curl` counts replace it. Decisions: the U-tests use the real generated `Idx` (not the test indexes), so they also guard the committed index list.

Goal: prove every use case in §1 is served, without porting consumers.

1. `test/use-cases/*.test.ts`: one test per use case (U1–U20, U25), named by ID, using fixtures and the fake fetch. Each test re-implements the essential logic of the consumer snippet named in §1 with the TS API (e.g. U9 = the `HSGDissImport` edit chain; U5 = `FindRootRecords` linking-field collection incl. conditional `mms_id` clause).
2. Install check (U27): `test/consumer/run.ts` does `npm pack`, installs the tarball into a temporary project and runs `tsc --noEmit` (`nodenext`) plus a `node` import smoke test on a small file importing all entry points. Runs in CI (network for installs is fine there; regular tests stay offline).
3. Manual smoke (once): run one C1-style query flow against live Alma (IZ + NZ base, U17) and compare record counts with the Java version.
- **Done when:** all U-tests green, install check green, manual smoke matches.

### Phase 8: Docs (~0.5 day) — **done 2026-11-24**

Results: `README.md`, `DEV.md`, `CHANGELOG.md` (1.0.0, unreleased) written; 236 tests green. **README examples compile (DoD):** `test/docs/readme.test.ts` extracts every ```` ```ts ```` block, type-checks each as a standalone module (strict, `nodenext`, `alma-sru-client` resolved to `src/` through the `source` export condition) and has a negative test proving the check catches errors; so every README example must be a complete module with its imports. The query-splitting recipe (owed from Phase 4) is in the README section "Result sets larger than 10 000 records" (recursive year-range bisection on `mainPubDate`, compiled by the test; its runtime behaviour against Alma was not run). Deviations: (1) `DEV.md` already describes the Phase 9 files (`release.yml`, Dependabot) as they are planned; they do not exist yet. (2) The CHANGELOG lists the fixture finding from Phase 6 (numeric cell with lost precision) and drops B-numbers only where the plan has none (write errors). (3) `.gitignore` got `test/docs/.generated/` (scratch dir of the README test, removed after each run).

- `README.md`: all Java examples rewritten; sections for scripts (Node), entry points table, installing without npm registry (§10), generating an index for your institution, `customIndex`.
- `DEV.md`: setup, commands, regenerate index, release, dependency updates, erasable-syntax rule, local co-development with `npm link` + `--conditions=source` (§10.2).
- `CHANGELOG.md` `1.0.0` with "Changes vs Java version" (§12, incl. B15 `Leader` positions, + API renames, incl. `Idx.x()` → `Idx.x` with the porting regex).

### Phase 9: CI and release (~0.5 day) — **done 2026-11-24 (files only; not yet run on GitHub)**

Results: `.github/workflows/ci.yml`, `release.yml`, `regenerate-idx.yml` and `.github/dependabot.yml` written; `actionlint` and Biome are clean, 235 tests green. Verified locally: the release steps "set version from tag → build → `npm pack`" give `alma-sru-client-1.2.3.tgz` with `dist/`, `src/`, LICENSE and README (package.json reverted afterwards). **Not verified (needs GitHub):** that the three workflows run, the attestation, `gh release create`, and `gh attestation verify`. Decisions / deviations: (1) All actions are pinned to **commit SHAs** (version in a comment; resolved via the GitHub API on 2026-11-24: checkout v7.0.1, setup-node v7.1.0, attest-build-provenance v4.2.2, create-pull-request v8.1.3); Dependabot keeps them current. (2) Node comes from `.node-version` (`node-version-file`), so there is one place to change it. (3) `release.yml` runs check **and** `test:consumers` on the tagged commit, rejects tags that are not `vX.Y.Z`, passes the tag through `env` (no expression injection), uses `--verify-tag --generate-notes`, and has a comment showing the one step that adds `npm publish`. (4) `regenerate-idx.yml` (the optional workflow) was written: weekly + manual; a PR from `GITHUB_TOKEN` does not start CI, noted in the file. (5) Removed the Phase 1 placeholder `export const VERSION = '0.0.0'` (it would have shipped wrong in every release) and its dummy `test/smoke/scaffold.test.ts`. **Manual repo steps for you:** enable immutable releases (§10.3, a GitHub setting); for `regenerate-idx.yml` allow "GitHub Actions to create and approve pull requests". Phase 10 adds the first real run (tag `v1.0.0`).

- `ci.yml`: `npm ci`, `npm run check`, `npm run test:consumers` (builds `dist/` itself, so no separate build step). Node 26 only (single version, no matrix).
- `release.yml`: on tag `v*.*.*`: check, build, set version from tag, `npm pack`, build provenance attestation, `gh release create "$TAG" alma-sru-client-*.tgz`. Structured so `npm publish` (trusted publishing) can be added as one step later. See §10.3.
- Repo settings: immutable releases on.
- `.github/dependabot.yml` with cooldown (§10.4).
- Optional `regenerate-idx.yml` (weekly): run generator against live HSG explain, open PR on diff.

### Phase 10: Cut-over (~0.25 day)

**Changed 2026-11-26** (was: replace the contents of the Java repo `HSG-Library/alma-sru-client` via PR, tag `java-final`): the TS library gets its **own repo `HSG-Library/alma-sru-client-node`**, the Java repo is archived. Reasons: JitPack coordinates come from the repo name, so the Java repo must keep its name (C1 uses `0.3.0`); mixed Java/TS tags would make JitPack try to build `v1.0.0` as Java; separate repo settings (immutable releases, Dependabot, CI). The Java repo was purely internal (no external traffic), so nothing is lost by not replacing it. `java-final` is no longer needed (Phase 0 step 6 dropped); the Java repo is changed only by a README notice.

- Create `HSG-Library/alma-sru-client-node` and push this repository (own history). Repo settings: immutable releases, allow Actions to create pull requests (for `regenerate-idx.yml`).
- Java repo: README notice pointing to the new repo, then archive it. Tags and releases stay, JitPack `0.3.0` remains resolvable for C1 until it is migrated.
- Tag `v1.0.0` (first run of `release.yml`; verify the tarball URL, `npm install` of it, and `gh attestation verify`).

**Progress 2026-12-17:** The repo `HSG-Library/alma-sru-client-node` exists and is pushed; immutable releases are enabled; `ci.yml`, `regenerate-idx.yml` and Dependabot have run successfully on GitHub (`release.yml` has not run yet). The Java repo got its README notice and is archived. Dependabot PRs and the first `regenerate-idx` PR (new index `mmsTagSyncSkyriver`) are merged; Dependabot groups minor/patch updates per ecosystem. **`v1.0.0` released 2026-12-17:** `release.yml` ran green; the release is immutable; `gh attestation verify` and `gh release verify-asset` succeed for `alma-sru-client-1.0.0.tgz`; installing the tarball in an empty project works and `alma-sru-client` and `alma-sru-client/idx` import (`Idx.mmsTagSyncSkyriver` present). Not verified: the `npm link` workflow.

---

## 6. Test parity matrix

| Java test | Cases | TS test | Change |
|---|---|---|---|
| `SruQueryBuilderTest` | 2 | `query/sru-query-builder.test.ts` | raw CQL expected; encoded form asserted separately |
| `SruClientTest` | 5 | `client/sru-client.test.ts` | fake fetch; HTTP error throws |
| `MarcRecordTest` | 3 | `marc/marc-record.test.ts` | + round trip, editing, big IDs, local tags |
| `LeaderTest` | 18 | `marc/leader.test.ts` | same |
| `XPathHelperTest` | 9 | (dropped) | covered by model tests |
| `ExcelInputHelperTest` | 5 | `excel/excel-input.test.ts` | + missing cells, lowercase column |
| `ExcelOutputHelperTest` | 2 | `excel/excel-output.test.ts` | + chain read-back |
| `XmlOutputHelperTest` | 2 | `node/xml-output.test.ts` | naming per §12 B9; + grouped output |
| (none) | – | `sru/*.test.ts`, `client/http.test.ts`, `client/integration.test.ts` (local `node:http`), `util/concurrency.test.ts`, `live/*.test.ts` | URL building, response parsing, count-only, diagnostics, retry/timeout/abort, `mapConcurrent`, live smoke |
| (none) | – | `generator/*.test.ts` | explain, codegen snapshot, name parity (also against the real Java regex logic), CLI |
| (none) | – | `use-cases/*.test.ts` | U1–U20, U25 |
| (none) | – | `consumer/run.ts` | tarball install + nodenext typecheck |

Target: ≥ 90 % line coverage on `src/` (excluding `generated/`).

---

## 7. Dependency budget

| Package | Type | Used by | Replaces (Java) |
|---|---|---|---|
| `fast-xml-parser` | runtime | core | JDK DOM/XPath, `XmlHelper`, `XPathHelper` |
| `exceljs` | runtime | `./excel` only | `fastexcel`, `fastexcel-reader` |
| `typescript` | dev | typecheck, build | `maven-compiler-plugin` |
| `@types/node` | dev | Node parts (`^26`, matches `engines`) | – |
| `@biomejs/biome` | dev | lint, format | – |

Dropped: `logback-classic`, `commons-lang3`, `commons-io`, `urlbuilder`, `javapoet`, `jakarta.annotation-api`, `junit-jupiter`, `mockserver-*`. No rxjs (D15).

---

## 8. Effort estimate

| Phase | Days |
|---|---|
| 0 Baseline + fixtures + live checks | 0.5 |
| 1 Scaffold | 0.5 |
| 2 Query | 0.5 |
| 3 MARC model | 1.0 |
| 4 SRU layer + client | 1.0 |
| 5 Generator | 1.0 |
| 6 Node helpers | 0.5 |
| 7 Consumer coverage | 0.5 |
| 8 Docs | 0.5 |
| 9 CI/Release | 0.5 |
| 10 Cut-over | 0.25 |
| **Total** | **≈ 6.75 days** (≈ 4–5 with AI-assisted porting) |

Order: 0 → 1 → {2, 3} → 4 → {5, 6} → 7 → {8, 9} → 10.

---

## 9. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Alma decodes the query twice (confirmed in Phase 0): single encoding corrupts `%` (confirmed); `+` → space is assumed, not proven | wrong results or diagnostic | `buildSearchUrl` double-encodes; test with `%`, `+`, space, umlaut; live smoke in Phase 4/7 |
| fast-xml-parser misconfiguration (numbers, arrays, whitespace, entities) | silent data corruption | one central parser config; one test per option |
| Field order assumption | wrong order on serialize | test; fall back to `preserveOrder` internally if violated |
| Alma deep-paging cap: 10000 records per query (confirmed in Phase 0) | incomplete "all records" for large sets | `getAllRecords` **throws** `SruPagingLimitError` instead of truncating (Phase 4); `allowPartial` opt-in; README query-splitting recipe |
| Behavior changes (throw instead of empty, clamp, naming, arg order) | consumer surprises when migrating | CHANGELOG; use-case tests document new behavior |
| Index names differ from Java | consumer code breaks | name parity test incl. all consumer-used indexes |
| Missing-cell handling changes row counts vs Java | alignment differs from expectations | U13 test; documented in CHANGELOG |
| `exceljs` maintenance | advisories (Phase 1: `npm audit` reports a moderate `uuid` advisory, transitive, not reachable in our use) | isolated in `./excel`; swappable |
| Alma rate limits with concurrency | 429 | retry with `Retry-After`; `mapConcurrent` limit; on first error in-flight requests are aborted via the signal |
| URL (tarball) dependencies not allowed by HSG IT | consumers cannot install | clarify early (§10.5); fallback npm publish |
| Tarball altered after release | consumers get different code | lockfile integrity hash; immutable releases; attestation (§10.3) |

---

## 10. Distribution (no npm registry) and tooling

### 10.1 How consumers depend on the library

| Way | Spec in consumer `package.json` | Use |
|---|---|---|
| **Release tarball (decided, primary)** | `"alma-sru-client": "https://github.com/HSG-Library/alma-sru-client-node/releases/download/v1.0.0/alma-sru-client-1.0.0.tgz"` | committed spec for C1; `npm ci` works anywhere (anonymous HTTPS, lockfile pins sha512 integrity) |
| Git tag | not supported | no `prepare` script (§5 Phase 1, `ignore-scripts`), `dist/` is not committed; use the tarball |
| `npm link` | not in `package.json` | local co-development of library + consumer (§10.2) |
| npm registry | later, one workflow step (trusted publishing) | if a policy requires registry-only dependencies |

Rules:
- **Never commit a `file:` dependency** in a consumer: a fresh clone / CI would fail on `npm ci` (sibling folder missing).
- Updating a consumer: change the version in the URL, `npm i`, commit `package.json` + lockfile. (No Dependabot/Renovate for URL deps; accepted.)
- Index for another institution: `npx alma-sru-generate --url <base> --out src/idx.ts`.

### 10.2 Local co-development workflow (document in README / DEV.md)

```sh
# in consumer (e.g. sru-scripts)
npm link ../alma-sru-client-node                 # temporary, lives only in node_modules
node --conditions=source scripts/foo.ts         # use library src/*.ts directly, no build (verified in Phase 1)
# without --conditions=source, and for the alma-sru-generate bin: run `npm run build` in the library first (dist/ is not committed, no prepare script)
npm ci                                          # back to the committed release
```
Suggested consumer scripts: `"lib:link": "npm link ../alma-sru-client-node"`, `"lib:unlink": "npm ci"`. Check `git diff package.json package-lock.json` after linking so the link is never committed.
Release flow when the library changes: develop with link → tag library `vX.Y.Z` → bump URL in consumer → `npm i` → commit.

### 10.3 Release hardening (Phase 9)

- Enable **immutable releases** in the GitHub repo settings (assets and tags cannot be changed after publishing).
- `release.yml` adds a **build provenance attestation** for the tarball (`actions/attest-build-provenance`, permissions `id-token: write`, `attestations: write`). Consumers can verify: `gh attestation verify alma-sru-client-X.Y.Z.tgz --repo HSG-Library/alma-sru-client-node`.
- Tarball URLs are HTTPS only.

### 10.4 Package manager and supply chain

- **npm** (not pnpm): consistent with C1; no extra tool (corepack no longer bundled with Node ≥ 25). Revisit only for a monorepo or an HSG-wide pnpm standard.
- `.npmrc`: `ignore-scripts=true` (no dependency needs install scripts; explicit `npm run …` still works), `engine-strict=true`.
- Biome rule `noUndeclaredDependencies` enabled (replaces pnpm's strict `node_modules` guarantee; the Phase 7 clean-install consumer test covers the rest).
- CI installs with `npm ci` only.
- `.github/dependabot.yml`: npm + github-actions ecosystems, weekly, `cooldown` of 7 days for new versions.

### 10.5 Open external clarification (before C1 switches to the library)

- HSG IT: is there a policy requiring registry-only dependencies?
If yes → publish to npm (`@hsg-library/alma-sru-client`, trusted publishing); only the consumer's dependency spec changes.

---

## 11. Definition of done

- [x] All phases complete; `check`, `build`, `test:consumers` green in CI.
- [x] Every use case U1–U20, U25 covered by API and a named test in `test/use-cases/`; U27 by `test:consumers`.
- [ ] Test parity matrix fulfilled; coverage target met.
- [x] `src/generated/idx.ts` committed; contains all consumer-used indexes; generator works with `--url` and `--from`.
- [x] Tarball installs and type-checks under `nodenext`.
- [x] README examples compile.
- [ ] Release `v1.0.0` tarball installable via URL (done); `npm link` workflow verified (still open); attestation verifiable with `gh attestation verify`; immutable releases enabled.
- [x] Java repo has a README notice and is archived (2026-12-17); JitPack `0.3.0` still resolvable (not re-checked).

---

## 12. Known Java bugs/quirks and how the port handles them

| # | Java behavior | Location | TS behavior |
|---|---|---|---|
| B1 | Generator crashes on index `interface` (Java keyword); build broken | `CodeGenerator` / JavaPoet | object keys allow reserved words; safe export names; generation decoupled from build **Done (Phase 5).** |
| B2 | Query URL-encoded in `SruQueryBuilder.build()` and again by `UrlBuilder.addParameter` → `%2520` on the wire. **Phase 0 live check: this is correct, not a bug.** Alma decodes the `query` parameter twice; single encoding breaks terms containing `%` (diagnostic) or `+` | `SruQueryBuilder.urlEncode`, `SruQueryClient.getSruUri` | `SruQuery.cql` stays raw (no encoding in the builder); `buildSearchUrl` encodes the query **twice** with `encodeURIComponent`; wire format identical to Java (test/fixtures/README.md §1) |
| B3 | `maximumRecords(n > 50)` warns "Falling back to 50" but keeps `n` | `SruQueryClient.maximumRecords` | clamp to 0..50 (0 = count only) |
| B4 | HTTP error → `Optional.empty()`; `getAllRecords` stops silently → truncated results | `SruHttpClient.call`, `getAllRecords` | throw `SruHttpError` **Done (Phase 4).** |
| B5 | SRU diagnostics ignored → looks like 0 hits | `SruQueryClient.extractRecords` | expose `diagnostics`; client throws `SruDiagnosticError`. Alma sends diagnostics with HTTP 200 and no `numberOfRecords`. Unbalanced-quote CQL gives 0 hits **without** diagnostic (cannot be detected, hence B8) **Done (Phase 4).** |
| B6 | `getAllRecords` always makes one extra empty-page request | `getAllRecords` | stop on `nextRecordPosition` / `numberOfRecords` **Done (Phase 4).** |
| B7 | `xml.getBytes()` uses platform default charset | `SruHttpClient`, `XmlHelper` | `fetch().text()` (UTF-8) **Done (Phase 4).** |
| B8 | CQL term not escaped: `"` in value breaks query | `Clause.string` | escape `\` and `"` |
| B9 | `saveEachRecord` ignores date prefix (`String.join` with one element) → `<mmsId>.xml`; odd fallback name | `XmlOutputHelper.saveEachRecord` | intentional `<mmsId>.xml`; sane fallback |
| B10 | `build()` mutates builder state | `SruQueryBuilder.normalizeFirstClause` | pure `build()` |
| B11 | Scripts with hardcoded personal paths shipped inside the library JAR; `SruExcelInputOutputScript` part of library API | `scripts/*` | scripts not ported; interface replaced by helper functions in `./excel` |
| B12 | New `HttpClient` per request, no timeout | `SruQueryClient.call` | shared `fetch`, timeout, retry, abort |
| B13 | Build requires network (live explain at `generate-sources`) | `pom.xml` | generated file committed; optional scheduled regeneration PR |
| B14 | `ExcelInputHelper` crashes when a row lacks the requested cell (noted in C1 `GetNzMmsId`) | `ExcelInputHelper.loadColumnWithFilter` | missing cell → `''`, one entry per row |
| B15 | `Leader` getters for positions 08-23 read one character too early (its "indicator count" is position 09, "subfield code count" position 10, ...; position 08 has no getter). Tests passed only because of equal digits in real leaders; `getBibliographicLevel` (07, used by U7) is correct | `Leader` | positions as in MARC 21; new `typeOfControl` (08); CHANGELOG note (Phase 8) |
