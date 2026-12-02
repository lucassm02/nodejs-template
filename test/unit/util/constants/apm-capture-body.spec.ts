describe('APM_CAPTURE_BODY', () => {
  const captureBodyFor = (value?: string) => {
    let captureBody: string | undefined;
    const previous = process.env.APM_CAPTURE_BODY;

    if (value === undefined) delete process.env.APM_CAPTURE_BODY;
    else process.env.APM_CAPTURE_BODY = value;

    jest.isolateModules(() => {
      // eslint-disable-next-line global-require, @typescript-eslint/no-require-imports
      captureBody = require('@/util/constants/environment').APM.CAPTURE_BODY;
    });

    if (previous === undefined) delete process.env.APM_CAPTURE_BODY;
    else process.env.APM_CAPTURE_BODY = previous;

    return captureBody;
  };

  it.each([undefined, '', 'yes'])('is off for %p', (value) => {
    expect(captureBodyFor(value)).toBe('off');
  });

  it('can be turned on', () => {
    expect(captureBodyFor('errors')).toBe('errors');
  });
});
