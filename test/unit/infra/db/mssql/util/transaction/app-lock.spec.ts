import { Knex } from 'knex';

import {
  AppLockError,
  acquireTransactionLock,
  makeLockResource
} from '@/infra/db/mssql/util/transaction';

const makeTransaction = (status: number) => {
  const raw = jest.fn().mockResolvedValue([{ status }]);
  return { raw, isTransaction: true } as unknown as Knex & { raw: jest.Mock };
};

describe('acquireTransactionLock', () => {
  it('asks for an exclusive lock owned by the transaction', async () => {
    const transaction = makeTransaction(0);

    await acquireTransactionLock(transaction, 'order:1', { timeoutMs: 10 });

    const [sql, bindings] = transaction.raw.mock.calls[0];
    expect(sql).toContain("@LockOwner = 'Transaction', @LockTimeout = 10");
    expect(bindings).toEqual(['order:1']);
  });

  it.each([-1, -3, -999])('throws on status %p', async (status) => {
    await expect(
      acquireTransactionLock(makeTransaction(status), 'order:1')
    ).rejects.toThrow(AppLockError);
  });

  it.each([-1, 15_001, 1.5])('refuses a timeout of %p', async (timeoutMs) => {
    await expect(
      acquireTransactionLock(makeTransaction(0), 'order:1', { timeoutMs })
    ).rejects.toThrow('INVALID_LOCK_TIMEOUT');
  });

  it('refuses a connection that is not a transaction', async () => {
    await expect(acquireTransactionLock({} as Knex, 'order:1')).rejects.toThrow(
      'CONNECTION_NOT_TRANSACTIONAL'
    );
  });
});

describe('makeLockResource', () => {
  it('stays under 255 characters for long identities', () => {
    const resource = makeLockResource('order', ['x'.repeat(1000)]);

    expect(resource.length).toBeLessThanOrEqual(255);
  });

  it('is stable and distinct per identity', () => {
    expect(makeLockResource('order', [1, 'a'])).toBe(
      makeLockResource('order', [1, 'a'])
    );
    expect(makeLockResource('order', [1, 'a'])).not.toBe(
      makeLockResource('order', [1, 'b'])
    );
  });
});
