import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { renewToken, tokenFields } from '../src/auth.js';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test('expiring token: keeps the refresh token and both expiry times', () => {
  const now = 1_000_000;
  const f = tokenFields({ access_token: 'ghu_a', expires_in: 28800, refresh_token: 'ghr_b', refresh_token_expires_in: 15897600 }, now);
  assert.deepEqual(f, { token: 'ghu_a', refreshToken: 'ghr_b', expiresAt: now + 28_800_000, refreshExpiresAt: now + 15_897_600_000 });
});

test('non-expiring token: no refresh token, no expiry', () => {
  assert.deepEqual(tokenFields({ access_token: 'gho_a' }), { token: 'gho_a', refreshToken: null, expiresAt: null, refreshExpiresAt: null });
});

test('renewal sends the refresh grant without a client secret', async () => {
  let sent;
  globalThis.fetch = async (url, init) => {
    sent = { url, params: Object.fromEntries(new URLSearchParams(init.body)) };
    return new Response(JSON.stringify({ access_token: 'ghu_new', expires_in: 28800, refresh_token: 'ghr_new', refresh_token_expires_in: 15897600 }));
  };
  const f = await renewToken('client123', 'ghr_old');
  assert.equal(sent.url, 'https://github.com/login/oauth/access_token');
  assert.deepEqual(sent.params, { client_id: 'client123', grant_type: 'refresh_token', refresh_token: 'ghr_old' });
  assert.equal(f.token, 'ghu_new');
  assert.equal(f.refreshToken, 'ghr_new');
});

test('rejected refresh token asks the user to sign in again', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'bad_refresh_token' }));
  await assert.rejects(renewToken('client123', 'ghr_used'), e => e.status === 401 && /Sign in again/.test(e.message));
});
