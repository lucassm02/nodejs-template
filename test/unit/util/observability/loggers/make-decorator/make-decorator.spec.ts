import { makeDecorator } from '@/util/observability/loggers/make-decorator/make-decorator';

type SutTypes = {
  logger: jest.Mock;
  decorate: ReturnType<typeof makeDecorator>;
};

const makeSut = (): SutTypes => {
  const logger = jest.fn();
  const decorate = makeDecorator(logger, {
    inputName: 'input',
    outputName: 'output'
  });
  return { logger, decorate };
};

describe('makeDecorator', () => {
  describe('async method', () => {
    it('should call the original async method and logger', async () => {
      const { logger, decorate } = makeSut();

      const descriptor: PropertyDescriptor = {
        value: async (_data: unknown) => 'result'
      };

      const decorated = decorate({
        options: { name: 'test-method', subType: 'handler' }
      });
      decorated({}, 'methodName', descriptor);

      const output = await descriptor.value('input-data');

      expect(output).toBe('result');
      expect(logger).toHaveBeenCalledTimes(1);
      expect(logger).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'test-method', subType: 'handler' })
      );
    });

    it('should map subType to type via getType', async () => {
      const { logger, decorate } = makeSut();
      const descriptor: PropertyDescriptor = { value: async () => 'done' };
      const decorated = decorate({
        options: { name: 'my-op', subType: 'http' }
      });
      decorated({}, 'method', descriptor);

      await descriptor.value();
      expect(logger).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'external', subType: 'http' })
      );
    });
  });

  describe('sync method', () => {
    it('should call the original sync method and logger', () => {
      const { logger, decorate } = makeSut();
      const descriptor: PropertyDescriptor = { value: () => 42 };
      const decorated = decorate({
        options: { name: 'sync-op', subType: 'function' }
      });
      decorated({}, 'method', descriptor);

      const result = descriptor.value();

      expect(result).toBe(42);
      expect(logger).toHaveBeenCalledTimes(1);
    });

    it('should handle sync method returning a Promise', async () => {
      const { logger, decorate } = makeSut();
      const descriptor: PropertyDescriptor = {
        value: () => Promise.resolve('async-like')
      };
      const decorated = decorate({ options: { name: 'op' } });
      decorated({}, 'method', descriptor);

      const result = await descriptor.value();
      await new Promise<void>((r) => {
        setImmediate(r);
      });

      expect(result).toBe('async-like');
      expect(logger).toHaveBeenCalledTimes(1);
    });
  });

  describe('failed calls', () => {
    const failure = Object.assign(new Error('boom'), { config: 'secret' });

    const decorateWith = (value: Function) => {
      const sut = makeSut();
      const descriptor: PropertyDescriptor = { value };
      sut.decorate({ options: { name: 'test-method' } })(
        {},
        'methodName',
        descriptor
      );
      return { ...sut, descriptor };
    };

    const expectFailureLogged = (logger: jest.Mock) => {
      expect(logger).toHaveBeenCalledTimes(1);
      const [{ error }] = logger.mock.calls[0];
      expect(error).toEqual({
        name: 'Error',
        message: 'boom',
        stack: failure.stack
      });
    };

    it('logs and rethrows the error of an async method', async () => {
      const { descriptor, logger } = decorateWith(async () => {
        throw failure;
      });

      await expect(descriptor.value()).rejects.toBe(failure);
      expectFailureLogged(logger);
    });

    it('logs and rethrows the error of a sync method', () => {
      const { descriptor, logger } = decorateWith(() => {
        throw failure;
      });

      expect(() => descriptor.value()).toThrow(failure);
      expectFailureLogged(logger);
    });

    it('logs the rejection of a sync method returning a promise', async () => {
      const { descriptor, logger } = decorateWith(() =>
        Promise.reject(failure)
      );

      await expect(descriptor.value()).rejects.toBe(failure);
      expectFailureLogged(logger);
    });

    it('keeps the original error when the logger fails', async () => {
      const { descriptor, logger } = decorateWith(async () => {
        throw failure;
      });
      logger.mockImplementation(() => {
        throw new Error('LOGGER_DOWN');
      });

      await expect(descriptor.value()).rejects.toBe(failure);
    });
  });
});
