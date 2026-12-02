import { ErrorHandler } from '@/domain/usecases';
import { RegisterDeduplicationKey } from '@/domain/usecases/request-guard';
import { Middleware, SharedState } from '@/presentation/protocols';
import { badRequest, conflict, serviceUnavailable } from '@/presentation/utils';
import { DICTIONARY } from '@/util';

export const DEDUPLICATION_KEY_HEADER = 'deduplication-key';

// 1 to 255 visible ASCII characters, no spaces.
const VALID_KEY = /^[\x21-\x7E]{1,255}$/;

// Optional client key for writes that must not repeat. Without the header
// nothing changes. With it, the key is registered before any effect: a repeat,
// in parallel or later, gets 409 and goes no further. A key that could not be
// registered also stops the request (503): it is never silently ignored.
// It is not an Idempotency-Key: the repeat is refused, it does not receive the
// first response.
export class DeduplicationKeyMiddleware implements Middleware {
  constructor(
    private readonly registerDeduplicationKey: RegisterDeduplicationKey,
    private readonly errorHandler: ErrorHandler,
    private readonly route: string,
    private readonly getOwnerId?: (state: SharedState) => string | undefined
  ) {}

  async handle(
    httpRequest: Middleware.HttpRequest,
    [state]: Middleware.State,
    next: Middleware.Next
  ): Middleware.Result {
    const key = (<Record<string, unknown>>httpRequest.headers)[
      DEDUPLICATION_KEY_HEADER
    ];

    if (key === undefined) return next();

    const { DEDUPLICATION_KEY } = DICTIONARY.RESPONSE.MESSAGE;

    if (typeof key !== 'string' || !VALID_KEY.test(key)) {
      return badRequest([{ message: DEDUPLICATION_KEY.INVALID }]);
    }

    try {
      const result = await this.registerDeduplicationKey.register({
        ownerId: this.getOwnerId?.(state),
        key,
        route: this.route
      });

      if (result === 'DUPLICATE') {
        return conflict(DEDUPLICATION_KEY.DUPLICATE, [
          { message: DEDUPLICATION_KEY.DUPLICATE }
        ]);
      }

      return next();
    } catch (error) {
      await this.errorHandler.handle(error);
      return serviceUnavailable(DEDUPLICATION_KEY.UNAVAILABLE);
    }
  }
}
