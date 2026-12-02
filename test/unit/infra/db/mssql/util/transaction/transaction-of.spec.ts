import { Knex } from 'knex';

import { transactionOf } from '@/infra/db/mssql/util/transaction';
import { makeCustomKnex } from '@/infra/db/mssql/util/knex/factory';

describe('transactionOf', () => {
  let db: Knex;

  beforeAll(() => {
    db = makeCustomKnex()({
      client: 'sqlite3+',
      connection: ':memory:',
      useNullAsDefault: true
    });
  });

  afterAll(async () => {
    await db.destroy();
  });

  it('returns the transaction', async () => {
    await db.transaction(async (trx) => {
      expect(transactionOf(trx)).toBe(trx);
    });
  });

  it('refuses the pool connection', () => {
    expect(() => transactionOf(db)).toThrow('CONNECTION_NOT_TRANSACTIONAL');
  });

  it('refuses a missing connection', () => {
    expect(() => transactionOf(undefined as unknown as Knex)).toThrow(
      'CONNECTION_NOT_TRANSACTIONAL'
    );
  });
});
