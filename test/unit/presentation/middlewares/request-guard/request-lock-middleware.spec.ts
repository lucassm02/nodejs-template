import { createRequestLockMiddleware } from '@/presentation/middlewares';

const makeSut = ({ lock = true, destroyed = false } = {}) => {
  const release = jest.fn().mockResolvedValue(undefined);
  const acquire = jest.fn().mockResolvedValue(lock ? { release } : undefined);
  const errorHandler = { handle: jest.fn() };
  const closeListeners: (() => void)[] = [];
  const reply = {
    raw: {
      destroyed,
      once: (_event: 'close', listener: () => void) =>
        closeListeners.push(listener)
    }
  };
  const next = jest.fn();
  const middleware = createRequestLockMiddleware({
    acquireRequestLock: { acquire },
    errorHandler,
    scope: 'order',
    resourceParam: 'orderId',
    maxHoldMs: 1000,
    getOwnerId: () => 'tenant-1'
  });
  const run = (params: object = { orderId: 'A' }) =>
    middleware({ params } as never, reply, next, [{}, jest.fn()] as never);

  return { run, acquire, release, next, errorHandler, closeListeners };
};

describe('requestLockMiddleware', () => {
  afterEach(() => jest.useRealTimers());

  it('locks the resource of the owner and advances', async () => {
    const { run, acquire, next, release } = makeSut();

    await run();

    expect(acquire).toHaveBeenCalledWith({
      scope: 'order',
      ownerId: 'tenant-1',
      resourceId: 'A'
    });
    expect(next).toHaveBeenCalled();
    expect(release).not.toHaveBeenCalled();
  });

  it('releases when the response ends', async () => {
    const { run, closeListeners, release } = makeSut();

    await run();
    closeListeners.forEach((listener) => listener());

    expect(release).toHaveBeenCalled();
  });

  it('releases after the maximum hold time', async () => {
    jest.useFakeTimers();
    const { run, release } = makeSut();

    await run();
    jest.advanceTimersByTime(1000);

    expect(release).toHaveBeenCalled();
  });

  it('answers 409 when the resource is busy', async () => {
    const { run, next } = makeSut({ lock: false });

    await expect(run()).resolves.toMatchObject({ statusCode: 409 });
    expect(next).not.toHaveBeenCalled();
  });

  it('answers 503 when the lock cannot be taken', async () => {
    const { run, acquire, errorHandler, next } = makeSut();
    acquire.mockRejectedValue(new Error('down'));

    await expect(run()).resolves.toMatchObject({ statusCode: 503 });
    expect(errorHandler.handle).toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('releases and stops when the client is already gone', async () => {
    const { run, release, next } = makeSut({ destroyed: true });

    await run();

    expect(release).toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('leaves a request without the id to the validation', async () => {
    const { run, acquire, next } = makeSut();

    await run({});

    expect(acquire).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalled();
  });
});
