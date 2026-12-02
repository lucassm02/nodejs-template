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

  const deadlock = Object.assign(new Error('victim'), { number: 1205 });

  it('does not retry a deadlock unless asked to', async () => {
    const work = jest.fn().mockRejectedValue(deadlock);

    await expect(runInTransaction(db, work)).rejects.toBe(deadlock);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it('runs a deadlock victim again, up to the limit', async () => {
    const work = jest.fn().mockRejectedValue(deadlock);

    await expect(
      runInTransaction(db, work, { deadlockRetries: 2 })
    ).rejects.toBe(deadlock);
    expect(work).toHaveBeenCalledTimes(3);
  });

  it('returns the result of a retry that succeeds', async () => {
    const work = jest
      .fn()
      .mockRejectedValueOnce(deadlock)
      .mockResolvedValue('done');

    await expect(
      runInTransaction(db, work, { deadlockRetries: 2 })
    ).resolves.toBe('done');
  });

  it('does not retry other errors', async () => {
    const work = jest.fn().mockRejectedValue(new Error('WORK_FAILED'));

    await expect(
      runInTransaction(db, work, { deadlockRetries: 2 })
    ).rejects.toThrow('WORK_FAILED');
    expect(work).toHaveBeenCalledTimes(1);
  });
});
