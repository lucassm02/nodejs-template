import { Knex } from 'knex';

// Commits when the work resolves and rolls back when it throws. The server may
// already have ended the transaction (deadlock victim, XACT_ABORT, a dropped
// connection): a failing rollback must not replace the error that caused it.
export async function runInTransaction<Result>(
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
