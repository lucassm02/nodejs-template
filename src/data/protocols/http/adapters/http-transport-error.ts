// BEFORE_SEND: the failure proves no byte of the request reached the server, so
// sending it again is safe. UNKNOWN: any other failure without a response
// (timeout, reset, abort): the server may have received it.
export type HttpTransportPhase = 'BEFORE_SEND' | 'UNKNOWN';

export type HttpTransportEvidence = {
  phase: HttpTransportPhase;
  code?: string;
  name?: string;
};

// Keeps the messages callers already match (REQUEST_ERROR, ABORTED_REQUEST) and
// adds redacted evidence: no URL, header, body or original message.
export class HttpTransportError extends Error {
  constructor(
    message: string,
    readonly evidence: HttpTransportEvidence
  ) {
    super(message);
    this.name = 'HttpTransportError';
  }
}
