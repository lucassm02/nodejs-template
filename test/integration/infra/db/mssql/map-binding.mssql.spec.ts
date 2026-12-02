import { Knex } from 'knex';

import { mapBinding } from '@/infra/db/mssql/util/connection/map-binding';
import { startEphemeralMssql } from '@/test/util/ephemeral-mssql';

const PARAMETER_TYPE =
  "SELECT CAST(SQL_VARIANT_PROPERTY(CAST(? AS SQL_VARIANT), 'BaseType') AS VARCHAR(20)) AS type, ? AS value";

describe('Text parameters on SQL Server', () => {
  let server: Awaited<ReturnType<typeof startEphemeralMssql>>;
  let plain: Knex;
  let mapped: Knex;

  beforeAll(async () => {
    server = await startEphemeralMssql();
    plain = server.connect();
    mapped = server.connect({ options: { mapBinding } });
  });

  afterAll(async () => {
    await plain?.destroy();
    await mapped?.destroy();
    await server?.stop();
  });

  const typeOf = async (db: Knex, value: string) => {
    const [row] = await db.raw(PARAMETER_TYPE, [value, value]);
    return row;
  };

  it('sends text as NVARCHAR by default', async () => {
    await expect(typeOf(plain, 'PRT-123')).resolves.toMatchObject({
      type: 'nvarchar'
    });
  });

  it('sends ASCII text as VARCHAR with mapBinding', async () => {
    await expect(typeOf(mapped, 'PRT-123')).resolves.toEqual({
      type: 'varchar',
      value: 'PRT-123'
    });
  });

  it('keeps other text as NVARCHAR without losing it', async () => {
    await expect(typeOf(mapped, 'João 👍')).resolves.toEqual({
      type: 'nvarchar',
      value: 'João 👍'
    });
  });
});
