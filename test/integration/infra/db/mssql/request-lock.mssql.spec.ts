import { Knex } from 'knex';

import { RequestLockRepository } from '@/infra/db/mssql/request-guard';
import { startEphemeralMssql } from '@/test/util/ephemeral-mssql';

describe('RequestLockRepository on SQL Server', () => {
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

  it('refuses a held resource without waiting and frees it on release', async () => {
    const repository = new RequestLockRepository(() => db);

    const held = await repository.tryLock('request:order:1');

    expect(held).toBeDefined();
    await expect(
      repository.tryLock('request:order:1')
    ).resolves.toBeUndefined();

    await held!.release();
    await held!.release();

    const again = await repository.tryLock('request:order:1');
    expect(again).toBeDefined();
    await again!.release();
  });
});
