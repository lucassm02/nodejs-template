# Banco De Dados

O template suporta MSSQL via Knex e MongoDB via Mongoose.

## MSSQL/Knex

Use `DB_ENABLED=true` para validar conexao no bootstrap. Repositories MSSQL ficam em `src/infra/db/mssql`.

Padrao:

- contratos em `src/data/protocols/db`;
- implementacoes em `src/infra/db/mssql`;
- usecases em `src/data/usecases/db`;
- factories em `src/main/factories/usecases`.

## Mongo/Mongoose

Use `MONGO_ENABLED=true` para abrir conexao no bootstrap. Models e repositories Mongo ficam em `src/infra/db/mongodb`.

O template ja inclui models para:

- logs;
- input/output logs;
- reprocessing.

## Transacoes

Utilitarios de transacao ficam em `src/util/db` e protocolos em `src/data/protocols/util/transaction`. Use transacoes quando uma operacao precisar coordenar multiplos writes.

### Transações e travas no SQL Server

Utilitários em `src/infra/db/mssql/util/transaction`:

- `runInTransaction(connection, work, { deadlockRetries })`: confirma ou desfaz e nunca troca o erro do trabalho. Repita em deadlock só quando o trabalho não tem efeito fora do banco.
- `transactionOf(connection)`: recusa a conexão do pool em escritas de uma unidade de trabalho.
- `acquireTransactionLock(trx, makeLockResource(escopo, ids))`: serializa o trabalho sobre um registro com `sp_getapplock`, por no máximo 15 s. Não trave tabela nem faixa de chaves (`UPDLOCK`, `HOLDLOCK`, `SERIALIZABLE`); `test/unit/infra/db/mssql/no-table-locks.spec.ts` garante isso.

Middlewares opcionais de rota (`src/main/factories/middlewares/request-guard`):

- `makeRequestLockMiddleware(escopo, parametroDaRota)`: responde 409 enquanto outra requisição escreve no mesmo recurso.
- `makeDeduplicationKeyMiddleware(rota)`: recusa o header `Deduplication-Key` repetido. Rode antes `script/sql/create-deduplication-key.sql`.

### Consultas no SQL Server

- Parâmetros de texto ASCII vão como `VARCHAR` (`mapBinding`), para a busca em coluna `VARCHAR` usar o índice. Para outro texto contra coluna `VARCHAR`, use `whereVarchar(coluna, valor)`.
- `noLock()` é leitura suja: nunca use em leitura que decide uma escrita.
- `yarn test:mssql` roda as suítes `*.mssql.spec.ts` contra um SQL Server descartável (Docker, ou `TEST_MSSQL_HOST`/`PORT`/`PASSWORD`).

## Migrations E Seeds De Teste

Arquivos em `test/migrations` e `test/seed` existem para preparar banco em testes de integracao/e2e quando necessario.

## Boas Praticas

- Nao acesse banco diretamente no controller.
- Use repositories para isolamento.
- Deixe SQL/Knex em `infra`.
- Retorne modelos de dominio ou DTOs definidos no contrato.
- Desabilite `DB_ENABLED` e `MONGO_ENABLED` em ambientes locais sem dependencias.
