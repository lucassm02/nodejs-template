import { parallelize, ParallelizeExceptions } from '@/main/adapters';

describe('parallelize adapter suite test', () => {
  it('should call all the handlers provided', async () => {
    const handlerMock = jest
      .fn()
      .mockResolvedValue(Promise.resolve(() => 'hi'));

    await parallelize(
      handlerMock,
      handlerMock,
      handlerMock,
      handlerMock,
      handlerMock
    )({}, {}, jest.fn());

    expect(handlerMock).toHaveBeenCalledTimes(5);
    expect(handlerMock).toHaveBeenCalledWith({}, {}, expect.any(Function));
  });
  it('should not throws if any handler provided rejects in allSettled mode', async () => {
    const handlerMock = jest
      .fn()
      .mockResolvedValue(Promise.resolve(() => 'hi'));

    await expect(
      parallelize(
        { mode: 'allSettled' },
        jest.fn(async () => {
          throw new Error('Im a error');
        }),
        handlerMock,
        handlerMock,
        handlerMock,
        handlerMock
      )({}, {}, jest.fn())
    ).resolves.not.toThrow();
  });
  it('should throw a error if the args provided not cotains a next function', () => {
    const handlerMock = jest
      .fn()
      .mockResolvedValue(Promise.resolve(() => 'hi'));

    expect(
      parallelize(
        handlerMock,
        handlerMock,
        handlerMock,
        handlerMock,
        handlerMock
      )({}, {})
    ).rejects.toThrow(ParallelizeExceptions.NOT_FOUND_NEXT);
  });

  const advance = async (_payload: unknown, _state: unknown, next: Function) =>
    next();
  const fail = async () => {
    throw new Error('BRANCH_FAILED');
  };
  const respond = async () => ({ statusCode: 400 });
  const stay = async () => undefined;

  it('advances once when every branch calls next', async () => {
    const next = jest.fn();

    await parallelize(advance, advance)({}, [], next);

    expect(next).toHaveBeenCalledTimes(1);
  });

  it('waits for every branch and throws the failure, without advancing', async () => {
    const next = jest.fn();
    let finished = false;
    const slow = async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 10);
      });
      finished = true;
    };

    await expect(parallelize(fail, slow)({}, [], next)).rejects.toThrow(
      'BRANCH_FAILED'
    );
    expect(finished).toBe(true);
    expect(next).not.toHaveBeenCalled();
  });

  it.each(['all', 'allSettled'] as const)(
    'returns the early response of a branch in %s mode',
    async (mode) => {
      const next = jest.fn();

      await expect(
        parallelize({ mode }, advance, respond)({}, [], next)
      ).resolves.toEqual({ statusCode: 400 });
      expect(next).not.toHaveBeenCalled();
    }
  );

  it('does not advance when a branch does not call next', async () => {
    const next = jest.fn();

    await parallelize(advance, stay)({}, [], next);

    expect(next).not.toHaveBeenCalled();
  });

  it('ignores failed branches when advancing in allSettled mode', async () => {
    const next = jest.fn();

    await parallelize({ mode: 'allSettled' }, advance, fail)({}, [], next);

    expect(next).toHaveBeenCalledTimes(1);
  });

  it('advances with the first success in any mode', async () => {
    const next = jest.fn();

    await parallelize({ mode: 'any' }, fail, advance)({}, [], next);

    expect(next).toHaveBeenCalledTimes(1);
  });
});
