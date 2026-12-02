import { Knex } from 'knex';

import { APP_LOCK_DEADLOCK, AppLockError } from './app-lock';

const SQL_SERVER_DEADLOCK = 1205;

export const isDeadlock = (error: unknown) => {
  if (error instanceof AppLockError) return error.status === APP_LOCK_DEADLOCK;

  const failure = error as { number?: number; message?: string } | undefined;

  return (
    failure?.number === SQL_SERVER_DEADLOCK ||
    /was deadlocked on .* resources/i.test(String(failure?.message))
  );
};

type Options = {
  // How many times the whole transaction runs again after being chosen as a
  // deadlock victim. Only use it when the work has no effect outside the
  // database (HTTP calls, messages), which a rollback cannot undo.
  deadlockRetries?: number;
};

async function runOnce<Result>(
  connection: Knex,
  work: (transaction: Knex.Transaction) => Promise<Result>
): Promise<Result> {
  const transaction = await connection.transaction();

  try {
    const result = await work(transaction);
    await transaction.commit();
    return result;
  } catch (error) {
    await Promise.resolve(transaction.rollback()).catch(() => undefined);
    throw error;
  }
}

// Commits when the work resolves and rolls back when it throws. The server may
// already have ended the transaction (deadlock victim, XACT_ABORT, a dropped
// connection): a failing rollback must not replace the error that caused it.
export async function runInTransaction<Result>(
  connection: Knex,
  work: (transaction: Knex.Transaction) => Promise<Result>,
  { deadlockRetries = 0 }: Options = {}
): Promise<Result> {
  for (let retry = 0; ; retry += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      return await runOnce(connection, work);
    } catch (error) {
      // The victim was rolled back as a whole, so running it again is safe.
      if (retry >= deadlockRetries || !isDeadlock(error)) throw error;
    }
  }
}
