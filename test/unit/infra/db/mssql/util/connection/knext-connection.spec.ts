import { getConfig } from '@/infra/db/mssql/util';
import { DB } from '@/util';

describe('KNEX connection config', () => {
  it('returns default config when DB CONFIG is not test', () => {
    DB.CONFIG = 'production';

    const config = getConfig();

    const values = Object.keys(config.connection);
    const expectedValues = [
      'host',
      'port',
      'user',
      'password',
      'requestTimeout',
      'options'
    ];

    expect(values).toEqual(expectedValues);
    expect(config.client).toBeTruthy();
  });

  // Without a database the session opens in the login default one, and SQL
  // Server compiles every query with that database compatibility level. The
  // config is built when the module loads, so each case loads it again.
  const connectionFor = (value?: string) => {
    let config: Record<string, unknown> = {};

    if (value === undefined) delete process.env.DB_DATABASE;
    else process.env.DB_DATABASE = value;
    jest.isolateModules(() => {
      /* eslint-disable global-require, @typescript-eslint/no-require-imports */
      const connection = require('@/infra/db/mssql/util/connection');
      const { DB: isolated } = require('@/util/constants');
      isolated.CONFIG = 'production';
      config = connection.getConfig().connection;
    });
    delete process.env.DB_DATABASE;

    return config;
  };

  it('opens the session in DB_DATABASE when it is set', () => {
    expect(connectionFor('Sales').database).toBe('Sales');
  });

  it.each([
    ['empty', ''],
    ['absent', undefined]
  ])('leaves database out of the config when DB_DATABASE is %s', (_, value) => {
    expect(connectionFor(value)).not.toHaveProperty('database');
  });

  it('returns test config when DB CONFIG is test', () => {
    DB.CONFIG = 'test';
    const config = getConfig();

    const expected = ':memory:';
    expect(config.connection).toEqual(expected);
    expect(config.client).toBeTruthy();
  });
});
