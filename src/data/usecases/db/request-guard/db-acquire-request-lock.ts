import { TryRequestLockRepository } from '@/data/protocols/db/request-guard';
import { AcquireRequestLock } from '@/domain/usecases/request-guard';
import { makeLockResource } from '@/infra/db/mssql/util/transaction';

export class DbAcquireRequestLock implements AcquireRequestLock {
  constructor(private readonly repository: TryRequestLockRepository) {}

  async acquire({
    scope,
    ownerId = '',
    resourceId
  }: AcquireRequestLock.Params): AcquireRequestLock.Result {
    // Ids compare case-insensitively, as UUIDs do on SQL Server.
    return this.repository.tryLock(
      makeLockResource(`request:${scope}`, [ownerId, resourceId.toLowerCase()])
    );
  }
}
