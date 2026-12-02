import path from 'path';
import agent from 'elastic-apm-node';

import { APM } from '@/util/constants';
import 'reflect-metadata';

export type Agent = agent.Agent;

// The SQL Server driver begins and commits transactions without SQL text, and
// the agent sends those db spans with an empty name. Kibana requires span.name
// and rejects the whole trace, so every span leaves with a name.
export const nameUnnamedSpan = (span: {
  [field: string]: unknown;
}): typeof span => {
  if (typeof span.name === 'string' && span.name.trim()) return span;

  return {
    ...span,
    name: `${span.subtype || span.type || 'span'} ${span.action || 'span'}`
  };
};

export class ElasticAPM {
  private apm: Agent | null = null;

  private static instance: ElasticAPM;

  constructor() {
    if (!APM.ENABLED) return;
    this.apm = this.start();
  }

  public static getInstance(): ElasticAPM {
    if (!ElasticAPM.instance) {
      ElasticAPM.instance = new ElasticAPM();
    }

    return ElasticAPM.instance;
  }

  private start() {
    const fileName = 'apm.ndjson';
    const filePath = path.resolve('log', fileName);

    const apm = agent.start({
      secretToken: APM.SECRET_TOKEN,
      serverUrl: APM.SERVER_URL,
      environment: APM.ENVIRONMENT,
      active: true,
      captureBody: APM.CAPTURE_BODY,
      captureHeaders: true,
      captureErrorLogStackTraces: 'always',
      captureExceptions: true,
      logLevel: 'off',
      payloadLogFile: filePath,
      instrument: true,
      instrumentIncomingHTTPRequests: true,
      spanStackTraceMinDuration: APM.SPAN_STACK_TRACE_MIN_DURATION
    });

    apm.addSpanFilter(nameUnnamedSpan);

    return apm;
  }

  public getAPM(): Agent | null {
    return this.apm;
  }
}
