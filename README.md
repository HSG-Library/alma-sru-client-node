# Alma SRU client

A TypeScript library for the [Alma SRU interface](https://developers.exlibrisgroup.com/alma/integrations/sru/): query builder, SRU client, MARC record model (editable), index generator, and Excel / XML file helpers.

It is the TypeScript port of the Java library `alma-sru-client` (see [CHANGELOG.md](CHANGELOG.md) for what changed).

**Node only** (Node ≥ 26, ESM). Browsers are out of scope.

## Main features

- A generated list of all searchable indexes (`Idx.title`, `Idx.mmsId`, …) with only the relations Alma supports for each index
- A query builder that produces valid CQL
- A client that builds the SRU URL, fetches with timeout, retry, and cancellation, and pages lazily through large result sets
- A MARC record model that can be read **and edited**, and serialized back to MARCXML
- Helpers for Excel input / output and XML files
- No framework: promises, `AsyncGenerator` and `AbortSignal`

## Install

There is no npm registry release. Install the release tarball (the lockfile pins its integrity hash):

```sh
npm install https://github.com/HSG-Library/alma-sru-client-node/releases/download/v1.0.0/alma-sru-client-1.0.0.tgz
```

Local development together with a consumer project: see [DEV.md](DEV.md) (`npm link`).

## Entry points

| Import | Contents |
|---|---|
| `alma-sru-client` | `SruQueryBuilder`, `Sort`, `customIndex`, `SruClientBuilder`, MARC model (`MarcRecord`, `parseMarcRecord(s)`, …), `mapConcurrent`, errors, `buildSearchUrl`, `parseSearchResponse`, logger |
| `alma-sru-client/idx` | the generated index list of HSG (`Idx` and one named export per index) |
| `alma-sru-client/node` | `saveSingleFile`, `saveEachRecord` (write XML files) |
| `alma-sru-client/excel` | `ExcelInputHelper`, `ExcelOutputHelper`, `getRecordByMmsId`, `readMmsIdsFromExcel`, `writeResultsToExcel` |
| `alma-sru-generate` (command) | generates the index list for your own institution |

## Examples

Every example below is type-checked by the test suite (`test/docs/readme.test.ts`).

### Build a query

```ts
import { Sort, SruQueryBuilder } from 'alma-sru-client';
import { Idx } from 'alma-sru-client/idx';

const query = SruQueryBuilder.create(Idx.inventoryNumber.containsPhrase('MN'))
  .and(Idx.inventoryDate.greaterThan('2020-10-12'))
  .and(Idx.inventoryDate.lessThan('2020-10-14'))
  .or(Idx.mmsId.equalTo('9953760105506'))
  .or(Idx.title.containsWords('rain'))
  .sort(Idx.title, Sort.ASCENDING)
  .build();

console.log(query.cql); // the readable CQL, also available as String(query)
```

- Indexes are properties: `Idx.title`, not `Idx.title()`. You can also import a single index: `import { title } from 'alma-sru-client/idx'`.
- Each index only has the methods for relations Alma supports for it (`containsWords`, `containsPhrase`, `equalTo`, `notEqualTo`, `lessThan`, `lessThanOrEqual`, `greaterThan`, `greaterThanOrEqual`). Using an unsupported one is a compile error.
- `SruQueryBuilder.create()` without a clause starts an empty builder; the operator of the first clause you add is dropped. This is handy for loops:

```ts
import { SruQueryBuilder } from 'alma-sru-client';
import { Idx } from 'alma-sru-client/idx';

const numbers = ['(EXLNZ-41SLSP_NETWORK)991000000000000101', '100000001'];
const builder = SruQueryBuilder.create();
for (const number of numbers) {
  builder.or(Idx.otherSystemNumber.equalTo(number));
}
const query = builder.build();
```

- Values are quoted and escaped for you (`"` and `\` inside a value are escaped).
- `build()` does not change the builder; you can keep adding clauses afterwards.

### Submit a query

```ts
import { SruClientBuilder, SruQueryBuilder } from 'alma-sru-client';
import { Idx } from 'alma-sru-client/idx';

const client = SruClientBuilder.create('https://your-domain.alma.exlibrisgroup.com/view/sru/YOUR-INST');
const query = SruQueryBuilder.create(Idx.title.containsWords('tree')).build();

// one page (default 50 records, at most 50)
const records = await client.query(query).maximumRecords(12).getRecords();

// the number of hits, without fetching records
const hits = await client.query(query).getNumberOfRecords();

// one record (or undefined)
const first = await client.query(query).getSingleRecord();
console.log(records.length, hits, first?.getControlField('001')?.text);
```

### Get all records

`getAllRecords()` is a lazy `AsyncGenerator`; it fetches the next page only when needed, so `break` stops the requests.

```ts
import { SruClientBuilder, SruQueryBuilder } from 'alma-sru-client';
import { Idx } from 'alma-sru-client/idx';

const client = SruClientBuilder.create('https://your-domain.alma.exlibrisgroup.com/view/sru/YOUR-INST');
const query = SruQueryBuilder.create(Idx.mainPubDate.lessThan('1800'))
  .and(Idx.mainPubDate.greaterThan('1790'))
  .and(Idx.mmsMaterialType.equalTo('BK'))
  .build();

for await (const record of client.query(query).getAllRecords()) {
  console.log(record.getControlField('001')?.text);
}

// or page by page, e.g. for a progress display
for await (const page of client.query(query).getAllPages()) {
  console.log(`${page.startRecord + page.records.length - 1} of ${page.numberOfRecords}`);
}
```

### Explain

```ts
import { SruClientBuilder } from 'alma-sru-client';

const explainXml: string = await SruClientBuilder.create(
  'https://your-domain.alma.exlibrisgroup.com/view/sru/YOUR-INST',
).explain();
```

### Read a record

```ts
import { parseMarcRecord } from 'alma-sru-client';

declare const xml: string; // a MARCXML <record>
const record = parseMarcRecord(xml);

record.getControlField('001')?.text; // control field
record.getLeader()?.bibliographicLevel; // leader positions: 'a' = analytical
record.findSubFields('800', 'w').map((s) => s.text); // $w of all 800 fields
record.findDataFields('AVE').length > 0; // local tags work like numeric tags
record.findDataFields('245', { ind1: '1' }); // optional indicator filter

// all subfields of a field, joined
const title = record
  .findDataFields('245')
  .flatMap((field) => field.subFields.map((s) => s.text))
  .join(' ');
console.log(title);
```

### Edit a record

The model is mutable. `toXml()` writes MARCXML and escapes `& < > "` exactly once.

```ts
import { parseMarcRecord } from 'alma-sru-client';

declare const xml: string;
const record = parseMarcRecord(xml);

record.getControlField('005')?.remove();
for (const field of record.findDataFields('035')) {
  field.remove();
}
for (const sub of record.findSubFields('990', 'b')) {
  if (sub.text === 'iCapture') {
    sub.parent?.remove(); // remove the whole 990 field
  }
}
record.addDataField('857').addSubField('u', 'file.pdf');
const sub = record.findSubFields('502', 'o')[0];
if (sub) {
  sub.text = sub.text.replace(/\s+/g, ' ');
}

console.log(record.toXml({ pretty: true }));
```

### Write records to XML files

```ts
import { SruClientBuilder, SruQueryBuilder } from 'alma-sru-client';
import { Idx } from 'alma-sru-client/idx';
import { saveEachRecord, saveSingleFile } from 'alma-sru-client/node';

const client = SruClientBuilder.create('https://your-domain.alma.exlibrisgroup.com/view/sru/YOUR-INST');
const query = SruQueryBuilder.create(Idx.mainPubDate.lessThan('1800')).build();

// one file, streamed: <records><record>…</record>…</records>
await saveSingleFile(client.query(query).getAllRecords(), 'out/all.xml');

// one file per record: out/records/<001>.xml
await saveEachRecord(client.query(query).getAllRecords(), 'out/records');
```

`saveSingleFile` creates missing directories and can be called repeatedly (for example once per group of records). Both accept arrays, other iterables and async iterables.

### Read and write Excel files

```ts
import { SruClientBuilder, SruQueryBuilder } from 'alma-sru-client';
import { ExcelInputHelper, ExcelOutputHelper } from 'alma-sru-client/excel';
import { Idx } from 'alma-sru-client/idx';

const client = SruClientBuilder.create('https://your-domain.alma.exlibrisgroup.com/view/sru/YOUR-INST');

const input = new ExcelInputHelper('in.xlsx');
const all = await input.loadColumn('a'); // one entry per row, '' for empty cells; column letters are case-insensitive
const ids = await input.loadNumbersColumn('B'); // only digits (MMS IDs)
const hello = await input.loadColumnWithFilter('C', (text) => text === 'Hello');

const rows: string[][] = [];
for (const id of ids) {
  const record = await client.query(SruQueryBuilder.create(Idx.mmsId.equalTo(id)).build()).getSingleRecord();
  const title = record?.findSubFields('245', 'a')[0]?.text ?? '';
  rows.push([id, title]);
}

const output = new ExcelOutputHelper('out.xlsx');
await output.writeRows(rows);

// or: the key in column A (bold), the values from column B on
await output.writeRowsWithLead(new Map([['991000000000000101', ['a', 'b']]]));
console.log(all.length, hello.length);
```

Notes:

- `loadColumn` returns **one entry per row up to the last used row**; an empty or missing cell is `''`. Two columns therefore stay aligned by index. The filtered variants drop non-matching entries.
- Only the first sheet is read. The output sheet is called `Sheet 1`. All values are written as text.
- **Store IDs as text in Excel.** A number cell too large for Excel to store exactly (an 18-digit MMS ID is) has already lost its last digits; the library warns when it reads such a cell.
- The same helpers exist as functions for small scripts: `readMmsIdsFromExcel(path, column)`, `getRecordByMmsId(client, id)`, `writeResultsToExcel(path, rowsOrMap)`.

### Many requests at once

```ts
import { mapConcurrent, SruClientBuilder, SruQueryBuilder } from 'alma-sru-client';
import { Idx } from 'alma-sru-client/idx';

const client = SruClientBuilder.create('https://your-domain.alma.exlibrisgroup.com/view/sru/YOUR-INST');
const ids = ['991000000000000101', '991000000000000102'];

const titles = await mapConcurrent(ids, 4, async (id, _index, signal) => {
  const query = SruQueryBuilder.create(Idx.mmsId.equalTo(id)).build();
  const record = await client.query(query).getSingleRecord({ signal });
  return record?.findSubFields('245', 'a')[0]?.text;
});
console.log(titles); // results in input order
```

At most 4 requests run at the same time. On the first error no new work starts, and the `signal` passed to your function is aborted so running requests can stop.

## Errors, retry, timeout, cancel

- A non-2xx answer throws `SruHttpError` (`status`, `url`, `body`). Nothing is silently truncated: if a page fails while iterating, the iteration throws.
- Alma answers invalid queries with HTTP 200 and a diagnostic. The client throws `SruDiagnosticError` (`diagnostics`, `url`) instead of returning "0 hits".
- Network errors, timeouts, 429 and 5xx are retried (default: 3 retries with exponential backoff, `Retry-After` respected). Every attempt has its own timeout (default 30 s).
- Every call takes `{ signal }` to cancel it:

```ts
import { SruClientBuilder, silentLogger } from 'alma-sru-client';

const client = SruClientBuilder.create('https://your-domain.alma.exlibrisgroup.com/view/sru/YOUR-INST', {
  timeoutMs: 10_000, // per attempt
  retries: 0, // switch retrying off
  logger: silentLogger, // default: console
});

const controller = new AbortController();
setTimeout(() => controller.abort(), 60_000);
const hits = await client.query('alma.title all "tree"').getNumberOfRecords({ signal: controller.signal });
console.log(hits);
```

`client.query(...)` also takes a plain CQL string.

### Result sets larger than 10 000 records

Alma never returns records beyond position 10 000 of a result set (`startRecord + maximumRecords - 1 ≤ 10 000`). Instead of silently stopping at 10 000, `getAllRecords()` / `getAllPages()` **throw `SruPagingLimitError`** before the first record if the result set is larger. Options:

1. **Split the query** so that every part has at most 10 000 hits, for example by publication year (use any index that suits your data):

```ts
import { SruClientBuilder, SruQueryBuilder, type MarcRecord } from 'alma-sru-client';
import { Idx } from 'alma-sru-client/idx';

const client = SruClientBuilder.create('https://your-domain.alma.exlibrisgroup.com/view/sru/YOUR-INST');

async function* byYearRange(from: number, to: number): AsyncGenerator<MarcRecord> {
  const query = SruQueryBuilder.create(Idx.mainPubDate.greaterThanOrEqual(String(from)))
    .and(Idx.mainPubDate.lessThanOrEqual(String(to)))
    .build();
  const hits = await client.query(query).getNumberOfRecords();
  if (hits <= 10_000 || from === to) {
    // a single year with more than 10 000 hits needs another index to split on
    yield* client.query(query).getAllRecords();
    return;
  }
  const middle = Math.floor((from + to) / 2);
  yield* byYearRange(from, middle);
  yield* byYearRange(middle + 1, to);
}

for await (const record of byYearRange(1500, 2026)) {
  console.log(record.getControlField('001')?.text);
}
```

2. **Accept the first 10 000**: `getAllRecords({ allowPartial: true })` logs a warning and stops at position 10 000.

## Indexes

### HSG indexes (default)

`alma-sru-client/idx` contains the index list of the HSG Institution Zone (`41SLSP_HSG`), generated from its explain response and committed to the repository. The list is not tied to a base URL: the same `Idx` works against the IZ and the Network Zone (`https://eu03.alma.exlibrisgroup.com/view/sru/41SLSP_NETWORK`) as long as the index exists there.

### An index that is not in the list

```ts
import { customIndex, SruQueryBuilder } from 'alma-sru-client';

const index = customIndex('alma', 'some_new_index', { sortable: true });
const query = SruQueryBuilder.create(index.containsWords('x')).build();
```

### Generate the list for your institution

```sh
npx alma-sru-generate \
  --url https://your-domain.alma.exlibrisgroup.com/view/sru/YOUR-INST \
  --out src/idx.ts
```

Then `import { Idx } from './idx.ts'`. Options: `--from <explain.xml>` instead of `--url` (offline), `--import-from <module>` (default `alma-sru-client`). The output is deterministic: the same explain response always gives the same file.

Index names follow the Java library (`other_system_number_active_035` → `otherSystemNumberActive_035`). Reserved words get a safe export name: the index `interface` is `Idx.interface`, or `interface_` as a named import.

## Using the library from the Java library

Differences and the porting recipe (`Idx.title()` → `Idx.title`, `Optional` → `undefined`, `Stream` → `AsyncGenerator`, …) are in [CHANGELOG.md](CHANGELOG.md).

## Development

[DEV.md](DEV.md): setup, commands, regenerating the index list, release, local co-development with `npm link`.

## License

[MIT](LICENSE)
