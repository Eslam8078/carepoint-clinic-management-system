import { describe, expect, it } from 'vitest';
import { serializeCsv } from './exportCsv';

describe('CSV export serialization', () => {
  it('quotes every field and preserves commas, quotes, newlines and Unicode', () => {
    const csv = serializeCsv(
      ['Name', 'Note'],
      [['مريض', 'Said "hello", then left'], ['Line', 'first\nsecond']],
    );
    expect(csv).toBe([
      '"Name","Note"',
      '"مريض","Said ""hello"", then left"',
      '"Line","first\nsecond"',
    ].join('\r\n'));
  });

  it('neutralizes spreadsheet formula prefixes after leading whitespace', () => {
    const csv = serializeCsv(['Value'], [['=1+1'], ['  +SUM(A1:A2)'], ['-cmd'], ['@value']]);
    expect(csv).toBe([
      '"Value"',
      '"\'=1+1"',
      '"\'  +SUM(A1:A2)"',
      '"\'-cmd"',
      '"\'@value"',
    ].join('\r\n'));
  });

  it('serializes nullish values as empty cells', () => {
    expect(serializeCsv(['A', 'B', 'C'], [[null, undefined, 0]])).toBe('"A","B","C"\r\n"","","0"');
  });
});
