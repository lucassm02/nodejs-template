import { readFileSync } from 'fs';
import path from 'path';
import { Knex } from 'knex';

import { DeduplicationKeyRepository } from '@/infra/db/mssql/request-guard';
import { startEphemeralMssql } from '@/test/util/ephemeral-mssql';

const SCRIPT = path.resolve(
  __dirname,
  '../../../../../script/sql/create-deduplication-key.sql'
);

describe('DeduplicationKeyRepository on SQL Server', () => {
  let server: Awaited<ReturnType<typeof startEphemeralMssql>>;
  let db: Knex;

  beforeAll(async () => {
    server = await startEphemeralMssql();
    db = server.connect({ max: 4 });
    const script = readFileSync(SCRIPT, 'utf8');
    await db.raw(script);
    await db.raw(script);
  });

  afterAll(async () => {
    await db?.destroy();
    await server?.stop();
  });

  it('accepts a key once per owner, even in parallel', async () => {
    const repository = new DeduplicationKeyRepository(db);
    const params = { ownerId: 'a', keyHash: 'f'.repeat(64), route: 'POST /x' };

    const results = await Promise.all([
      repository.insertKey(params),
      repository.insertKey(params)
    ]);

    expect(results.sort()).toEqual([false, true]);
    await expect(
      repository.insertKey({ ...params, ownerId: 'b' })
    ).resolves.toBe(true);
  });
});
