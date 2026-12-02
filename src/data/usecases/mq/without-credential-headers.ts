// Compared without case, dashes or underscores: consumed headers arrive in
// camelCase (proxyAuthorization, xApiKey).
const CREDENTIAL_HEADERS = [
  'authorization',
  'proxyauthorization',
  'cookie',
  'xapikey'
];

const isCredential = (name: string) =>
  CREDENTIAL_HEADERS.includes(name.toLowerCase().replace(/[-_]/g, ''));

const strip = (headers: unknown) =>
  headers && typeof headers === 'object'
    ? Object.fromEntries(
        Object.entries(headers).filter(([name]) => !isCredential(name))
      )
    : headers;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Payload = Record<string, any> | undefined;

// A copy of a consumed payload without credential headers, for what is stored.
export const withoutCredentialHeaders = (payload: Payload): Payload => {
  if (!payload) return payload;

  return {
    ...payload,
    ...(payload.headers && { headers: strip(payload.headers) }),
    ...(payload.properties?.headers && {
      properties: {
        ...payload.properties,
        headers: strip(payload.properties.headers)
      }
    })
  };
};
