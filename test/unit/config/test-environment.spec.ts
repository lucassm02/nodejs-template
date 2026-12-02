import path from 'path';

describe('Jest environment', () => {
  it('points dotenv at the versioned .env.test', () => {
    expect(process.env.DOTENV_CONFIG_PATH).toBe(
      path.resolve(__dirname, '../../../.env.test')
    );
  });
});
