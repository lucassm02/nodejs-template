import { makeGracefulShutdown } from '@/main/util/graceful-shutdown';
import { logger } from '@/util';

describe('makeGracefulShutdown', () => {
  beforeEach(() => {
    jest.spyOn(logger, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('runs the steps in order and exits with 0', async () => {
    const order: string[] = [];
    const exit = jest.fn();
    const shutdown = makeGracefulShutdown(
      [
        {
          name: 'server',
          run: async () => {
            await Promise.resolve();
            order.push('server');
          }
        },
        { name: 'sql', run: () => order.push('sql') }
      ],
      { timeoutMs: 1000, exit }
    );

    await shutdown();

    expect(order).toEqual(['server', 'sql']);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('closes the remaining steps after a failure and exits with 1', async () => {
    const exit = jest.fn();
    const sql = jest.fn();
    const shutdown = makeGracefulShutdown(
      [
        {
          name: 'server',
          run: () => {
            throw new Error('boom');
          }
        },
        { name: 'sql', run: sql }
      ],
      { timeoutMs: 1000, exit }
    );

    await shutdown();

    expect(sql).toHaveBeenCalled();
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('exits with 1 when a step does not finish in time', () => {
    jest.useFakeTimers();
    const exit = jest.fn();
    const shutdown = makeGracefulShutdown(
      [{ name: 'server', run: () => new Promise(() => {}) }],
      { timeoutMs: 1000, exit }
    );

    shutdown();
    jest.advanceTimersByTime(1000);

    expect(exit).toHaveBeenCalledWith(1);
  });

  it('runs once for repeated signals', async () => {
    const run = jest.fn();
    const shutdown = makeGracefulShutdown([{ name: 'sql', run }], {
      timeoutMs: 1000,
      exit: jest.fn()
    });

    await Promise.all([shutdown(), shutdown()]);

    expect(run).toHaveBeenCalledTimes(1);
  });
});
