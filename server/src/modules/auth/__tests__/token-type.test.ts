import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getEnv } from '../../../config/env';
import { resetTables } from '../../../test/helpers';
import { cookieOf, getMe, register, testApp } from './http';

const app = testApp();
const env = getEnv();
const secret = env.JWT_ACCESS_SECRET;

beforeEach(resetTables);
afterEach(() => {
  env.JWT_ACCESS_SECRET = secret;
});

describe('tipo de token', () => {
  // Con dos secretos iguales (nada lo impide al configurar) solo el tipo los distingue.
  it('el refresh token, que dura 30 días, no sirve como access token', async () => {
    env.JWT_ACCESS_SECRET = env.JWT_REFRESH_SECRET;
    const res = await register(app);
    const refreshToken = cookieOf(res).slice('refresh_token='.length);
    expect((await getMe(app, res.body.data.accessToken)).status).toBe(200);
    expect((await getMe(app, refreshToken)).status).toBe(401);
  });
});
