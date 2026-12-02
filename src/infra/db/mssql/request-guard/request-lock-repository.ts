import knexFactory, { Knex } from 'knex';

import { TryRequestLockRepository } from '@/data/protocols/db/request-guard';
import { sqlConnection } from '@/infra/db/mssql/util/connection';
import {
  APP_LOCK_TIMEOUT,
  AppLockError,
  acquireTransactionLock
} from '@/infra/db/mssql/util/transaction';
import { REQUEST_LOCK } from '@/util/constants';

let pool: Knex | undefined;

// Each lock holds a connection while the request is served. In a pool of their
// own, locked requests can never exhaust the connections of the rest of the
// application. Same server and database, plain knex since the lock only runs
// raw SQL. Outside SQL Server (tests), it falls back to the main connection.
export const requestLockPool = (): Knex => {
  if (pool) return pool;

  const config = (<Partial<Knex>>(<unknown>sqlConnection)).client?.config as
    | Knex.Config
    | undefined;

  if (!config || config.client !== 'mssql') return sqlConnection;

  pool = knexFactory({
    ...config,
    pool: { min: 0, max: REQUEST_LOCK.POOL_MAX },
    acquireConnectionTimeout: REQUEST_LOCK.ACQUIRE_CONNECTION_TIMEOUT_MS
  });

  return pool;
};

export const closeRequestLockPool = async () => {
  const current = pool;
  pool = undefined;
  await current?.destroy();
};

// The lock belongs to a transaction opened only for it (nothing is written):
// releasing it is ending the transaction. If the process dies, the connection
// drops with it and SQL Server frees the lock.
export class RequestLockRepository implements TryRequestLockRepository {
  constructor(private readonly database: () => Knex = requestLockPool) {}

  async tryLock(resource: string): TryRequestLockRepository.Result {
    const transaction = await this.database().transaction();
    const end = () =>
      Promise.resolve(transaction.rollback()).then(
        () => undefined,
        () => undefined
      );

    try {
      await acquireTransactionLock(transaction, resource, { timeoutMs: 0 });
    } catch (error) {
      await end();
      if (error instanceof AppLockError && error.status === APP_LOCK_TIMEOUT) {
        return undefined;
      }
      throw error;
    }

    let released: Promise<void> | undefined;

    return {
      release: () => {
        released ??= end();
        return released;
      }
    };
  }
}
