import { describe, expect, it } from 'vitest';
import { drugSearchPattern, escapeLikePattern } from '../../src/recalls/queries.js';

describe('escapeLikePattern', () => {
  it('escapes LIKE wildcards and backslashes', () => {
    expect(escapeLikePattern('100%')).toBe('100\\%');
    expect(escapeLikePattern('a_b')).toBe('a\\_b');
    expect(escapeLikePattern('a\\b')).toBe('a\\\\b');
  });

  it('leaves single quotes untouched because queries are parameterised', () => {
    expect(escapeLikePattern("O'Brien")).toBe("O'Brien");
  });
});

describe('drugSearchPattern', () => {
  it('trims, lowercases, collapses internal spaces and wraps the term in wildcards', () => {
    expect(drugSearchPattern('  Advil ')).toBe('%advil%');
    expect(drugSearchPattern('  Novo   Nordisk\tInc ')).toBe('%novo nordisk inc%');
  });

  it('keeps escaped wildcards literal inside the pattern', () => {
    expect(drugSearchPattern('%_')).toBe('%\\%\\_%');
  });
});
