import { Knex } from 'knex';

// Writes and locks that must belong to a unit of work take their connection
// through here: handing them the pool connection by mistake would write outside
// the transaction, silently.
export function transactionOf(connection: Knex): Knex.Transaction {
  if ((<Knex.Transaction>connection)?.isTransaction !== true) {
    throw new Error(
      'CONNECTION_NOT_TRANSACTIONAL: this write or lock requires a transaction'
    );
  }

  return <Knex.Transaction>connection;
}
