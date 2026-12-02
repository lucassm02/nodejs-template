import { ErrorHandler } from '@/domain/usecases';
import { AcquireRequestLock } from '@/domain/usecases/request-guard';
import {
  HttpResponse,
  Middleware,
  SharedState
} from '@/presentation/protocols';
import { conflict, serviceUnavailable } from '@/presentation/utils';
import { DICTIONARY } from '@/util';

// Only the end event of the server reply is needed.
type ReplyLike = {
  raw: {
    once(event: 'close', listener: () => void): unknown;
    destroyed?: boolean;
  };
};

export type RequestLockMiddlewareOptions = {
  acquireRequestLock: AcquireRequestLock;
  errorHandler: ErrorHandler;
  scope: string;
  // Route parameter with the id of the resource (already in camelCase).
  resourceParam: string;
  maxHoldMs: number;
  // Tenant of the request, usually taken from the authentication state.
  getOwnerId?: (state: SharedState) => string | undefined;
};

// First stage of a write on one resource: locks it without waiting. If another
// request holds it, answers 409 at once and nothing else runs (a double click).
// The lock lasts until the response ends or for maxHoldMs, whichever comes
// first, so a stuck request returns its connection to the pool. It is a
// function, not a class, because it needs the reply.
export const createRequestLockMiddleware = ({
  acquireRequestLock,
  errorHandler,
  scope,
  resourceParam,
  maxHoldMs,
  getOwnerId
}: RequestLockMiddlewareOptions) =>
  async function requestLockMiddleware(
    request: Middleware.HttpRequest,
    reply: ReplyLike,
    next: Middleware.Next,
    [state]: Middleware.State
  ): Promise<HttpResponse | undefined> {
    const resourceId = (<Record<string, unknown>>request.params ?? {})[
      resourceParam
    ];

    // Without an id the validation answers.
    if (resourceId === undefined || resourceId === '') return next();

    const busy = () =>
      conflict(DICTIONARY.RESPONSE.MESSAGE.REQUEST_LOCK.BUSY, [
        { message: DICTIONARY.RESPONSE.MESSAGE.REQUEST_LOCK.BUSY }
      ]);

    let lock: AcquireRequestLock.Lock | undefined;

    try {
      lock = await acquireRequestLock.acquire({
        scope,
        ownerId: getOwnerId?.(state),
        resourceId: String(resourceId)
      });
    } catch (error) {
      await errorHandler.handle(error);
      return serviceUnavailable(
        DICTIONARY.RESPONSE.MESSAGE.REQUEST_LOCK.UNAVAILABLE
      );
    }

    if (!lock) return busy();

    const held = lock;
    const release = () => {
      clearTimeout(timer);
      held.release().catch(() => undefined);
    };
    const timer = setTimeout(release, maxHoldMs);
    timer.unref?.();

    reply.raw.once('close', release);

    // The client already left: close will not fire again.
    if (reply.raw.destroyed) {
      release();
      return busy();
    }

    return next();
  };
