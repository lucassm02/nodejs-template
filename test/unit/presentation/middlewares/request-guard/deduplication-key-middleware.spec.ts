import { DbRegisterDeduplicationKey } from '@/data/usecases/db/request-guard';
import { DeduplicationKeyMiddleware } from '@/presentation/middlewares';

const makeSut = ({ inserted = true } = {}) => {
  const insertKey = jest.fn().mockResolvedValue(inserted);
  const errorHandler = { handle: jest.fn() };
  const next = jest.fn();
  const middleware = new DeduplicationKeyMiddleware(
    new DbRegisterDeduplicationKey({ insertKey }),
    errorHandler,
    'POST /orders'
  );
  const run = (headers: object) =>
    middleware.handle({ headers } as never, [{}, jest.fn()] as never, next);

  return { run, insertKey, errorHandler, next };
};

describe('DeduplicationKeyMiddleware', () => {
  it('does nothing without the header', async () => {
    const { run, insertKey, next } = makeSut();

    await run({});

    expect(insertKey).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalled();
  });

  it('registers the hash of a new key and advances', async () => {
    const { run, insertKey, next } = makeSut();

    await run({ 'deduplication-key': 'abc' });

    expect(insertKey).toHaveBeenCalledWith({
      ownerId: '',
      route: 'POST /orders',
      keyHash: expect.stringMatching(/^[a-f0-9]{64}$/)
    });
    expect(next).toHaveBeenCalled();
  });

  it('answers 409 to a key already used', async () => {
    const { run, next } = makeSut({ inserted: false });

    await expect(run({ 'deduplication-key': 'abc' })).resolves.toMatchObject({
      statusCode: 409
    });
    expect(next).not.toHaveBeenCalled();
  });

  it.each(['', 'a b', 'x'.repeat(256)])('answers 400 to %p', async (key) => {
    const { run } = makeSut();

    await expect(run({ 'deduplication-key': key })).resolves.toMatchObject({
      statusCode: 400
    });
  });

  it('answers 503 when the key cannot be registered', async () => {
    const { run, insertKey, errorHandler, next } = makeSut();
    insertKey.mockRejectedValue(new Error('down'));

    await expect(run({ 'deduplication-key': 'abc' })).resolves.toMatchObject({
      statusCode: 503
    });
    expect(errorHandler.handle).toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });
});
