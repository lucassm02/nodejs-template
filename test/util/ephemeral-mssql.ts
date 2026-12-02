import { execFileSync } from 'child_process';
import { randomBytes } from 'crypto';
import knex, { Knex } from 'knex';

// A real SQL Server for what SQLite cannot show: parameter types and implicit
// conversions, table hints, application locks, DATETIME precision. Without
// TEST_MSSQL_HOST/PORT/PASSWORD it starts and removes a throwaway container.
const IMAGE =
  process.env.TEST_MSSQL_IMAGE ?? 'mcr.microsoft.com/mssql/server:2022-latest';
const STARTUP_TIMEOUT_MS = 150_000;
const LOGIN_TIMEOUT_MS = 60_000;
const RETRY_DELAY_MS = 2_000;
const DATABASE = 'TemplateTest';

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

type ConnectOptions = {
  database?: string;
  max?: number;
  // Passed to the driver next to the defaults (e.g. mapBinding).
  options?: Record<string, unknown>;
  factory?: typeof knex;
};

function startContainer(password: string) {
  const name = `template-test-mssql-${randomBytes(4).toString('hex')}`;

  execFileSync('docker', [
    'run',
    '-d',
    '--rm',
    '--name',
    name,
    '-e',
    'ACCEPT_EULA=Y',
    '-e',
    `MSSQL_SA_PASSWORD=${password}`,
    '-p',
    '127.0.0.1::1433',
    IMAGE
  ]);

  const port = Number(
    execFileSync('docker', ['port', name, '1433/tcp'])
      .toString()
      .trim()
      .split('\n')[0]
      .split(':')
      .pop()
  );

  return { name, port };
}

// Connecting while the server is still starting makes it drop the connection
// later and the driver emits an unhandled error: wait for the readiness log.
async function waitForReadiness(container: string) {
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;

  while (
    !execFileSync('docker', ['logs', container], { stdio: 'pipe' })
      .toString()
      .includes('ready for client connections')
  ) {
    if (Date.now() > deadline) throw new Error('SQL Server did not start');
    // eslint-disable-next-line no-await-in-loop
    await sleep(RETRY_DELAY_MS);
  }
}

export async function startEphemeralMssql() {
  let host = process.env.TEST_MSSQL_HOST;
  let port = Number(process.env.TEST_MSSQL_PORT);
  let password = process.env.TEST_MSSQL_PASSWORD;
  let container: string | null = null;

  const stop = async () => {
    if (!container) return;
    try {
      execFileSync('docker', ['rm', '-f', container]);
    } catch {
      // already removed
    }
  };

  const connect = ({
    database = DATABASE,
    max = 1,
    options = {},
    factory = knex
  }: ConnectOptions = {}): Knex =>
    factory({
      client: 'mssql',
      pool: { min: 0, max },
      connection: {
        server: host,
        port,
        user: 'sa',
        password,
        database,
        // Throwaway container on 127.0.0.1 with a self-signed certificate.
        options: { encrypt: false, trustServerCertificate: true, ...options }
      } as Knex.MsSqlConnectionConfig
    });

  try {
    if (!host || !port || !password) {
      password = `Aa1!${randomBytes(12).toString('hex')}`;
      const started = startContainer(password);
      container = started.name;
      host = '127.0.0.1';
      port = started.port;
      await waitForReadiness(container);
    }

    // Right after readiness the server may still refuse the first sa login.
    const deadline = Date.now() + LOGIN_TIMEOUT_MS;

    for (;;) {
      const admin = connect({ database: 'master' });
      try {
        // eslint-disable-next-line no-await-in-loop
        await admin.raw(
          `IF DB_ID('${DATABASE}') IS NULL CREATE DATABASE ${DATABASE}`
        );
        break;
      } catch (error) {
        if (Date.now() > deadline) throw error;
        // eslint-disable-next-line no-await-in-loop
        await sleep(RETRY_DELAY_MS);
      } finally {
        // eslint-disable-next-line no-await-in-loop
        await admin.destroy().catch(() => undefined);
      }
    }
  } catch (error) {
    await stop();
    throw error;
  }

  return { connect, stop, database: DATABASE };
}
