import axios from 'axios';

import { RequestAdapter } from '@/infra/http/service/adapters/request-adapter';
import { logger } from '@/util';

describe('RequestAdapter logging', () => {
  afterEach(() => jest.restoreAllMocks());

  it('logs the request and the response at debug level', async () => {
    const log = jest.spyOn(logger, 'log').mockImplementation(() => undefined);
    const instance = axios.create({
      baseURL: 'http://api.test',
      adapter: async (config) => ({
        data: { ok: true },
        status: 201,
        statusText: 'Created',
        headers: {},
        config
      })
    });

    await new RequestAdapter(instance).request({
      method: 'POST',
      url: '/orders',
      body: { id: 1 },
      auth: { username: 'user', password: 'secret' }
    });

    expect(log).toHaveBeenCalledWith({
      level: 'debug',
      message: 'REQUEST',
      payload: {
        baseUrl: 'http://api.test',
        url: '/orders',
        method: 'POST',
        headers: undefined,
        body: { id: 1 }
      }
    });
    expect(log).toHaveBeenCalledWith({
      level: 'debug',
      message: 'RESPONSE',
      payload: { statusCode: 201, body: { ok: true } }
    });
    // Basic auth credentials never go to the log.
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret');
  });
});
