import k from 'knex';

import { getCurrentDrive } from '../utils';

const ALlOWED_DRIVERS = ['MSSQL'];
const NOLOCK_HINT = ' WITH (NOLOCK)';

const JOIN_METHODS = [
  'join',
  'innerJoin',
  'leftJoin',
  'leftOuterJoin',
  'rightJoin',
  'rightOuterJoin',
  'fullOuterJoin',
  'crossJoin'
] as const;

// A noLock query reads every table without shared locks: tables joined by name
// get WITH (NOLOCK) too. Raw tables and subqueries stay as the caller wrote
// them. NOLOCK is a dirty read (uncommitted, possibly rolled back rows): never
// use it for a read that decides a write.
/* eslint-disable @typescript-eslint/no-explicit-any */
function applyNoLockToJoins(builder: any) {
  // Joins registered before noLock(): the order in the chain does not matter.
  // knex keeps each join as its JoinClause in _statements; joinRaw is already a
  // Raw and stays as written.
  (builder._statements ?? []).forEach((statement: any) => {
    if (statement?.grouping !== 'join' || statement.joinType === 'raw') return;
    if (typeof statement.table === 'string')
      // eslint-disable-next-line no-param-reassign
      statement.table = builder.client.raw('?? WITH (NOLOCK)', [
        statement.table
      ]);
  });
  JOIN_METHODS.forEach((method) => {
    const original = builder[method];
    if (typeof original !== 'function') return;
    // eslint-disable-next-line no-param-reassign
    builder[method] = function noLockJoin(table: unknown, ...rest: unknown[]) {
      // joinRaw() arrives as _joinType('raw').join(sql): the string is the whole
      // JOIN written by the caller, not a table name.
      const isRawJoin = this._joinFlag === 'raw';
      const target =
        typeof table === 'string' && !isRawJoin
          ? this.client.raw('?? WITH (NOLOCK)', [table])
          : table;
      return original.call(this, target, ...rest);
    };
  });
}

export function noLockPlugin(knex: typeof k) {
  type ContextType<Type> = { _single: { table: string } } & Type;

  knex.QueryBuilder.extend('noLock', function () {
    if (!ALlOWED_DRIVERS.includes(getCurrentDrive(this.client.config)))
      return this;

    // Idempotent: a second call in the same chain (or in a clone of it) would
    // wrap the raw table again and produce "WITH (NOLOCK) WITH (NOLOCK)", a
    // syntax error on SQL Server.
    const context = <ContextType<typeof this> & { _noLockApplied?: boolean }>(
      this
    );
    if (context._noLockApplied) return this;
    context._noLockApplied = true;

    const table: any = context._single?.table ?? '';
    applyNoLockToJoins(this);
    if (typeof table?.sql === 'string' && table.sql.endsWith(NOLOCK_HINT))
      return this;
    return this.from(this.client.raw(`??${NOLOCK_HINT}`, [table]));
  });

  knex.QueryBuilder.extend('noLockFrom', function (from: string) {
    if (!ALlOWED_DRIVERS.includes(getCurrentDrive(this.client.config)))
      return this.from(from);

    return this.from(this.client.raw('?? WITH (NOLOCK)', [from]));
  });

  knex.QueryBuilder.extend('noLockInnerJoin', function (...args) {
    if (!ALlOWED_DRIVERS.includes(getCurrentDrive(this.client.config)))
      return this.innerJoin(args[0], args[1], args[2]);

    return this.innerJoin(
      this.client.raw('?? WITH (NOLOCK)', args[0]),
      args[1],
      args[2]
    );
  });

  knex.QueryBuilder.extend('noLockLeftJoin', function (...args) {
    if (!ALlOWED_DRIVERS.includes(getCurrentDrive(this.client.config)))
      return this.leftJoin(args[0], args[1], args[2]);

    return this.leftJoin(
      this.client.raw('?? WITH (NOLOCK)', args[0]),
      args[1],
      args[2]
    );
  });

  return knex;
}
