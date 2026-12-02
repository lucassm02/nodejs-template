import { createHash } from 'crypto';

import { InsertDeduplicationKeyRepository } from '@/data/protocols/db/request-guard';
import { RegisterDeduplicationKey } from '@/domain/usecases/request-guard';

export class DbRegisterDeduplicationKey implements RegisterDeduplicationKey {
  constructor(private readonly repository: InsertDeduplicationKeyRepository) {}

  async register({
    ownerId = '',
    key,
    route
  }: RegisterDeduplicationKey.Params): RegisterDeduplicationKey.Result {
    // Only the hash is stored, never the value sent by the client.
    const keyHash = createHash('sha256').update(key).digest('hex');
    const inserted = await this.repository.insertKey({
      ownerId,
      keyHash,
      route
    });

    return inserted ? 'REGISTERED' : 'DUPLICATE';
  }
}
