import fastify from 'fastify';

import { WebServer } from '@/infra/http/util/web-server/web-server';
import { Route } from '@/infra/http/util/web-server/route';
import { SERVER } from '@/util';
import { elasticAPM } from '@/util/observability/apm/factory';

jest.mock('@/util/observability/apm/factory', () => ({
  elasticAPM: jest.fn(() => ({ getAPM: () => null }))
}));

const mockElasticAPM = elasticAPM as jest.MockedFunction<typeof elasticAPM>;

const register = jest.fn();
const ready = jest.fn().mockImplementation((callback) => {
  if (callback) callback();
});
const close = jest.fn().mockImplementation((callback) => {
  if (callback) callback();
});

const decorateRequest = jest.fn();
const addContentTypeParser = jest.fn();
const getDefaultJsonParser = jest.fn();
const addHook = jest.fn();

// The address is only read once the underlying server actually binds, so the
// mock keeps the `listening` handler and fires it from `listen`.
const serverEvents: Record<string, Function[]> = {};

const server = {
  listen: jest.fn().mockImplementation(() => {
    serverEvents.listening?.forEach((listener) => listener());
  }),
  address: jest.fn().mockReturnValue('http://127.0.0.1'),
  close,
  decorateRequest,
  listeners: jest.fn().mockReturnValue([]),
  removeAllListeners: jest.fn(),
  on: jest.fn(),
  once: jest.fn().mockImplementation((event: string, listener: Function) => {
    serverEvents[event] = [...(serverEvents[event] ?? []), listener];
  })
};

const fastifyMock = () => ({
  register,
  ready,
  close,
  decorateRequest,
  addHook,
  addContentTypeParser,
  getDefaultJsonParser,
  server
});

type SutType = {
  sut: WebServer;
};

const makeSut = (): SutType => {
  const sut = new WebServer(fastifyMock as unknown as typeof fastify);

  sut.socket({
    enabled: false,
    cors: {
      methods: ['GET', 'POST'],
      origin: '*'
    },
    transports: ['polling', 'websocket'],
    path: SERVER.SOCKET.HANDSHAKE_PATH
  });

  return { sut };
};

// `listen` defers the bootstrap and the bootstrap polls for the routes to
// finish loading, so the binding only happens a few ticks later.
const ROUTES_POLL_INTERVAL = 100;
const waitForListening = () =>
  new Promise((resolve) => {
    setTimeout(resolve, ROUTES_POLL_INTERVAL * 2);
  });

describe('HttpServer', () => {
  describe('setup', () => {
    it('should register onSend hook', () => {
      makeSut();

      expect(addHook).toHaveBeenCalledWith('onSend', expect.any(Function));
    });

    it('should name APM transaction for unmapped routes', () => {
      const setTransactionName = jest.fn();
      mockElasticAPM.mockReturnValue({
        getAPM: () => ({ setTransactionName })
      } as unknown as ReturnType<typeof elasticAPM>);

      makeSut();

      const [, hook] = addHook.mock.calls.at(-1);
      const done = jest.fn();
      const payload = { message: 'Route GET:/missing not found' };

      hook({ is404: true, method: 'GET' }, {}, payload, done);

      expect(setTransactionName).toHaveBeenCalledWith('GET route not found');
      expect(done).toHaveBeenCalledWith(null, payload);
    });
  });

  describe('#use', () => {
    it('should call fastify.register with the correct params', () => {
      const { sut } = makeSut();
      sut.use(function () {}, { any: 'foo' });
      expect(register).toHaveBeenCalledTimes(1);
      expect(register).toHaveBeenCalledWith(expect.any(Function), {
        any: 'foo'
      });
    });
  });
  describe('address', () => {
    it('should return an valid address info if serving is listen', async () => {
      const { sut } = makeSut();

      sut.listen(8080);
      await waitForListening();

      const address = sut.address();

      expect(address).toBe('http://127.0.0.1');
    });
    it('should return an null info if serving is not listen', () => {
      const { sut } = makeSut();
      const address = sut.address();
      expect(address).toBeFalsy();
    });
  });
  describe('#listen', () => {
    it('should throws if port is not a valid numerical string or a number', async () => {
      const { sut } = makeSut();

      const promise = async () => sut.listenAsync('INVALID');

      expect(server.listen).not.toHaveBeenCalledTimes(1);
      expect(promise).rejects.toThrow(
        'Port must be a number or a valid numerical string'
      );
    });
  });
  describe('#listenAsync', () => {
    it('should throws if port is not a valid numerical string or a number', async () => {
      const { sut } = makeSut();

      const promise = sut.listenAsync('INVALID');

      expect(ready).not.toHaveBeenCalledTimes(1);
      expect(server.listen).not.toHaveBeenCalledTimes(1);
      expect(promise).rejects.toThrow(
        'Port must be a number or a valid numerical string'
      );
    });
  });
  describe('#getServer', () => {
    it('should returns an valid server object', () => {
      const { sut } = makeSut();
      const result = sut.getServer();
      expect(result).toStrictEqual(server);
    });
  });

  describe('#onStart', () => {
    it('should works with called with spread arguments', () => {
      const { sut } = makeSut();
      const promise = async () => sut.onStart([() => {}]);
      expect(promise()).resolves.toBeUndefined();
    });
    it('should works with called with first argument a callback and the rest spread', () => {
      const { sut } = makeSut();
      const promise = async () => sut.onStart(() => {}, ...[() => {}]);
      expect(promise()).resolves.toBeUndefined();
    });
    it('should works with called with one argument', () => {
      const { sut } = makeSut();
      const promise = async () => sut.onStart(() => {});
      expect(promise()).resolves.toBeUndefined();
    });
  });
  describe('#refresh', () => {
    it('should not call internal close method of internal fastify server if server is not started', async () => {
      const { sut } = makeSut();

      await sut.refresh();

      expect(close).not.toHaveBeenCalled();
    });
    it('should call internal close method of internal fastify server', async () => {
      const { sut } = makeSut();

      sut.listen(8080);

      await sut.refresh();

      expect(close).toHaveBeenCalledTimes(1);
    });
  });
  describe('#close', () => {
    it('should not call internal close method of internal fastify server if server is not started', () => {
      const { sut } = makeSut();

      sut.close();

      expect(close).not.toHaveBeenCalled();
    });
    it('should call internal close method of internal fastify server', () => {
      const { sut } = makeSut();

      sut.listen(8080);

      sut.close();

      expect(close).toHaveBeenCalledTimes(1);
    });
  });
  describe('#route', () => {
    it('should return an Route instance', () => {
      const { sut } = makeSut();
      const router = sut.router();
      expect(router).toBeInstanceOf(Route);
    });
    it('should throw an error if server is already started', () => {
      const { sut } = makeSut();
      sut.listen(8080);
      const rejects = async () => sut.router();
      expect(rejects()).rejects.toThrow(
        'Sorry, you cannot register routes after bootstraping the HTTP server'
      );
    });
  });
});
