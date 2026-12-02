import { DbAcquireRequestLock } from '@/data/usecases/db/request-guard';
import { RequestLockRepository } from '@/infra/db/mssql/request-guard';
import {
  RequestLockMiddlewareOptions,
  createRequestLockMiddleware
} from '@/presentation/middlewares';
import { REQUEST_LOCK } from '@/util/constants';

import { makeErrorHandler } from '../../usecases';

export const makeRequestLockMiddleware = (
  scope: string,
  resourceParam: string,
  getOwnerId?: RequestLockMiddlewareOptions['getOwnerId']
) =>
  createRequestLockMiddleware({
    acquireRequestLock: new DbAcquireRequestLock(new RequestLockRepository()),
    errorHandler: makeErrorHandler(),
    scope,
    resourceParam,
    getOwnerId,
    maxHoldMs: REQUEST_LOCK.MAX_HOLD_MS
  });
