import { Knex } from 'knex';

import { makeCustomKnex } from '@/infra/db/mssql/util/knex/factory';
import { startEphemeralMssql } from '@/test/util/ephemeral-mssql';

describe('noLock on SQL Server', () => {
  let server: Awaited<ReturnType<typeof startEphemeralMssql>>;
  let db: Knex;

  beforeAll(async () => {
    server = await startEphemeralMssql();
    db = server.connect({ factory: makeCustomKnex() });
    await db.raw('CREATE TABLE a (id INT); CREATE TABLE b (id INT)');
    await db.raw('INSERT INTO a VALUES (1); INSERT INTO b VALUES (1)');
  });

  afterAll(async () => {
    await db?.destroy();
    await server?.stop();
  });

  it('runs a joined query hinted before and after noLock, even called twice', async () => {
    const rows = await db('a')
      .innerJoin('b', 'b.id', 'a.id')
      .noLock()
      .leftJoin('b as c', 'c.id', 'a.id')
      .noLock()
      .select('a.id');

    expect(rows).toEqual([{ id: 1 }]);
  });
});
