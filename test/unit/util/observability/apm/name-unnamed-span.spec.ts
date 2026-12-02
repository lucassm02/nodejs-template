import { nameUnnamedSpan } from '@/util/observability/apm/elastic-apm';

describe('nameUnnamedSpan', () => {
  it('keeps a span that already has a name', () => {
    const span = { name: 'SELECT item', subtype: 'mssql' };

    expect(nameUnnamedSpan(span)).toBe(span);
  });

  it.each(['', '   ', undefined])(
    'names a span with name %p from its subtype and action',
    (name) => {
      expect(
        nameUnnamedSpan({ name, type: 'db', subtype: 'mssql', action: 'query' })
      ).toMatchObject({ name: 'mssql query' });
    }
  );

  it('still names a span without subtype and action', () => {
    expect(nameUnnamedSpan({})).toMatchObject({ name: 'span span' });
  });
});
