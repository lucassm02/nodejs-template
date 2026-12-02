import { Middleware } from '@/presentation/protocols';

interface Handler {
  handle(...args: unknown[]): Promise<unknown>;
}

type HandlerOrFunction = Handler | Function;

export type ParallelizeMode =
  | 'all' // default: waits for all; fails if any fails; advances if all called next
  | 'allSettled' // waits for all and ignores failures
  | 'race' // settles with the first handler to complete (success or failure)
  | 'any'; // settles with the first success; fails only if all fail

export type ParallelizeOptions = {
  mode?: ParallelizeMode;
};

export enum ParallelizeExceptions {
  NOT_FOUND_NEXT = 'The args provided should contains next function as parameter'
}

function isParallelizeOptions(
  arg: HandlerOrFunction | ParallelizeOptions
): arg is ParallelizeOptions {
  return typeof arg !== 'function' && !('handle' in (arg as object));
}

type BranchResult = { value: unknown; advanced: boolean };

// The results that decide what happens after the branches.
async function resolveByMode(
  promises: Promise<BranchResult>[],
  mode: ParallelizeMode
): Promise<BranchResult[]> {
  if (mode === 'race') return [await Promise.race(promises)];
  if (mode === 'any') return [await Promise.any(promises)];

  // Both wait for every branch: a branch already running is never left behind.
  const results = await Promise.allSettled(promises);

  if (mode === 'all') {
    for (const result of results) {
      if (result.status === 'rejected') throw result.reason;
    }
  }

  return results.flatMap((result) =>
    result.status === 'fulfilled' ? [result.value] : []
  );
}

/**
 * Runs independent branches at the same time and joins them. Use it only for
 * independent work: a branch already started always runs to the end, nothing
 * here cancels the effects it requested.
 *
 * After the branches the mode waits for:
 * 1. a failure is thrown (not in `allSettled`) and `next` is not called;
 * 2. otherwise, the first value returned by a branch (an early response, in
 *    declaration order) is returned and `next` is not called;
 * 3. otherwise `next` is called once, if every successful branch called its own.
 */
export function parallelize(
  options: ParallelizeOptions,
  handler: HandlerOrFunction,
  ...handlers: HandlerOrFunction[]
): Function;
export function parallelize(
  handler: HandlerOrFunction,
  ...handlers: HandlerOrFunction[]
): Function;
export function parallelize(
  arg1: ParallelizeOptions | HandlerOrFunction,
  ...rest: HandlerOrFunction[]
) {
  const hasOptions = isParallelizeOptions(arg1);
  const options: ParallelizeOptions = hasOptions ? arg1 : {};
  const toResolveMiddlewares: HandlerOrFunction[] = hasOptions
    ? rest
    : [arg1 as HandlerOrFunction, ...rest];

  const mode: ParallelizeMode = options.mode ?? 'all';

  return async (...args: unknown[]) => {
    const next = <Middleware.Next>args.find((arg) => typeof arg === 'function');
    const stateHook = args.find((arg) => Array.isArray(arg));

    if (!next) throw new Error(ParallelizeExceptions.NOT_FOUND_NEXT);

    const indexOfPayload = 0;
    const indexOfNext = args.indexOf(next);
    const indexOfStatehook = args.indexOf(stateHook);

    const promises = toResolveMiddlewares.map(async (branch) => {
      let advanced = false;
      const branchNext = () => {
        advanced = true;
      };
      const branchArgs = [...args];
      branchArgs[indexOfNext] = branchNext;

      const value =
        typeof branch === 'function'
          ? await branch(...branchArgs)
          : await branch.handle(
              branchArgs[indexOfPayload],
              branchArgs[indexOfStatehook],
              branchNext
            );

      return { value, advanced };
    });

    const results = await resolveByMode(promises, mode);
    const response = results.find((result) => result.value);

    if (response) return response.value;

    if (results.every((result) => result.advanced)) return next();
  };
}
