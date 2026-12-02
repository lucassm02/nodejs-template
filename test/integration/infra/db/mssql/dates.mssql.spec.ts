import { Knex } from 'knex';

import { makeCustomKnex } from '@/infra/db/mssql/util/knex/factory';
import { startEphemeralMssql } from '@/test/util/ephemeral-mssql';

describe('Dates written through the custom knex', () => {
  let server: Awaited<ReturnType<typeof startEphemeralMssql>>;
  let db: Knex;

  beforeAll(async () => {
    server = await startEphemeralMssql();
    db = server.connect({ factory: makeCustomKnex() });
    await db.raw(
      'CREATE TABLE dated (id INT, precise DATETIME2(3), legacy DATETIME, short SMALLDATETIME)'
    );
  });

  afterAll(async () => {
    await db?.destroy();
    await server?.stop();
  });

  const stored = async (id: number) => {
    const [row] = await db.raw(
      `SELECT CONVERT(VARCHAR(30), precise, 121) AS precise,
              CONVERT(VARCHAR(30), legacy, 121) AS legacy,
              CONVERT(VARCHAR(30), short, 121) AS short
         FROM dated WHERE id = ?`,
      [id]
    );
    return row;
  };

  const date = new Date(2026, 0, 2, 3, 4, 5, 120);
  const row = (id: number) => ({
    id,
    precise: date,
    legacy: date,
    short: date
  });

  it('keeps the milliseconds on insert', async () => {
    await db('dated').insert(row(1));

    await expect(stored(1)).resolves.toEqual({
      precise: '2026-01-02 03:04:05.120',
      legacy: '2026-01-02 03:04:05.120',
      short: '2026-01-02 03:04:00.000'
    });
  });

  it('keeps the milliseconds on update inside a transaction', async () => {
    await db('dated').insert({ id: 2 });

    await db.transaction(async (trx) => {
      await trx('dated').where('id', 2).update({ precise: date });
    });

    await expect(stored(2)).resolves.toMatchObject({
      precise: '2026-01-02 03:04:05.120'
    });
  });
});
