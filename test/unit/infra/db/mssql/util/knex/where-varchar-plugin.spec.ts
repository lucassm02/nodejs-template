import { knex } from 'knex';

import { CustomKnex } from '@/infra/db/mssql/util/knex/custom-knex';

// A single instance: the plugins register QueryBuilder methods when it is built
// and reject a second registration. whereVarchar lives on the QueryBuilder
// prototype, so a plain knex of another driver gets it too.
const connection = CustomKnex.getInstance().getKnex()({ client: 'mssql' });
const sqlite = knex({ client: 'sqlite3', useNullAsDefault: true });

describe('whereVarcharPlugin', () => {
  afterAll(async () => {
    await sqlite.destroy();
  });

  it('compares the column with the parameter cast to VARCHAR on MSSQL', () => {
    const { sql, bindings } = connection('a')
      .whereVarchar('a.code', 'p-1')
      .toSQL()
      .toNative();

    expect(sql).toBe(
      'select * from [a] where [a].[code] = CAST(@p0 AS VARCHAR(8000))'
    );
    expect(bindings).toEqual(['p-1']);
  });

  it('works inside an update', () => {
    const sql = connection('a')
      .update({ code: 'new' })
      .where('id', 1)
      .whereVarchar('code', 'old')
      .toQuery();

    expect(sql).toContain(
      "where [id] = 1 and [code] = CAST('old' AS VARCHAR(8000))"
    );
  });

  it('falls back to a plain where for a null value', () => {
    const sql = connection('a').whereVarchar('code', null).toQuery();

    expect(sql).toBe('select * from [a] where [code] is null');
  });

  it('falls back to a plain where outside MSSQL', () => {
    const { sql, bindings } = sqlite('a').whereVarchar('code', 'p-1').toSQL();

    expect(sql).toBe('select * from `a` where `code` = ?');
    expect(bindings).toEqual(['p-1']);
  });
});
