import { SpanOptions, TraceLabels } from './protocols';
import { getName, getType, searchLabels } from './utils';

type LoggerOptions = { inputName: string; outputName: string };

// Name, message and stack only: they are not enumerable, so the error would
// otherwise be stored empty, and its other properties (an HTTP client keeps the
// whole request) may carry credentials.
const describeError = (error: unknown) => {
  if (!(error instanceof Error)) return error;

  const { name, message, stack } = error;

  return { name, message, stack };
};

type LoggerParams = {
  options: SpanOptions;
  input?: TraceLabels;
  output?: TraceLabels;
};

export function makeDecorator<Logger extends Function>(
  logger: Logger,
  loggerOptions: LoggerOptions
) {
  return function ({ options, input, output }: LoggerParams) {
    return function (
      _target: object,
      _key: string | symbol,
      descriptor: PropertyDescriptor
    ) {
      const originalHandler = descriptor.value;
      const isAsync = originalHandler.constructor.name === 'AsyncFunction';

      // A failed call is logged too, with its error, and the error is thrown
      // again so the caller behaves exactly as before.
      const log = <T>(
        args: T[],
        result: { methodResult?: unknown; error?: unknown }
      ) => {
        const name = getName(args, options);
        const type = getType(options?.subType) ?? undefined;
        const subType = options?.subType ?? undefined;

        const inputData = searchLabels(input, args);
        const outputData = searchLabels(output, result.methodResult);

        logger?.({
          name,
          type,
          subType,
          [loggerOptions.inputName]: inputData,
          [loggerOptions.outputName]: outputData,
          ...('error' in result && { error: describeError(result.error) })
        });
      };

      // A log that fails must not replace the error of the call.
      const logFailure = <T>(args: T[], error: unknown) => {
        try {
          log(args, { error });
        } catch (_logError) {
          // the original error is thrown by the caller
        }
      };

      if (isAsync) {
        descriptor.value = async function <T>(...args: T[]) {
          let methodResult;
          try {
            methodResult = await originalHandler.apply(this, args);
          } catch (error) {
            logFailure(args, error);
            throw error;
          }
          log(args, { methodResult });
          return methodResult;
        };

        return descriptor;
      }

      descriptor.value = function <T>(...args: T[]) {
        let methodResult;
        try {
          methodResult = originalHandler.apply(this, args);
        } catch (error) {
          logFailure(args, error);
          throw error;
        }

        if (methodResult instanceof Promise) {
          // The caller gets the original promise, rejection included.
          methodResult.then(
            (value) => {
              try {
                log(args, { methodResult: value });
              } catch (error) {
                // eslint-disable-next-line no-console
                console.error(
                  `Error logging output for method ${String(_key)}`
                );
                // eslint-disable-next-line no-console
                console.error(error);
              }
            },
            (error) => logFailure(args, error)
          );
        } else {
          log(args, { methodResult });
        }

        return methodResult;
      };

      return descriptor;
    };
  };
}
