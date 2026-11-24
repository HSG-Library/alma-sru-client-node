// Installed-package smoke test (U27): imports every entry point exactly as a consumer would.
// Type-checked with `tsc --noEmit` (nodenext) and executed with `node`.
import {
  type MarcRecord,
  mapConcurrent,
  parseMarcRecord,
  Sort,
  SruClientBuilder,
  SruQueryBuilder,
  silentLogger,
} from 'alma-sru-client';
import { ExcelInputHelper, ExcelOutputHelper, getRecordByMmsId } from 'alma-sru-client/excel';
import { Idx, mmsId, title } from 'alma-sru-client/idx';
import { saveEachRecord, saveSingleFile } from 'alma-sru-client/node';

const query = SruQueryBuilder.create(Idx.mmsId.equalTo('991000000000000101')).or(title.containsWords('tree')).build();
if (query.cql !== 'alma.mms_id == "991000000000000101" OR alma.title all "tree"') {
  throw new Error(`unexpected CQL: ${query.cql}`);
}
const sorted = SruQueryBuilder.create(title.containsWords('x')).sort(Idx.title, Sort.ASCENDING).build();
if (!sorted.cql.includes('sortBy')) {
  throw new Error(`unexpected sorted CQL: ${sorted.cql}`);
}
if (mmsId !== Idx.mmsId) {
  throw new Error('named export and Idx entry differ');
}

const record: MarcRecord = parseMarcRecord(
  '<record><leader>00741naa a2200241 a 4500</leader><controlfield tag="001">1</controlfield></record>',
);
if (record.getLeader()?.bibliographicLevel !== 'a') {
  throw new Error('leader not parsed');
}

const client = SruClientBuilder.create('http://localhost:9/sru', { logger: silentLogger, retries: 0 });
void client;
void getRecordByMmsId;
void ExcelInputHelper;
void ExcelOutputHelper;
void saveSingleFile;
void saveEachRecord;

const doubled = await mapConcurrent([1, 2, 3], 2, (n) => n * 2);
if (doubled.join() !== '2,4,6') {
  throw new Error('mapConcurrent');
}
console.log('consumer smoke test ok');
