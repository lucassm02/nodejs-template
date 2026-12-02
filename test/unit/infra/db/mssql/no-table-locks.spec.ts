import { readFileSync, readdirSync, statSync } from 'fs';
import path from 'path';

// Guard: the application never locks a whole table. Records are serialized with
// an application lock (acquireTransactionLock) that is bounded in time and owned
// by the transaction. This test scans src (without comments) and fails if any of
// these come back:
// - a table or page lock hint, or a pessimistic isolation level;
// - sp_getapplock without @LockTimeout, above 15 s or owned by the session;
// - a hand-written UPDATE/DELETE bounded neither by a key nor by TOP, which on
//   thousands of rows escalates to a table lock.

const SRC = path.resolve(__dirname, '../../../../../src');
const MAX_LOCK_TIMEOUT_MS = 15_000;

type Source = { file: string; code: string };

const filesOf = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return filesOf(full);
    return full.endsWith('.ts') ? [full] : [];
  });

// TS comments (/* */ and //, without cutting URLs) and SQL ones (--).
const withoutComments = (source: string) =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
    .replace(/--.*$/gm, '');

const lineOf = (code: string, index: number) =>
  code.slice(0, index).split('\n').length;

const FORBIDDEN = [
  /\bTABLOCKX?\b/i,
  /\bPAGLOCK\b/i,
  /\bHOLDLOCK\b/i,
  /\bUPDLOCK\b/i,
  /\bXLOCK\b/i,
  /\bSERIALIZABLE\b/i,
  /\bREPEATABLE\s*READ\b/i,
  /\bREADCOMMITTEDLOCK\b/i,
  /\bLOCK_ESCALATION\b/i,
  /\.\s*for(Update|Share|NoKeyUpdate|KeyShare)\s*\(/,
  /isolationLevel\s*:/
];

const forbiddenHints = ({ file, code }: Source) =>
  FORBIDDEN.flatMap((pattern) => {
    const match = pattern.exec(code);
    return match ? [`${file}:${lineOf(code, match.index)} ${match[0]}`] : [];
  });

const appLocksOf = ({ file, code }: Source) =>
  [...code.matchAll(/sp_getapplock\s+@Resource/gi)].map((match) => ({
    where: `${file}:${lineOf(code, match.index!)}`,
    // The call goes up to the end of the statement.
    call: code.slice(match.index, match.index! + 400).split(/;|`/)[0],
    code
  }));

// A literal limit, or a `${name}` that is either a constant of the file or the
// timeoutMs that acquireTransactionLock validates.
const hasBoundedTimeout = (call: string, code: string) => {
  const value = /@LockTimeout\s*=\s*(?:(\d[\d_]*)|\$\{(\w+)\})/i.exec(call);
  if (!value) return false;

  const [, literal, name] = value;
  if (literal) return Number(literal.replace(/_/g, '')) <= MAX_LOCK_TIMEOUT_MS;
  if (name === 'timeoutMs') return code.includes('INVALID_LOCK_TIMEOUT');

  const constant = new RegExp(`const ${name}\\s*=\\s*([\\d_]+)`).exec(code);
  return (
    !!constant && Number(constant[1].replace(/_/g, '')) <= MAX_LOCK_TIMEOUT_MS
  );
};

const unboundedAppLocks = (source: Source) =>
  appLocksOf(source)
    .filter(({ call, code }) => !hasBoundedTimeout(call, code))
    .map(({ where }) => where);

const sessionAppLocks = (source: Source) =>
  appLocksOf(source)
    .filter(({ call }) => !/@LockOwner\s*=\s*'Transaction'/i.test(call))
    .map(({ where }) => where);

const KEY_EQUALITY = /\bWHERE\b[\s\S]*?\b\w*(_id|hash|key|uuid)\s*(=|IN\b)/i;

const writesOf = ({ code }: Source) =>
  [
    ...code.matchAll(
      /\b(UPDATE\s+(?!TOP\b)[\w.[\]$@{}]+\s+SET\b|DELETE\s+(?!TOP\b)FROM\b)[\s\S]*?(?=`|;|$)/gi
    )
  ].map((match) => ({ statement: match[0], index: match.index! }));

const unboundedWrites = (source: Source) =>
  writesOf(source)
    .filter(({ statement, index }) => {
      // The target of a CTE limited by TOP (a queue claimed in batches).
      const before = source.code.slice(Math.max(0, index - 600), index);
      const cteWithTop = /WITH\s+\w+\s+AS\s*\(\s*SELECT\s+TOP\b/i.test(before);
      return !cteWithTop && !KEY_EQUALITY.test(statement);
    })
    .map(({ index }) => `${source.file}:${lineOf(source.code, index)}`);

const sample = (code: string): Source => ({
  file: 'sample.ts',
  code: withoutComments(code)
});

describe('no table locks in the application', () => {
  const files: Source[] = filesOf(SRC).map((file) => ({
    file: path.relative(SRC, file),
    code: withoutComments(readFileSync(file, 'utf8'))
  }));

  it('has no table lock hint nor pessimistic isolation level', () => {
    expect(files.flatMap(forbiddenHints)).toEqual([]);
  });

  it('gives every sp_getapplock a low time limit', () => {
    expect(files.flatMap(appLocksOf).length).toBeGreaterThan(0);
    expect(files.flatMap(unboundedAppLocks)).toEqual([]);
  });

  it('ties every sp_getapplock to the transaction (never to the session)', () => {
    expect(files.flatMap(sessionAppLocks)).toEqual([]);
  });

  it('bounds every hand-written UPDATE/DELETE by key or by TOP', () => {
    expect(files.flatMap(unboundedWrites)).toEqual([]);
  });
});

// The detectors must flag what they forbid: without this, a wrong regex would
// pass silently.
describe('no table locks: the detectors catch what they forbid', () => {
  it.each([
    ['SELECT * FROM t WITH (TABLOCKX)'],
    ['SELECT * FROM t WITH (UPDLOCK, HOLDLOCK) WHERE id = ?'],
    ['SET TRANSACTION ISOLATION LEVEL SERIALIZABLE'],
    ["db('t').where('id', 1).forUpdate()"],
    ["knex.transaction({ isolationLevel: 'repeatable read' })"]
  ])('flags %p', (code) => {
    expect(
      forbiddenHints(sample(`const q = \`${code}\`;`)).length
    ).toBeGreaterThan(0);
  });

  it('ignores the hints named in comments and NOLOCK/ROWLOCK', () => {
    const code = sample(
      '// replaced the UPDLOCK, HOLDLOCK\nconst q = `SELECT 1 FROM t WITH (NOLOCK) JOIN u WITH (ROWLOCK) ON 1=1`;'
    );

    expect(forbiddenHints(code)).toEqual([]);
  });

  it.each([
    [
      "const q = `EXEC @r = sp_getapplock @Resource = ?, @LockOwner = 'Transaction'; SELECT @r`;"
    ],
    [
      "const q = `EXEC @r = sp_getapplock @Resource = ?, @LockOwner = 'Transaction', @LockTimeout = 300000;`;"
    ],
    [
      "const q = `EXEC @r = sp_getapplock @Resource = ?, @LockOwner = 'Transaction', @LockTimeout = -1;`;"
    ]
  ])('flags a sp_getapplock without a low limit: %p', (code) => {
    expect(unboundedAppLocks(sample(code))).toHaveLength(1);
  });

  it('flags a sp_getapplock owned by the session', () => {
    const code = sample(
      "const q = `EXEC @r = sp_getapplock @Resource = ?, @LockOwner = 'Session', @LockTimeout = 0;`;"
    );

    expect(sessionAppLocks(code)).toHaveLength(1);
  });

  it('accepts a sp_getapplock with a literal or constant limit up to 15 s', () => {
    const literal = sample(
      "const q = `EXEC @r = sp_getapplock @Resource = ?, @LockOwner = 'Transaction', @LockTimeout = 15000;`;"
    );
    const constant = sample(
      // eslint-disable-next-line no-template-curly-in-string -- the sample is source code with a template literal
      "const LIMIT = 10_000;\nconst q = `EXEC @r = sp_getapplock @Resource = ?, @LockOwner = 'Transaction', @LockTimeout = ${LIMIT};`;"
    );

    expect(unboundedAppLocks(literal)).toEqual([]);
    expect(unboundedAppLocks(constant)).toEqual([]);
  });

  it('flags a mass UPDATE/DELETE and accepts the ones bounded by key or TOP', () => {
    expect(
      unboundedWrites(
        sample('const q = `UPDATE t SET counter = 0 WHERE counter > 0`;')
      )
    ).toHaveLength(1);
    expect(
      unboundedWrites(sample('const q = `DELETE FROM t WHERE created_at < ?`;'))
    ).toHaveLength(1);
    expect(
      unboundedWrites(
        sample(
          'const a = `UPDATE t SET v = 1 WHERE order_id = ?`;\n' +
            'const b = `UPDATE TOP (1000) t SET counter = 0 WHERE counter > 0`;\n' +
            'const c = `WITH due AS (SELECT TOP (?) * FROM t WHERE x = 1) UPDATE due SET y = 2`;'
        )
      )
    ).toEqual([]);
  });
});
