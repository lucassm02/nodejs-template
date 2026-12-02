import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import axios from 'axios';

import { RequestAdapter } from '@/infra/http/service/adapters/request-adapter';

const listen = (server: Server) =>
  new Promise<number>((resolve) => {
    server.listen(0, '127.0.0.1', () =>
      resolve((server.address() as AddressInfo).port)
    );
  });

const close = (server: Server) =>
  new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  });

describe('Transport errors of the request adapter', () => {
  let closedPort: number;
  let server: Server;
  let port: number;

  beforeAll(async () => {
    const unused = createServer();
    closedPort = await listen(unused);
    await close(unused);

    server = createServer((request, reply) => {
      if (request.url === '/redirect') {
        reply.writeHead(302, { location: `http://127.0.0.1:${closedPort}/` });
        reply.end();
      }
      // Any other path never answers.
    });
    port = await listen(server);
  });

  afterAll(async () => {
    await close(server);
  });

  const request = (url: string, timeout = 5000) =>
    new RequestAdapter(axios.create({ timeout, proxy: false })).request({
      method: 'GET',
      url
    });

  it('proves a refused connection never sent the request', async () => {
    await expect(
      request(`http://127.0.0.1:${closedPort}/`)
    ).rejects.toMatchObject({
      message: 'REQUEST_ERROR',
      evidence: { phase: 'BEFORE_SEND', code: 'ECONNREFUSED' }
    });
  });

  it('leaves a timeout as unknown', async () => {
    await expect(
      request(`http://127.0.0.1:${port}/slow`, 100)
    ).rejects.toMatchObject({
      message: 'REQUEST_ERROR',
      evidence: { phase: 'UNKNOWN' }
    });
  });

  it('leaves a refused redirect target as unknown', async () => {
    await expect(
      request(`http://127.0.0.1:${port}/redirect`)
    ).rejects.toMatchObject({
      evidence: { phase: 'UNKNOWN', code: 'ECONNREFUSED' }
    });
  });
});
