# Test fixtures

Captured in Phase 0 on 2026-11-23. All tests using these run offline.

## Layout

| Path | Content | Origin |
|---|---|---|
| `explain/hsg-explain.xml` | SRU explain response, 452 indexes | live, HSG IZ |
| `explain/expected-index-names.txt` | export names the generator must produce (one per line, document order) | derived with the Java naming rules (see below) |
| `sru-responses/*` | Java test fixtures (paged 122-record result, single record, empty page) | copied from `../alma-sru-client/src/test/resources` |
| `xlsx/input-0{0..3}.xlsx` | Java Excel fixtures | copied from the Java repo |
| `use-cases/linking-fields.xml` | record with 773/776/800/810/811/830 `$w` and several 035 `$a` incl. `(EXLNZ-41SLSP_NETWORK)…` | synthetic |
| `use-cases/local-tags.xml` | record with `AVA`, `AVE`, 852, 990 (`$b iCapture`), 502 `$o`, `&amp;` / `&lt;` / `&quot;` in text, 856 URL with `&amp;` | synthetic |
| `use-cases/analytical.xml` | leader position 7 = `a`, 773 `$w` | synthetic |
| `use-cases/count-only.xml` | `maximumRecords=0` response; request was `alma.title all "steuer"`, `maximumRecords=0&startRecord=1` | live, HSG |
| `use-cases/diagnostics.xml` | diagnostics response (unknown index, uri `200801`) | live, HSG |
| `use-cases/paging-limit.xml` | diagnostics response when paging past 10000 (uri `200835`) | live, NZ |
| `use-cases/edge-cases.xlsx` | see below | generated (zip + hand-written OOXML, inline strings) |
| `use-cases/example-data-10-records.xml` | realistic page: 10 records of `numberOfRecords=20` | copied from `../alma-bib-hierarchy/example-data.xml` |

Synthetic records use made-up MMS IDs (`9910000000000001xx`), not real data.

### `edge-cases.xlsx`

Sheet `Sheet 1` (columns A-D), row 1 is a header:

| Row | A | B | C | D |
|---|---|---|---|---|
| 1 | `mms_id` | `title` | `note` | `extra` |
| 2 | text `991001145239705501` | `Alpha` | (empty) | `x` |
| 3 | (empty) | `Beta (A missing)` | `n` | (empty) |
| 4 | number `123456` | `Gamma…` | row ends here (no C, D cells) | |
| 5 | text `991070031889705501` | (empty) | (empty) | `y` |
| 6 | **number** `991070031889705501` (precision lost in Excel) | `Numeric 18 digits…` | | |
| 7 | `abc-text` | `Text, not a number` | | |
| 8 | (empty) | (empty) | (empty) | `tail…` |

`Sheet 2` holds other data and must be ignored (first sheet only). Parts were checked to be well-formed XML; **opening it with exceljs is verified in Phase 6** (exceljs is not installed yet).

## Live checks (2026-11-23)

Endpoints: HSG IZ `https://slsp-hsg.alma.exlibrisgroup.com/view/sru/41SLSP_HSG`, SLSP NZ `https://eu03.alma.exlibrisgroup.com/view/sru/41SLSP_NETWORK`. Same results on both.

### 1. Query encoding: Alma decodes the `query` parameter twice (contradicts plan B2)

The Java double encoding (`%2520` on the wire) is **correct**, not a bug. Alma (the `/view/sru` front) URL-decodes the query once more after the servlet container. Single encoding corrupts any `%` (proven) and presumably `+` (not proven, see below) in a term:

| CQL | single-encoded | double-encoded |
|---|---|---|
| `alma.title all "100%"` | **diagnostic** `java.lang.IllegalArgumentException: URLDecoder: Incomplete trailing escape (%) pattern` | 1565 hits (correct) |
| `alma.title all "100%25"` (literal `100%25`) | 1565 (= `100`, decoded twice) | 92 (correct, literal) |
| `alma.title all "%41%42"` (literal) | 679 (= `AB`, decoded twice) | 477 (correct, literal) |
| spaces, umlauts (`Führung`), `&`, `/`, escaped `\"`, `C++` | identical | identical |

(NZ: same pattern, e.g. `100%25` 82684 vs 1179.) A literal `+` should be turned into a space by the second decode (standard `URLDecoder` behavior; not separately provable here, because term tokenization ignores `+` vs space in every index tried). Double encoding avoids that too.
`+` vs `%20` for spaces made no difference.

**Consequence:** `buildSearchUrl` must encode the CQL twice: `encodeURIComponent(encodeURIComponent(cql))`. Other parameters are encoded once. Use `encodeURIComponent`, not `URLSearchParams`, for the query. The Java behavior was right; only the *place* of the second encoding (builder vs client) was ugly.

### 2. `maximumRecords=0`

HTTP 200, `<numberOfRecords>N</numberOfRecords>`, empty `<records/>`, and (unexpectedly) `<nextRecordPosition>1</nextRecordPosition>`. See `use-cases/count-only.xml`. So "stop on missing `nextRecordPosition`" cannot be the only stop rule; also stop on an empty page.

### 3. Diagnostics

- Unknown index: HTTP **200**, `<diagnostics><diag:diagnostic><diag:uri>200801</diag:uri><diag:message>Catalog search has encountered an error</diag:message>`, **no** `numberOfRecords`.
- Unbalanced quote (`alma.title all "unclosed`): HTTP 200, **0 hits and no diagnostic**. Invalid CQL can look like an empty result, so term escaping (B8) matters.

### 4. Deep paging: hard cap by absolute position (U4)

Query `alma.title all "AB"` on NZ (42775 hits):

| startRecord | maximumRecords | result |
|---|---|---|
| 9951 | 50 | ok (records 9951-10000) |
| 10000 | 1 | ok |
| 10000 | 50 | **diagnostic** |
| 10001, 20000, 40000 | 1 or 50 | **diagnostic** |

Diagnostic: HTTP 200, `uri` `200835`, message `The results are limited to the first 10000 records`, no `numberOfRecords` (`use-cases/paging-limit.xml`).
**Cap = `startRecord + maximumRecords - 1 <= 10000`**, an absolute offset cap, independent of `numberOfRecords`. A result set larger than 10000 can never be fetched completely with one query.

## Index naming (derivation)

Java `CodeGenerator.toClassName`: replace `([a-z])_([a-z])` by the first letter plus the uppercased second letter (non-overlapping), strip one leading and one trailing `_`, capitalize; on collision append `0`, `1`, … ; the `Idx` accessor is the uncapitalized result. Digits after `_` stay (`other_system_number_active_035` → `otherSystemNumberActive_035`). The list was derived by a Python port of this rule, **not** by running the Java generator (the Java build is broken); Phase 5 re-derives it from the Java source. Underscores stay when followed by a digit or an uppercase letter: 49 of the 452 names contain one (`localField_990`, `current_Library`, `holding_Note`, `portfolio_POLineID`, …). Result for the HSG explain: 452 names, **no duplicates**, one reserved word: `interface`. All consumer-used names are present: `mmsId`, `otherSystemNumber`, `otherSystemNumberActive_035`, `creator`, `subjects`, `title`, `localField_990`, `mainPubDate`, `mmsMaterialType`, `inventoryNumber`, `inventoryDate`.
Indexes with a `sort` attribute: 11.
