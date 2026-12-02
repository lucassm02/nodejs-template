// Tests never read the local .env of whoever runs them: the `dotenv/config`
// import in src/util/constants/environment.ts loads the versioned .env.test, as
// on CI (where there is no .env). Variables already exported in the shell still
// win, since dotenv does not override them.
process.env.DOTENV_CONFIG_PATH = `${__dirname}/.env.test`;
process.env.NODE_ENV = 'test';
process.env.TZ = 'America/Sao_Paulo';
process.env.SERVER_BASE_URI = '/api/v1';
process.env.API_BASE_URL = '/api/v1';
process.env.DB_CONFIG = 'test';
process.env.ELASTICSEARCH_ENABLED = false;
process.env.APM_ENABLED = false;
process.env.LOGGER_ENABLED = false;
process.env.LOGGER_CONSOLE_LEVEL = 'error';
process.env.LOGGER_DB_ENABLED = false;
