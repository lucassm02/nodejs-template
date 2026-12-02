import { Knex } from 'knex';

import {
  acquireTransactionLock,
  runInTransaction
} from '@/infra/db/mssql/util/transaction';
import { startEphemeralMssql } from '@/test/util/ephemeral-mssql';

describe('Application locks on SQL Server', () => {
  let server: Awaited<ReturnType<typeof startEphemeralMssql>>;
  let db: Knex;

  beforeAll(async () => {
    server = await startEphemeralMssql();
    db = server.connect({ max: 4 });
  });

  afterAll(async () => {
    await db?.destroy();
    await server?.stop();
  });

  it('makes a second holder of the same resource wait out its timeout', async () => {
    const first = await db.transaction();
    const second = await db.transaction();

    await acquireTransactionLock(first, 'order:1');

    await expect(
      acquireTransactionLock(second, 'order:1', { timeoutMs: 200 })
    ).rejects.toMatchObject({ status: -1 });
    await expect(
      acquireTransactionLock(second, 'order:2', { timeoutMs: 200 })
    ).resolves.toBeUndefined();

    await first.rollback();
    await expect(
      acquireTransactionLock(second, 'order:1', { timeoutMs: 200 })
    ).resolves.toBeUndefined();
    await second.rollback();
  });

  it('retries the transaction chosen as a deadlock victim', async () => {
    let attempts = 0;
    let arrived = 0;
    let release!: () => void;
    const bothHoldTheFirstLock = new Promise<void>((resolve) => {
      release = resolve;
    });

    const lockBoth = (first: string, second: string) =>
      runInTransaction(
        db,
        async (trx) => {
          attempts += 1;
          await acquireTransactionLock(trx, first);
          arrived += 1;
          if (arrived === 2) release();
          await bothHoldTheFirstLock;
          await acquireTransactionLock(trx, second);
          return 'done';
        },
        { deadlockRetries: 3 }
      );

    await expect(
      Promise.all([lockBoth('a', 'b'), lockBoth('b', 'a')])
    ).resolves.toEqual(['done', 'done']);
    expect(attempts).toBeGreaterThan(2);
  });
});
