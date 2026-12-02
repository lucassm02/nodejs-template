import { AxiosInstance, isCancel } from 'axios';
import http from 'http';
import https from 'https';

import { HttpClient, Data, HttpResponse } from '@/data/protocols/http/adapters';
import { logger } from '@/util';
import { apmSpan } from '@/util/observability/apm';
import {
  SpanOptions,
  TraceLabels
} from '@/util/observability/loggers/make-decorator/protocols';

import { toTransportError } from '../utils/transport-error';

type DecoratorOptions = {
  options: SpanOptions;
  params?: TraceLabels;
  result?: TraceLabels;
};

const decorators: DecoratorOptions = {
  options: { subType: 'http', name: 'Http Request' },
  params: {
    'request-body': 'body',
    'request-headers': 'headers',
    'request-url': 'url'
  },
  result: {
    'response-body': 'body',
    'response-status-code': 'statusCode',
    'response-headers': 'headers'
  }
};

const AgentOptions = {
  keepAlive: true,
  maxSockets: 100,
  maxFreeSockets: 10,
  timeout: 120000,
  freeSocketTimeout: 60000
};

export class RequestAdapter implements HttpClient {
  constructor(
    private readonly axios: AxiosInstance,
    private readonly httpAgent?: http.Agent,
    private readonly httpsAgent?: https.Agent,
    private readonly abortSignal?: AbortSignal
  ) {
    this.axios.defaults.signal = this.abortSignal;
    this.axios.defaults.httpAgent =
      this.httpAgent ?? new http.Agent(AgentOptions);
    this.axios.defaults.httpsAgent =
      this.httpsAgent ?? new https.Agent(AgentOptions);
    this.axios.interceptors.response.use(undefined, (error) => {
      logger.log(error);

      if (isCancel(error) || !error.response) throw toTransportError(error);

      return error.response;
    });
  }

  @apmSpan({
    options: decorators.options,
    params: decorators.params,
    result: decorators.result
  })
  async request(data: Data): Promise<HttpResponse> {
    // The logger masks sensitive fields before writing.
    logger.log({
      level: 'debug',
      message: 'REQUEST',
      payload: {
        baseUrl: this.axios.defaults.baseURL,
        url: data.url,
        method: data.method,
        headers: data.headers,
        body: data.body
      }
    });

    const axiosResponse = await this.axios({
      data: data?.body,
      ...data
    });

    logger.log({
      level: 'debug',
      message: 'RESPONSE',
      payload: {
        statusCode: axiosResponse.status,
        body: axiosResponse.data
      }
    });

    return {
      statusCode: axiosResponse.status,
      body: axiosResponse.data,
      headers: axiosResponse.headers
    };
  }
}
