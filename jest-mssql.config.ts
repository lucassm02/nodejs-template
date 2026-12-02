import config from './jest.config';

// Suites that need a real SQL Server (Docker or TEST_MSSQL_*). They stay out of
// the default run so that `yarn test` works without Docker.
const jestMssqlConfig = {
  ...config,
  testMatch: ['**/test/**/*.mssql.spec.ts'],
  testPathIgnorePatterns: ['/node_modules/'],
  testTimeout: 200_000
};

export default jestMssqlConfig;
