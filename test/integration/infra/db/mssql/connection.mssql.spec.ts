import { Knex } from 'knex';

import { startEphemeralMssql } from '@/test/util/ephemeral-mssql';

describe('SQL Server connection', () => {
  let server: Awaited<ReturnType<typeof startEphemeralMssql>>;
  let db: Knex;

  beforeAll(async () => {
    server = await startEphemeralMssql();
    db = server.connect();
  });

  afterAll(async () => {
    await db?.destroy();
    await server?.stop();
  });

  it('opens the session in the requested database', async () => {
    const [row] = await db.raw('SELECT DB_NAME() AS name');

    expect(row.name).toBe(server.database);
  });
});
