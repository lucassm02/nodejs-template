import { Knex } from 'knex';

import { InsertDeduplicationKeyRepository } from '@/data/protocols/db/request-guard';
import { sqlConnection } from '@/infra/db/mssql/util/connection';

// Created by script/sql/create-deduplication-key.sql.
export const DEDUPLICATION_KEY_TABLE = 'tb_deduplication_key';

// Unique constraint and unique index violations.
const DUPLICATE_KEY_ERRORS = [2601, 2627];

// No SELECT: the unique constraint decides, so two simultaneous requests with
// the same key can never both pass.
export class DeduplicationKeyRepository
  implements InsertDeduplicationKeyRepository
{
  constructor(private readonly database: Knex = sqlConnection) {}

  async insertKey({
    ownerId,
    keyHash,
    route
  }: InsertDeduplicationKeyRepository.Params): InsertDeduplicationKeyRepository.Result {
    try {
      await this.database(DEDUPLICATION_KEY_TABLE).insert({
        owner_id: ownerId,
        key_hash: keyHash,
        route
      });
      return true;
    } catch (error) {
      const { number } = error as { number?: number };

      if (DUPLICATE_KEY_ERRORS.includes(Number(number))) return false;

      throw error;
    }
  }
}
