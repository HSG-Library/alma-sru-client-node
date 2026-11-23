import type { MarcRecord } from '../../src/index.ts';

export interface RecordSnapshot {
  leader: string | undefined;
  controlFields: [tag: string, text: string][];
  dataFields: { tag: string; ind1: string; ind2: string; subFields: [code: string, text: string][] }[];
}

/** Plain-data view of a record for deep-equal comparisons. */
export function snapshot(record: MarcRecord): RecordSnapshot {
  return {
    leader: record.leader,
    controlFields: record.controlFields.map((f) => [f.tag, f.text]),
    dataFields: record.dataFields.map((f) => ({
      tag: f.tag,
      ind1: f.ind1,
      ind2: f.ind2,
      subFields: f.subFields.map((s) => [s.code, s.text]),
    })),
  };
}
