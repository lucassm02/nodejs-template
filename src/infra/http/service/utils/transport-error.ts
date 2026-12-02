import { isCancel } from 'axios';

import {
  HttpTransportError,
  HttpTransportPhase
} from '@/data/protocols/http/adapters';

// Failures that only happen before any byte of the request leaves: name
// resolution, refused or unreachable connection and certificate validation in
// the handshake. ETIMEDOUT, ECONNRESET, EPIPE and ECONNABORTED stay out: they
// can happen after the request was sent.
const BEFORE_SEND_CODES = new Set([
  'ENOTFOUND',
  'EAI_AGAIN',
  'ECONNREFUSED',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ERR_INVALID_URL',
  'ERR_BAD_OPTION',
  'ERR_BAD_OPTION_VALUE',
  'ERR_TLS_CERT_ALTNAME_INVALID',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'CERT_HAS_EXPIRED'
]);

type TransportFailure = {
  code?: unknown;
  name?: unknown;
  isAxiosError?: unknown;
  request?: { _redirectable?: { _redirectCount?: number } } & {
    _redirectCount?: number;
  };
};

// After a redirect the first request was already delivered.
const wasRedirected = ({ request }: TransportFailure) =>
  Boolean(request?._redirectCount ?? request?._redirectable?._redirectCount);

const classifyPhase = (error: TransportFailure): HttpTransportPhase => {
  if (wasRedirected(error)) return 'UNKNOWN';

  if (typeof error.code === 'string' && BEFORE_SEND_CODES.has(error.code)) {
    return 'BEFORE_SEND';
  }

  // An axios error without a request: nothing was dispatched.
  if (error.isAxiosError === true && !error.request) return 'BEFORE_SEND';

  return 'UNKNOWN';
};

export const toTransportError = (error: unknown) => {
  const failure = error as TransportFailure;
  // Aborting does not prove the request was not sent.
  const aborted = isCancel(error);

  return new HttpTransportError(aborted ? 'ABORTED_REQUEST' : 'REQUEST_ERROR', {
    phase: aborted ? 'UNKNOWN' : classifyPhase(failure),
    code: typeof failure.code === 'string' ? failure.code : undefined,
    name: typeof failure.name === 'string' ? failure.name : undefined
  });
};
