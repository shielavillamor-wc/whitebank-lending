import { validateEnv } from './env';

const base = { DATABASE_URL: 'postgres://x/y', JWT_SECRET: 'a'.repeat(32) };

describe('validateEnv', () => {
  it('accepts a 32+ character secret and applies defaults', () => {
    expect(validateEnv(base)).toMatchObject({ API_PORT: 4000, LOGIN_RATE_LIMIT: 10, CORS_ORIGINS: ['http://localhost:3000'] });
  });

  it.each([
    ['missing', undefined],
    ['too short', 'a'.repeat(31)],
    ['the old example placeholder', 'replace-with-a-long-random-string-xxxxxxxx'],
  ])('rejects a JWT_SECRET that is %s', (_label, secret) => {
    expect(() => validateEnv({ ...base, JWT_SECRET: secret })).toThrow(/JWT_SECRET/);
  });

  it('defaults and validates the simulator settings', () => {
    expect(validateEnv(base)).toMatchObject({ PROVIDER_TIMEOUT_MS: 2000, SIMULATOR_CONTROLS_ENABLED: true });
    expect(validateEnv({ ...base, PROVIDER_TIMEOUT_MS: '200', SIMULATOR_CONTROLS_ENABLED: 'false' })).toMatchObject({
      PROVIDER_TIMEOUT_MS: 200, SIMULATOR_CONTROLS_ENABLED: false,
    });
    expect(() => validateEnv({ ...base, PROVIDER_TIMEOUT_MS: '-1' })).toThrow(/PROVIDER_TIMEOUT_MS/);
    expect(() => validateEnv({ ...base, SIMULATOR_CONTROLS_ENABLED: 'maybe' })).toThrow(/SIMULATOR_CONTROLS_ENABLED/);
  });

  it('splits CORS_ORIGIN into a list', () => {
    expect(validateEnv({ ...base, CORS_ORIGIN: 'https://a.test, https://b.test' }).CORS_ORIGINS).toEqual(['https://a.test', 'https://b.test']);
  });
});
