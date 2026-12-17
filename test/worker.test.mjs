import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';

import {
  createWorker,
  exchangeCode,
  verifyWebhookSignature,
  normalizeTokenRecord,
  SERVICE_NAME,
  SERVICE_VERSION,
  DEFAULT_TOKEN_URL,
} from '../src/worker.js';
import { scanPublicCopy } from '../scripts/wording-scan.mjs';

const CLIENT_ID = 'client-id-value';
const CLIENT_SECRET = 'client-secret-value';
const APP_ID = 'app-id-value';
const LOCATION_ID = 'loc-123';
const COMPANY_ID = 'comp-123';

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function makeKv() {
  const store = new Map();
  return {
    store,
    async get(key, type) {
      const value = store.get(key);
      if (value === undefined) return null;
      return type === 'json' ? JSON.parse(value) : value;
    },
    async put(key, value) {
      store.set(key, value);
    },
    async delete(key) {
      store.delete(key);
    },
  };
}

function tokenPayload(overrides = {}) {
  return {
    access_token: 'access-token-1',
    token_type: 'Bearer',
    expires_in: 86399,
    refresh_token: 'refresh-token-1',
    scope: 'oauth.write',
    refreshTokenId: 'rt-1',
    userType: 'Location',
    companyId: COMPANY_ID,
    locationId: LOCATION_ID,
    userId: 'user-1',
    ...overrides,
  };
}

function makeWorker({ tokenStatus = 200, tokenBody, refreshStatus = 200, refreshBody, uninstallStatus = 200 } = {}) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const body = init?.body && typeof init.body === 'string' ? JSON.parse(init.body) : null;
    calls.push({ url, method: init.method || 'GET', headers: init.headers || {}, body });
    if (url === DEFAULT_TOKEN_URL) {
      if (body?.grant_type === 'refresh_token') {
        if (refreshStatus !== 200) return jsonResponse({ error: 'invalid_grant' }, refreshStatus);
        return jsonResponse(refreshBody ?? tokenPayload({ access_token: 'access-token-2', refresh_token: 'refresh-token-2' }));
      }
      if (tokenStatus !== 200) return jsonResponse(tokenBody ?? { error: 'invalid_grant' }, tokenStatus);
      return jsonResponse(tokenBody ?? tokenPayload());
    }
    if (url.includes('/marketplace/app/') && url.endsWith('/installations')) {
      if (uninstallStatus !== 200) return jsonResponse({ message: 'error' }, uninstallStatus);
      return jsonResponse({ success: true });
    }
    return jsonResponse({ ok: false }, 404);
  };
  const kv = makeKv();
  const env = { GHL_CLIENT_ID: CLIENT_ID, GHL_CLIENT_SECRET: CLIENT_SECRET, GHL_APP_ID: APP_ID, GHL_KV: kv };
  return { worker: createWorker({ fetchImpl }), env, calls, kv, fetchImpl };
}

async function installAndGetState(worker, env) {
  const res = await worker.fetch(new Request('https://app.example/install'), env);
  assert.equal(res.status, 302);
  const location = res.headers.get('location');
  return { location, state: new URL(location).searchParams.get('state') };
}

test('health check reports service and configuration', async () => {
  const { worker, env } = makeWorker();
  const res = await worker.fetch(new Request('https://app.example/health'), env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.service, SERVICE_NAME);
  assert.equal(body.version, SERVICE_VERSION);
  assert.equal(body.configured, true);
});

test('landing page mentions app name, Rewuu, privacy link and disclaimer', async () => {
  const { worker, env } = makeWorker();
  const res = await worker.fetch(new Request('https://app.example/'), env);
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.match(text, /Rewuu Feedback Forms/);
  assert.match(text, /AI customer feedback software/);
  assert.match(text, /https:\/\/rewuu\.com\/privacy/);
  assert.match(text, /not affiliated with or endorsed by HighLevel/);
});

test('install redirects to the HighLevel install URL with state', async () => {
  const { worker, env, kv } = makeWorker();
  const { location, state } = await installAndGetState(worker, env);
  const url = new URL(location);
  assert.equal(url.origin + url.pathname, 'https://marketplace.gohighlevel.com/oauth/chooselocation');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('client_id'), CLIENT_ID);
  assert.equal(url.searchParams.get('redirect_uri'), 'https://app.example/oauth/callback');
  assert.equal(url.searchParams.get('scope'), 'oauth.write');
  assert.ok(state && state.length > 10);
  assert.equal(kv.store.get(`state:${state}`), '1');
});

test('callback exchanges the code, stores the installation and shows the connected page', async () => {
  const { worker, env, calls, kv } = makeWorker();
  const { state } = await installAndGetState(worker, env);
  const res = await worker.fetch(new Request(`https://app.example/oauth/callback?code=abc123&state=${state}`), env);
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.match(text, /Rewuu Feedback Forms is connected/);

  const tokenCall = calls.find((c) => c.url === DEFAULT_TOKEN_URL);
  assert.ok(tokenCall);
  assert.equal(tokenCall.method, 'POST');
  assert.equal(tokenCall.body.client_id, CLIENT_ID);
  assert.equal(tokenCall.body.client_secret, CLIENT_SECRET);
  assert.equal(tokenCall.body.grant_type, 'authorization_code');
  assert.equal(tokenCall.body.code, 'abc123');
  assert.equal(tokenCall.body.user_type, 'Location');
  assert.equal(tokenCall.body.redirect_uri, 'https://app.example/oauth/callback');

  const stored = JSON.parse(kv.store.get(`install:${LOCATION_ID}`));
  assert.equal(stored.accessToken, 'access-token-1');
  assert.equal(stored.refreshToken, 'refresh-token-1');
  assert.equal(stored.locationId, LOCATION_ID);
  assert.equal(stored.companyId, COMPANY_ID);
  assert.ok(stored.expiresAt > Date.now());
  assert.equal(kv.store.has(`state:${state}`), false);
});

test('callback without state (Marketplace Install button) still connects', async () => {
  const { worker, env, kv } = makeWorker();
  const res = await worker.fetch(new Request('https://app.example/oauth/callback?code=abc123'), env);
  assert.equal(res.status, 200);
  assert.ok(kv.store.has(`install:${LOCATION_ID}`));
});

test('callback with an unknown state is rejected before any token exchange', async () => {
  const { worker, env, calls } = makeWorker();
  const res = await worker.fetch(new Request('https://app.example/oauth/callback?code=abc123&state=unknown'), env);
  assert.equal(res.status, 400);
  assert.equal(calls.length, 0);
  assert.match(await res.text(), /install link has expired/);
});

test('callback without a code explains where to install the app', async () => {
  const { worker, env, calls } = makeWorker();
  const res = await worker.fetch(new Request('https://app.example/oauth/callback'), env);
  assert.equal(res.status, 400);
  assert.equal(calls.length, 0);
  assert.match(await res.text(), /Open this app from GoHighLevel/);
});

test('callback reports a token exchange failure', async () => {
  const { worker, env } = makeWorker({ tokenStatus: 400, tokenBody: { error: 'invalid_grant' } });
  const res = await worker.fetch(new Request('https://app.example/oauth/callback?code=expired'), env);
  assert.equal(res.status, 502);
  assert.match(await res.text(), /Could not complete the connection/);
});

test('callback reports missing app configuration', async () => {
  const { worker } = makeWorker();
  const res = await worker.fetch(new Request('https://app.example/oauth/callback?code=abc123'), {});
  assert.equal(res.status, 500);
});

test('custom page is frameable and links to Rewuu', async () => {
  const { worker, env, kv } = makeWorker();
  kv.store.set(`install:${LOCATION_ID}`, JSON.stringify({ locationId: LOCATION_ID }));
  const res = await worker.fetch(new Request(`https://app.example/app?location_id=${LOCATION_ID}`), env);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-frame-options'), null);
  assert.match(res.headers.get('content-security-policy') || '', /frame-ancestors 'self' https:/);
  const text = await res.text();
  assert.match(text, /https:\/\/rewuu\.com/);
  assert.match(text, /Open Rewuu/);
  assert.match(text, new RegExp(`/disconnect\\?locationId=${LOCATION_ID}`));
});

test('custom page works without a location id', async () => {
  const { worker, env } = makeWorker();
  const res = await worker.fetch(new Request('https://app.example/app'), env);
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.match(text, /Open Rewuu/);
  assert.doesNotMatch(text, /Disconnect Rewuu Feedback Forms/);
});

test('disconnect confirmation explains what is removed', async () => {
  const { worker, env, kv } = makeWorker();
  kv.store.set(`install:${LOCATION_ID}`, JSON.stringify(normalizeTokenRecord(tokenPayload())));
  const res = await worker.fetch(new Request(`https://app.example/disconnect?locationId=${LOCATION_ID}`), env);
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.match(text, /Disconnect Rewuu Feedback Forms/);
  assert.match(text, /What access is removed/);
  assert.match(text, /access token/);
});

test('POST disconnect calls the HighLevel Uninstall API and deletes the record', async () => {
  const { worker, env, calls, kv } = makeWorker();
  kv.store.set(`install:${LOCATION_ID}`, JSON.stringify(normalizeTokenRecord(tokenPayload())));
  const form = new URLSearchParams({ locationId: LOCATION_ID });
  const res = await worker.fetch(new Request('https://app.example/disconnect', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: form,
  }), env);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /Rewuu Feedback Forms is disconnected/);

  const uninstall = calls.find((c) => c.url.includes('/marketplace/app/'));
  assert.ok(uninstall);
  assert.equal(uninstall.method, 'DELETE');
  assert.equal(uninstall.url, `https://services.leadconnectorhq.com/marketplace/app/${APP_ID}/installations`);
  assert.equal(uninstall.headers.authorization, 'Bearer access-token-1');
  assert.equal(uninstall.headers.version, 'v3');
  assert.equal(uninstall.body.locationId, LOCATION_ID);
  assert.equal(kv.store.has(`install:${LOCATION_ID}`), false);
});

test('POST disconnect refreshes an expired token first', async () => {
  const { worker, env, calls, kv } = makeWorker();
  const expired = normalizeTokenRecord(tokenPayload(), Date.now() - 2 * 86400 * 1000);
  kv.store.set(`install:${LOCATION_ID}`, JSON.stringify(expired));
  const form = new URLSearchParams({ locationId: LOCATION_ID });
  const res = await worker.fetch(new Request('https://app.example/disconnect', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: form,
  }), env);
  assert.equal(res.status, 200);
  const refresh = calls.find((c) => c.url === DEFAULT_TOKEN_URL);
  assert.ok(refresh);
  assert.equal(refresh.body.grant_type, 'refresh_token');
  assert.equal(refresh.body.refresh_token, 'refresh-token-1');
  const uninstall = calls.find((c) => c.url.includes('/marketplace/app/'));
  assert.equal(uninstall.headers.authorization, 'Bearer access-token-2');
});

test('POST disconnect for an unknown installation is a friendly no-op', async () => {
  const { worker, env, calls } = makeWorker();
  const form = new URLSearchParams({ locationId: 'unknown' });
  const res = await worker.fetch(new Request('https://app.example/disconnect', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: form,
  }), env);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /not connected/);
  assert.equal(calls.length, 0);
});

test('POST disconnect reports an uninstall API failure', async () => {
  const { worker, env, kv } = makeWorker({ uninstallStatus: 500 });
  kv.store.set(`install:${LOCATION_ID}`, JSON.stringify(normalizeTokenRecord(tokenPayload())));
  const form = new URLSearchParams({ locationId: LOCATION_ID });
  const res = await worker.fetch(new Request('https://app.example/disconnect', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: form,
  }), env);
  assert.equal(res.status, 502);
  assert.ok(kv.store.has(`install:${LOCATION_ID}`));
});

test('webhook verifies the Ed25519 signature and handles UNINSTALL', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
  const fetchImpl = async () => jsonResponse({ ok: true });
  const worker = createWorker({ fetchImpl, webhookPublicKeys: [publicPem] });
  const kv = makeKv();
  kv.store.set(`install:${LOCATION_ID}`, '{}');
  const env = { GHL_KV: kv };

  const raw = JSON.stringify({ type: 'UNINSTALL', appId: APP_ID, locationId: LOCATION_ID });
  const signature = sign(null, Buffer.from(raw), privateKey).toString('base64');
  const res = await worker.fetch(new Request('https://app.example/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-ghl-signature': signature },
    body: raw,
  }), env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.type, 'UNINSTALL');
  assert.equal(kv.store.has(`install:${LOCATION_ID}`), false);
});

test('webhook rejects a missing or invalid signature', async () => {
  const { publicKey } = generateKeyPairSync('ed25519');
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
  const worker = createWorker({ fetchImpl: async () => jsonResponse({}), webhookPublicKeys: [publicPem] });
  const raw = JSON.stringify({ type: 'UNINSTALL', locationId: LOCATION_ID });

  const missing = await worker.fetch(new Request('https://app.example/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: raw,
  }), {});
  assert.equal(missing.status, 401);

  const invalid = await worker.fetch(new Request('https://app.example/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-ghl-signature': 'AAAA' },
    body: raw,
  }), {});
  assert.equal(invalid.status, 401);
});

test('verifyWebhookSignature accepts a valid signature and rejects tampering', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
  const raw = '{"type":"INSTALL"}';
  const signature = sign(null, Buffer.from(raw), privateKey).toString('base64');
  assert.equal(await verifyWebhookSignature(raw, signature, [publicPem]), true);
  assert.equal(await verifyWebhookSignature(raw + ' ', signature, [publicPem]), false);
  assert.equal(await verifyWebhookSignature(raw, 'N/A', [publicPem]), false);
});

test('unknown paths return 404 JSON', async () => {
  const { worker, env } = makeWorker();
  const res = await worker.fetch(new Request('https://app.example/nope'), env);
  assert.equal(res.status, 404);
});

test('exchangeCode handles a non-JSON error response', async () => {
  const result = await exchangeCode({
    fetchImpl: async () => new Response('bad gateway', { status: 502 }),
    tokenUrl: DEFAULT_TOKEN_URL,
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    code: 'x',
    redirectUri: 'https://app.example/oauth/callback',
  });
  assert.equal(result.ok, false);
});

test('public copy passes the wording scan', async () => {
  const findings = await scanPublicCopy(new URL('..', import.meta.url).pathname);
  assert.deepEqual(findings, []);
});
