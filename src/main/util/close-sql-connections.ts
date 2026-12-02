import { closeRequestLockPool } from '@/infra/db/mssql/request-guard';
import { sqlConnection } from '@/infra/db/mssql/util/connection';

export async function closeSqlConnections() {
  await closeRequestLockPool();
  await sqlConnection.destroy();
}
