import { Knex } from 'knex';

import { runInTransaction } from '@/infra/db/mssql/util/transaction';
import { makeCustomKnex } from '@/infra/db/mssql/util/knex/factory';

describe('runInTransaction', () => {
  let db: Knex;

  beforeAll(async () => {
    db = makeCustomKnex()({
      client: 'sqlite3+',
      connection: ':memory:',
      useNullAsDefault: true
    });
    await db.raw('create table item (id integer)');
  });

  beforeEach(async () => {
    await db('item').delete();
  });

  afterAll(async () => {
    await db.destroy();
  });

  it('commits and returns the result of the work', async () => {
    const result = await runInTransaction(db, async (trx) => {
      await trx('item').insert({ id: 1 });
      return 'done';
    });

    expect(result).toBe('done');
    await expect(db('item')).resolves.toHaveLength(1);
  });

  it('rolls back and throws the error of the work', async () => {
    await expect(
      runInTransaction(db, async (trx) => {
        await trx('item').insert({ id: 1 });
        throw new Error('WORK_FAILED');
      })
    ).rejects.toThrow('WORK_FAILED');

    await expect(db('item')).resolves.toHaveLength(0);
  });

  it('keeps the original error when the rollback fails too', async () => {
    const transaction = {
      commit: jest.fn(),
      rollback: jest.fn().mockRejectedValue(new Error('ALREADY_ENDED'))
    };
    const connection = {
      transaction: jest.fn().mockResolvedValue(transaction)
    } as unknown as Knex;

    await expect(
      runInTransaction(connection, async () => {
        throw new Error('WORK_FAILED');
      })
    ).rejects.toThrow('WORK_FAILED');
    expect(transaction.rollback).toHaveBeenCalled();
  });
});
