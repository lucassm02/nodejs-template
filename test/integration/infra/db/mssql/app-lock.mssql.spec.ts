import { Knex } from 'knex';

import { acquireTransactionLock } from '@/infra/db/mssql/util/transaction';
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
});
