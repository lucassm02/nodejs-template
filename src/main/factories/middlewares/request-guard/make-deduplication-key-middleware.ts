import { DbRegisterDeduplicationKey } from '@/data/usecases/db/request-guard';
import { DeduplicationKeyRepository } from '@/infra/db/mssql/request-guard';
import { DeduplicationKeyMiddleware } from '@/presentation/middlewares';
import { SharedState } from '@/presentation/protocols';

import { makeErrorHandler } from '../../usecases';

export const makeDeduplicationKeyMiddleware = (
  route: string,
  getOwnerId?: (state: SharedState) => string | undefined
) =>
  new DeduplicationKeyMiddleware(
    new DbRegisterDeduplicationKey(new DeduplicationKeyRepository()),
    makeErrorHandler(),
    route,
    getOwnerId
  );
