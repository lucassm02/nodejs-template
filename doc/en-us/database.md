# Database

The template supports MSSQL via Knex and MongoDB via Mongoose.

## MSSQL/Knex

Set `DB_ENABLED=true` to validate the connection on bootstrap. MSSQL repositories live in `src/infra/db/mssql`.

Standard layout:

- contracts in `src/data/protocols/db`;
- implementations in `src/infra/db/mssql`;
- usecases in `src/data/usecases/db`;
- factories in `src/main/factories/usecases`.

## Mongo/Mongoose

Set `MONGO_ENABLED=true` to open the connection on bootstrap. Mongo models and repositories live in `src/infra/db/mongodb`.

The template ships with models for:

- logs;
- input/output logs;
- reprocessing.

## Transactions

Transaction utilities live in `src/util/db` and protocols in `src/data/protocols/util/transaction`. Use transactions when an operation needs to coordinate multiple writes.

### SQL Server transactions and locks

Helpers in `src/infra/db/mssql/util/transaction`:

- `runInTransaction(connection, work, { deadlockRetries })`: commits or rolls back and never replaces the error of the work. Retry deadlocks only when the work has no effect outside the database.
- `transactionOf(connection)`: refuses the pool connection in writes that belong to a unit of work.
- `acquireTransactionLock(trx, makeLockResource(scope, ids))`: serializes work on one record with `sp_getapplock`, for at most 15 s. Do not lock tables or key ranges (`UPDLOCK`, `HOLDLOCK`, `SERIALIZABLE`); `test/unit/infra/db/mssql/no-table-locks.spec.ts` enforces it.

Opt-in route middlewares (`src/main/factories/middlewares/request-guard`):

- `makeRequestLockMiddleware(scope, routeParam)`: answers 409 while another request writes the same resource.
- `makeDeduplicationKeyMiddleware(route)`: refuses a repeated `Deduplication-Key` header. Run `script/sql/create-deduplication-key.sql` first.

### SQL Server queries

- ASCII text parameters are sent as `VARCHAR` (`mapBinding`), so lookups on `VARCHAR` columns can seek. For other text against a `VARCHAR` column use `whereVarchar(column, value)`.
- `noLock()` is a dirty read: never use it for a read that decides a write.
- `yarn test:mssql` runs the `*.mssql.spec.ts` suites against a throwaway SQL Server (Docker, or `TEST_MSSQL_HOST`/`PORT`/`PASSWORD`).

## Test Migrations and Seeds

Files in `test/migrations` and `test/seed` exist to prepare the database for integration/e2e tests when needed.

## Best Practices

- Do not access the database directly in a controller.
- Use repositories for isolation.
- Keep SQL/Knex in `infra`.
- Return domain models or DTOs defined in the contract.
- Disable `DB_ENABLED` and `MONGO_ENABLED` in local environments without those dependencies.
