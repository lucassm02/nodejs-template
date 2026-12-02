import request from 'supertest';

import { webServer } from '@/infra/http/util';

const getServer = () => webServer().getServer();

describe('JSON request body', () => {
  beforeAll(async () => {
    const server = webServer();
    const router = server.router({ baseUrl: '/api/v1' });

    router.post('/echo', (httpRequest, reply) => {
      reply.send({ body: httpRequest.body });
    });

    await server.ready();
  });

  const post = (body: string) =>
    request(getServer())
      .post('/api/v1/echo')
      .set('content-type', 'application/json')
      .send(body);

  it('parses a JSON body', async () => {
    const response = await post('{"name":"Ada"}');

    expect(response.body).toEqual({ body: { name: 'Ada' } });
  });

  it('reads an empty body as an empty object', async () => {
    const response = await post('');

    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual({ body: {} });
  });

  it.each([
    '{"name":',
    '{"__proto__":{"admin":true}}',
    '{"constructor":{"prototype":{"admin":true}}}'
  ])('answers 400 to %s', async (body) => {
    const response = await post(body);

    expect(response.statusCode).toBe(400);
  });
});
