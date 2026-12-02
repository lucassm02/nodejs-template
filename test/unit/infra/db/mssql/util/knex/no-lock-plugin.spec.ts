import { CustomKnex } from '@/infra/db/mssql/util/knex/custom-knex';

// A single instance: the plugins register QueryBuilder methods when it is built
// and reject a second registration.
const connection = CustomKnex.getInstance().getKnex()({ client: 'mssql' });
const makeSut = () => connection;

describe('noLockPlugin (MSSQL)', () => {
  const RAW_JOIN = 'INNER JOIN [b] WITH (NOLOCK) ON [b].[id] = [a].[id]';

  it('keeps a joinRaw chained after noLock() as written', () => {
    const sut = makeSut();

    const sql = sut('a').noLock().joinRaw(RAW_JOIN).toQuery();

    expect(sql).toBe(`select * from [a] WITH (NOLOCK) ${RAW_JOIN}`);
  });

  it('keeps a joinRaw chained before noLock() as written', () => {
    const sut = makeSut();

    const sql = sut('a').joinRaw(RAW_JOIN).noLock().toQuery();

    expect(sql).toBe(`select * from [a] WITH (NOLOCK) ${RAW_JOIN}`);
  });

  it('adds NOLOCK to named joins chained after noLock()', () => {
    const sut = makeSut();

    const sql = sut('a')
      .noLock()
      .innerJoin('b', 'b.id', 'a.id')
      .leftJoin('c', 'c.id', 'a.id')
      .toQuery();

    expect(sql).toBe(
      'select * from [a] WITH (NOLOCK) ' +
        'inner join [b] WITH (NOLOCK) on [b].[id] = [a].[id] ' +
        'left join [c] WITH (NOLOCK) on [c].[id] = [a].[id]'
    );
  });

  it('adds NOLOCK to named joins chained before noLock()', () => {
    const sut = makeSut();

    const sql = sut('a')
      .innerJoin('b', 'b.id', 'a.id')
      .leftJoin('c as x', 'x.id', 'a.id')
      .noLock()
      .toQuery();

    expect(sql).toBe(
      'select * from [a] WITH (NOLOCK) ' +
        'inner join [b] WITH (NOLOCK) on [b].[id] = [a].[id] ' +
        'left join [c] as [x] WITH (NOLOCK) on [x].[id] = [a].[id]'
    );
  });

  it('keeps joinRaw intact while hinting named joins chained before noLock()', () => {
    const sut = makeSut();

    const sql = sut('a')
      .innerJoin('c', 'c.id', 'a.id')
      .joinRaw(RAW_JOIN)
      .noLock()
      .toQuery();

    expect(sql).toBe(
      'select * from [a] WITH (NOLOCK) ' +
        `inner join [c] WITH (NOLOCK) on [c].[id] = [a].[id] ${RAW_JOIN}`
    );
  });

  it('mixes joinRaw and named joins after noLock()', () => {
    const sut = makeSut();

    const sql = sut('a')
      .noLock()
      .joinRaw(RAW_JOIN)
      .innerJoin('c', 'c.id', 'b.id')
      .toQuery();

    expect(sql).toBe(
      `select * from [a] WITH (NOLOCK) ${RAW_JOIN} ` +
        'inner join [c] WITH (NOLOCK) on [c].[id] = [b].[id]'
    );
  });

  it('applies the hint once when noLock() is called twice in the chain', () => {
    const sut = makeSut();

    const sql = sut('a')
      .noLock()
      .innerJoin('b', 'b.id', 'a.id')
      .where({ id: 1 })
      .first()
      .noLock()
      .toQuery();

    expect(sql).toBe(
      'select top (1) * from [a] WITH (NOLOCK) ' +
        'inner join [b] WITH (NOLOCK) on [b].[id] = [a].[id] where [id] = 1'
    );
  });

  it('applies the hint once when noLock() is called again on a clone', () => {
    const sut = makeSut();

    const sql = sut('a').noLock().clone().noLock().toQuery();

    expect(sql).toBe('select * from [a] WITH (NOLOCK)');
  });
});
