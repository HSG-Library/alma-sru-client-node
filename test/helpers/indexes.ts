import { defineIndex } from '../../src/index.ts';

// Metadata copied from test/fixtures/explain/hsg-explain.xml (set `alma`).
export const inventoryNumber = defineIndex({
  title: 'Inventory number',
  name: 'inventoryNumber',
  set: 'alma',
  sortable: false,
  emptyTerm: true,
  relations: ['all', '='],
});

export const inventoryDate = defineIndex({
  title: 'Inventory date',
  name: 'inventoryDate',
  set: 'alma',
  sortable: false,
  emptyTerm: true,
  relations: ['==', '<>', '<', '>', '=', 'all'],
});

export const mmsId = defineIndex({
  title: 'MMS ID',
  name: 'mms_id',
  set: 'alma',
  sortable: false,
  emptyTerm: false,
  relations: ['==', '>', '>=', '<', '<=', '<>', '=', 'all'],
});

export const otherSystemNumber = defineIndex({
  title: 'Other System Number',
  name: 'other_system_number',
  set: 'alma',
  sortable: false,
  emptyTerm: true,
  relations: ['all', '=', '=='],
});

export const title = defineIndex({
  title: 'Title',
  name: 'title',
  set: 'alma',
  sortable: true,
  emptyTerm: true,
  relations: ['all', '=', '=='],
});
