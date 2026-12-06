import { describe, expect, it } from 'vitest';
import { mapRecall } from '../../src/recalls/map.js';
import { buildRecallChanges, type ExistingRecallState } from '../../src/recalls/repository.js';
import { fixtureRecords } from '../helpers/fixtures.js';

function fixtureRow() {
  const mapped = mapRecall(fixtureRecords[0]!);
  if (!mapped.ok) {
    throw new Error('The first fixture record should map');
  }
  return mapped.row;
}

function stateFor(
  recallNumber: string,
  status: string | null,
  classification: string | null,
  terminationDate: string | null,
): [string, ExistingRecallState] {
  return [
    recallNumber,
    { recall_number: recallNumber, status, classification, termination_date: terminationDate },
  ];
}

describe('buildRecallChanges', () => {
  it('returns nothing for a recall that is not stored yet', () => {
    expect(buildRecallChanges([fixtureRow()], new Map())).toEqual([]);
  });

  it('returns nothing when the tracked fields are equal', () => {
    const row = fixtureRow();
    const existing = new Map([
      stateFor(row.recallNumber, row.status, row.classification, row.terminationDate),
    ]);

    expect(buildRecallChanges([row], existing)).toEqual([]);
  });

  it('captures each tracked field that changed', () => {
    const row = fixtureRow();
    const existing = new Map([stateFor(row.recallNumber, 'Old status', 'Old class', '2020-01-01')]);

    const changes = buildRecallChanges(
      [
        {
          ...row,
          status: 'New status',
          classification: 'New class',
          terminationDate: '2021-01-01',
        },
      ],
      existing,
    );

    expect(changes).toEqual([
      {
        recallNumber: row.recallNumber,
        statusBefore: 'Old status',
        statusAfter: 'New status',
        classificationBefore: 'Old class',
        classificationAfter: 'New class',
        terminationDateBefore: '2020-01-01',
        terminationDateAfter: '2021-01-01',
      },
    ]);
  });
});
