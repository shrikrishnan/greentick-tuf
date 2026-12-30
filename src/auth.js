// GitHub OAuth device flow: https://docs.github.com/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps#device-flow
const DEVICE_CODE_URL = 'https://github.com/login/device/code';
const TOKEN_URL = 'https://github.com/login/oauth/access_token';

async function post(url, params, failure = 'Could not start GitHub sign-in') {
  const r = await fetch(url, {
    method: 'POST',
    cache: 'no-store',
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  if (!r.ok) throw new Error(`${failure} (${r.status}). Try again in a minute.`);
  return r.json();
}

// Apps with token expiration send an 8-hour token plus a 6-month refresh token; others send a token that does not expire.
export function tokenFields(t, now = Date.now()) {
  return {
    token: t.access_token,
    refreshToken: t.refresh_token || null,
    expiresAt: t.expires_in ? now + t.expires_in * 1000 : null,
    refreshExpiresAt: t.refresh_token_expires_in ? now + t.refresh_token_expires_in * 1000 : null,
  };
}

// No client secret: GitHub accepts that for tokens that came from the device flow. A refresh token works only once.
export async function renewToken(clientId, refreshToken) {
  const t = await post(TOKEN_URL, { client_id: clientId, grant_type: 'refresh_token', refresh_token: refreshToken }, 'Could not renew the GitHub sign-in');
  if (!t.access_token) {
    const e = new Error('Your GitHub sign-in expired. Sign in again in GreenTick settings.');
    e.status = 401;
    throw e;
  }
  return tokenFields(t);
}

export async function startDeviceFlow(clientId, scope) {
  const d = await post(DEVICE_CODE_URL, { client_id: clientId, scope });
  if (d.error) throw new Error(d.error_description || d.error);
  return d;
}

export async function pollForToken(clientId, device, signal) {
  let interval = (device.interval || 5) * 1000;
  const deadline = Date.now() + device.expires_in * 1000;
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, interval));
    if (signal?.aborted) throw new Error('Sign-in cancelled.');
    const t = await post(TOKEN_URL, {
      client_id: clientId,
      device_code: device.device_code,
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    });
    if (t.access_token) return tokenFields(t);
    if (t.error === 'authorization_pending') continue;
    if (t.error === 'slow_down') {
      interval = (t.interval || interval / 1000 + 5) * 1000;
      continue;
    }
    if (t.error === 'expired_token') break;
    if (t.error === 'access_denied') throw new Error('Sign-in was denied on GitHub.');
    throw new Error(t.error_description || t.error || 'Sign-in failed.');
  }
  throw new Error('The code expired. Start the sign-in again.');
}
