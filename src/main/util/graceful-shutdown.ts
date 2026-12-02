import { logger } from '@/util';

export type ShutdownStep = { name: string; run: () => unknown };

type Options = { timeoutMs: number; exit?: (code: number) => void };

// Runs the steps one after the other, in the order given: stop what brings work
// in first, then what that work depends on. A failing step does not keep the
// others from closing. Exits 0 only if every step finished in time; repeated
// signals join the shutdown already running.
export function makeGracefulShutdown(
  steps: ShutdownStep[],
  { timeoutMs, exit = (code) => process.exit(code) }: Options
) {
  let running: Promise<void> | undefined;

  async function shutdown() {
    const deadline = setTimeout(() => {
      logger.log(
        {
          level: 'error',
          message: 'Shutdown timed out; unfinished work was interrupted'
        },
        'offline'
      );
      exit(1);
    }, timeoutMs);
    let failed = false;

    for (const { name, run } of steps) {
      try {
        // eslint-disable-next-line no-await-in-loop
        await run();
      } catch (error) {
        failed = true;
        logger.log(
          { level: 'error', message: `Shutdown step failed: ${name}` },
          'offline'
        );
        logger.log(error, 'offline');
      }
    }

    clearTimeout(deadline);
    exit(failed ? 1 : 0);
  }

  return () => {
    running ??= shutdown();
    return running;
  };
}
