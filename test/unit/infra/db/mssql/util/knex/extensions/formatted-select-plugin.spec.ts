import { Knex } from 'knex';

import { makeCustomKnex } from '@/infra/db/mssql/util/knex/factory';

const SCHEMA = { id: 'id', owner: { name: 'name' } };
const NESTED = { id: 1, owner: { name: 'Ada' } };

describe('formattedSelect', () => {
  let db: Knex;

  beforeAll(async () => {
    db = makeCustomKnex()({
      client: 'sqlite3+',
      connection: ':memory:',
      useNullAsDefault: true
    });
    await db.raw('create table item (id integer, name text)');
    await db('item').insert({ id: 1, name: 'Ada' });
  });

  afterAll(async () => {
    await db.destroy();
  });

  const query = (connection: Knex) =>
    connection('item').formattedSelect(SCHEMA).where('id', 1);

  it('nests the columns of a query', async () => {
    await expect(query(db)).resolves.toEqual([NESTED]);
  });

  it('nests the columns of a first() query', async () => {
    await expect(query(db).first()).resolves.toEqual(NESTED);
  });

  it('nests the columns inside a transaction callback', async () => {
    await expect(db.transaction(async (trx) => query(trx))).resolves.toEqual([
      NESTED
    ]);
  });

  it('nests the columns inside a manual transaction', async () => {
    const trx = await db.transaction();

    const rows = await query(trx);
    await trx.commit();

    expect(rows).toEqual([NESTED]);
  });

  it('nests the columns of a query that does not start with a table', async () => {
    await expect(
      db.queryBuilder().formattedSelect(SCHEMA).from('item')
    ).resolves.toEqual([NESTED]);
  });

  it('keeps a postProcessResponse given in the configuration', async () => {
    const postProcessResponse = jest.fn((result) => result);
    const configured = makeCustomKnex()({
      client: 'sqlite3+',
      connection: ':memory:',
      useNullAsDefault: true,
      postProcessResponse
    });

    const rows = await configured.raw('select 1 as "a.#@KNEX@#.b"');
    await configured.destroy();

    expect(rows).toEqual([{ a: { b: 1 } }]);
    expect(postProcessResponse).toHaveBeenCalled();
  });
});
