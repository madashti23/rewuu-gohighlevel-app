/**
 * Rewuu Feedback Forms — GoHighLevel Marketplace app (Cloudflare Worker, zero dependencies).
 *
 * Routes:
 *   GET  /                    landing page
 *   GET  /health              JSON health check
 *   GET  /install             optional state nonce -> HighLevel OAuth install URL
 *   GET  /oauth/callback      OAuth redirect URL — exchanges the authorization code at
 *                             https://services.leadconnectorhq.com/oauth/token and stores
 *                             the installation in Workers KV
 *   GET  /app                 Custom Page rendered inside HighLevel (left navigation iframe)
 *   GET  /disconnect          disconnect confirmation page
 *   POST /disconnect          calls the HighLevel Uninstall API and removes the stored record
 *   POST /webhook             HighLevel webhook (INSTALL / UNINSTALL), X-GHL-Signature verified
 *
 * Scopes: oauth.write only (required for the Uninstall API).
 */

export const SERVICE_NAME = 'rewuu-gohighlevel-app';
export const SERVICE_VERSION = '1.0.0';
export const APP_NAME = 'Rewuu Feedback Forms';

export const REWUU_SITE_URL = 'https://rewuu.com';
export const REWUU_PRIVACY_URL = 'https://rewuu.com/privacy';
export const SUPPORT_EMAIL = 'madashti23@gmail.com';
export const GITHUB_REPO_URL = 'https://github.com/madashti23/rewuu-gohighlevel-app';

export const DEFAULT_TOKEN_URL = 'https://services.leadconnectorhq.com/oauth/token';
export const DEFAULT_API_BASE = 'https://services.leadconnectorhq.com';
export const DEFAULT_INSTALL_URL = 'https://marketplace.gohighlevel.com/oauth/chooselocation';
export const APP_SCOPES = 'oauth.write';

/** HighLevel webhook signing keys (Ed25519), from the official Webhook docs (2026-12-17). */
export const GHL_WEBHOOK_PUBLIC_KEYS = [
  // New key — used from December 21, 2026, 07:30 UTC
  `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAzhX2Zu2n99HuGVhwjXS13e9gkypdaI/p6YN8XLpFLOY=
-----END PUBLIC KEY-----`,
  // Current key — used until December 21, 2026, 07:30 UTC
  `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAi2HR1srL4o18O8BRa7gVJY7G7bupbN3H9AwJrHCDiOg=
-----END PUBLIC KEY-----`,
];

const BASE_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'self'";
const PAGE_CSP = `${BASE_CSP}; frame-ancestors 'none'`;
// Custom Pages are embedded in a HighLevel iframe; allow framing by HighLevel (https) origins.
const FRAMEABLE_CSP = `${BASE_CSP}; frame-ancestors 'self' https:`;

function json(data, { status = 200 } = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function html(markup, status = 200, csp = PAGE_CSP) {
  return new Response(markup, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'content-security-policy': csp,
    },
  });
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const PAGE_STYLE = `
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
         background: #f6f7fb; color: #16181d; line-height: 1.55; }
  main { max-width: 720px; margin: 0 auto; padding: 48px 20px 64px; }
  main.embedded { padding: 24px 16px 40px; max-width: 640px; }
  .brand { display: flex; align-items: center; gap: 12px; margin-bottom: 24px; }
  .brand img { width: 44px; height: 44px; border-radius: 12px; }
  .brand span { font-weight: 700; font-size: 18px; letter-spacing: -0.01em; }
  .card { background: #fff; border: 1px solid #e4e6eb; border-radius: 18px; padding: 32px; box-shadow: 0 12px 32px rgba(20, 24, 40, 0.06); }
  h1 { margin: 0 0 12px; font-size: 30px; line-height: 1.18; letter-spacing: -0.02em; }
  h2 { margin: 22px 0 10px; font-size: 20px; letter-spacing: -0.01em; }
  ol.steps { margin: 0 0 20px; padding-left: 22px; color: #3a3f4b; }
  ol.steps li { margin-bottom: 8px; }
  p { margin: 0 0 14px; color: #3a3f4b; }
  ul { margin: 0 0 18px; padding-left: 20px; color: #3a3f4b; }
  li { margin-bottom: 6px; }
  .cta { display: inline-block; margin: 10px 0 6px; padding: 13px 22px; border-radius: 12px; background: #4f46e5;
         color: #fff; font-weight: 600; text-decoration: none; }
  .btn { display: inline-block; margin: 10px 8px 6px 0; padding: 12px 20px; border-radius: 12px; border: 1px solid #d0d5dd;
         background: #fff; color: #16181d; font-weight: 600; font-size: 15px; cursor: pointer; text-decoration: none; }
  .btn.danger { background: #b42318; border-color: #b42318; color: #fff; }
  .muted { color: #6b7280; font-size: 14px; }
  .status { display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 999px;
            background: #eef2ff; color: #3730a3; font-size: 14px; font-weight: 600; margin-bottom: 18px; }
  .ok { background: #ecfdf5; color: #065f46; }
  .err { background: #fef2f2; color: #991b1b; }
  a { color: #4f46e5; }
  footer { margin-top: 24px; color: #6b7280; font-size: 14px; }
`;

function page({ title, badge = 'Connected', status = 'ok', body, statusCode = 200, embedded = false }) {
  return html(
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} — ${escapeHtml(APP_NAME)}</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
<main${embedded ? ' class="embedded"' : ''}>
  <div class="brand"><span>Rewuu</span></div>
  <div class="card">
    <div class="status ${status === 'ok' ? 'ok' : 'err'}">${escapeHtml(badge)}</div>
    <h1>${escapeHtml(title)}</h1>
    ${body}
  </div>
  <footer>Rewuu builds AI customer feedback software. <a href="${escapeHtml(REWUU_PRIVACY_URL)}">Privacy policy</a> · <a href="mailto:${escapeHtml(SUPPORT_EMAIL)}">${escapeHtml(SUPPORT_EMAIL)}</a></footer>
</main>
</body>
</html>`,
    statusCode,
    embedded ? FRAMEABLE_CSP : PAGE_CSP,
  );
}

const DISCLAIMER = 'Rewuu Feedback Forms is not affiliated with or endorsed by HighLevel.';

function landingPage() {
  return page({
    title: 'Rewuu Feedback Forms for GoHighLevel',
    badge: 'GoHighLevel Marketplace app',
    body: `
      <p>Rewuu builds AI customer feedback software. Rewuu Feedback Forms turns questions into short, natural conversations: customers answer in their own words and Rewuu follows up on what matters to them.</p>
      <p>Install Rewuu Feedback Forms to open Rewuu from inside your account and share your feedback form link with your customers.</p>
      <ul>
        <li>Open Rewuu Feedback Forms from your account's left navigation</li>
        <li>Share your feedback form link with customers</li>
        <li>Customers answer in their own words</li>
        <li>Free to install and use</li>
      </ul>
      <h2 id="how-it-works">How it works</h2>
      <ol class="steps">
        <li><strong>Install</strong> Rewuu Feedback Forms from the GoHighLevel Marketplace and choose the account to connect.</li>
        <li><strong>Approve access.</strong> The app asks only for the permission it needs to disconnect cleanly.</li>
        <li><strong>Open Rewuu</strong> from the left navigation, create a feedback form and copy its link.</li>
        <li><strong>Share the link</strong> with your customers.</li>
      </ol>
      <a class="cta" href="${escapeHtml(REWUU_SITE_URL)}">Open Rewuu</a>
      <p class="muted">${escapeHtml(DISCLAIMER)} Need help? Email ${escapeHtml(SUPPORT_EMAIL)} — first response within 24 hours.</p>`,
  });
}

function connectedPage({ id } = {}) {
  const disconnect = id
    ? `<p class="muted">To disconnect, <a href="/disconnect?locationId=${encodeURIComponent(id)}">open the disconnect page</a> or use the Rewuu Feedback Forms page in your left navigation.</p>`
    : '';
  return page({
    title: 'Rewuu Feedback Forms is connected',
    body: `
      <p>Your GoHighLevel account is connected to Rewuu Feedback Forms.</p>
      <p>Open Rewuu, create a feedback form and copy its link, then share it with your customers. You can also open Rewuu Feedback Forms from your left navigation at any time.</p>
      <a class="cta" href="${escapeHtml(REWUU_SITE_URL)}">Open Rewuu</a>
      ${disconnect}
      <p class="muted">${escapeHtml(DISCLAIMER)} Need help? Email ${escapeHtml(SUPPORT_EMAIL)} — first response within 24 hours.</p>`,
  });
}

function appPage({ locationId, connected } = {}) {
  const disconnect = locationId && connected
    ? `<p class="muted"><a href="/disconnect?locationId=${encodeURIComponent(locationId)}" target="_top">Disconnect Rewuu Feedback Forms</a></p>`
    : '';
  return page({
    title: 'Rewuu Feedback Forms',
    badge: 'Rewuu Feedback Forms',
    embedded: true,
    body: `
      <p>Rewuu builds AI customer feedback software. Rewuu Feedback Forms turns questions into short, natural conversations: customers answer in their own words and Rewuu follows up on what matters to them.</p>
      <ol class="steps">
        <li>Open Rewuu and sign in.</li>
        <li>Create a feedback form and copy its link.</li>
        <li>Share the link with your customers.</li>
      </ol>
      <a class="cta" href="${escapeHtml(REWUU_SITE_URL)}" target="_blank" rel="noopener">Open Rewuu</a>
      ${disconnect}
      <p class="muted">${escapeHtml(DISCLAIMER)} Need help? Email ${escapeHtml(SUPPORT_EMAIL)} — first response within 24 hours.</p>`,
  });
}

function missingCodePage() {
  return page({
    title: 'Open this app from GoHighLevel',
    badge: 'Install from the Marketplace',
    status: 'err',
    statusCode: 400,
    body: `
      <p>This page is the OAuth redirect URL for Rewuu Feedback Forms. Install the app from the GoHighLevel Marketplace to connect your account.</p>
      <p class="muted">Need help? Email ${escapeHtml(SUPPORT_EMAIL)}.</p>`,
  });
}

function invalidStatePage() {
  return page({
    title: 'This install link has expired',
    badge: 'Not connected',
    status: 'err',
    statusCode: 400,
    body: `
      <p>This install link is no longer valid. Please install Rewuu Feedback Forms again from the GoHighLevel Marketplace.</p>
      <p class="muted">Need help? Email ${escapeHtml(SUPPORT_EMAIL)}.</p>`,
  });
}

function configErrorPage() {
  return page({
    title: 'Setup is not finished',
    badge: 'Not connected',
    status: 'err',
    statusCode: 500,
    body: `
      <p>The app is not configured yet. Please contact ${escapeHtml(SUPPORT_EMAIL)}.</p>`,
  });
}

function connectErrorPage() {
  return page({
    title: 'Could not complete the connection',
    badge: 'Not connected',
    status: 'err',
    statusCode: 502,
    body: `
      <p>We could not connect your GoHighLevel account right now. Please install the app again from the GoHighLevel Marketplace.</p>
      <p class="muted">Need help? Email ${escapeHtml(SUPPORT_EMAIL)}.</p>`,
  });
}

function disconnectPage({ locationId, connected }) {
  if (!connected) {
    return page({
      title: 'Rewuu Feedback Forms is not connected',
      badge: 'Not connected',
      body: `
        <p>This account is not connected to Rewuu Feedback Forms, so there is nothing to disconnect.</p>
        <a class="btn" href="/app${locationId ? `?location_id=${encodeURIComponent(locationId)}` : ''}">Back to Rewuu Feedback Forms</a>`,
    });
  }
  return page({
    title: 'Disconnect Rewuu Feedback Forms',
    badge: 'Disconnect',
    body: `
      <p>Disconnecting removes the app's access to your GoHighLevel account and deletes the access token stored by Rewuu for this connection.</p>
      <ul>
        <li><strong>What access is removed:</strong> the app will no longer be able to open Rewuu from your account, and its stored access token is deleted.</li>
        <li><strong>What is kept:</strong> Rewuu stores only the access token for this connection — no customer data. Your Rewuu account and your forms are not deleted.</li>
        <li><strong>Additional action:</strong> none. You can reinstall the app at any time.</li>
        <li><strong>Billing:</strong> the app is free; there is no subscription to cancel.</li>
      </ul>
      <form method="post" action="/disconnect">
        <input type="hidden" name="locationId" value="${escapeHtml(locationId)}">
        <button class="btn danger" type="submit">Disconnect</button>
        <a class="btn" href="/app?location_id=${encodeURIComponent(locationId)}">Cancel</a>
      </form>`,
  });
}

function disconnectedPage() {
  return page({
    title: 'Rewuu Feedback Forms is disconnected',
    badge: 'Disconnected',
    body: `
      <p>The app's access to your GoHighLevel account has been removed and its stored access token has been deleted.</p>
      <p>Your Rewuu account and your forms are unchanged. You can reinstall Rewuu Feedback Forms from the GoHighLevel Marketplace at any time.</p>
      <p class="muted">Need help? Email ${escapeHtml(SUPPORT_EMAIL)}.</p>`,
  });
}

function disconnectErrorPage() {
  return page({
    title: 'Could not disconnect automatically',
    badge: 'Not disconnected',
    status: 'err',
    statusCode: 502,
    body: `
      <p>We could not reach GoHighLevel to disconnect the app right now. Please try again, or remove Rewuu Feedback Forms from your GoHighLevel account's connected apps.</p>
      <p class="muted">Need help? Email ${escapeHtml(SUPPORT_EMAIL)}.</p>`,
  });
}

/* ------------------------------------------------------------------ */
/* HighLevel OAuth + API helpers                                      */
/* ------------------------------------------------------------------ */

export function installKey(id) {
  return `install:${id}`;
}

export function normalizeTokenRecord(data, nowMs = Date.now()) {
  const expiresIn = Number(data?.expires_in) || 86399;
  const locationId = data?.locationId ? String(data.locationId) : null;
  const companyId = data?.companyId ? String(data.companyId) : null;
  return {
    accessToken: String(data?.access_token ?? ''),
    refreshToken: String(data?.refresh_token ?? ''),
    tokenType: String(data?.token_type ?? 'Bearer'),
    scope: String(data?.scope ?? ''),
    userType: String(data?.userType ?? 'Location'),
    companyId,
    locationId,
    userId: data?.userId ? String(data.userId) : null,
    refreshTokenId: data?.refreshTokenId ? String(data.refreshTokenId) : null,
    expiresAt: nowMs + expiresIn * 1000,
    connectedAt: new Date(nowMs).toISOString(),
    updatedAt: new Date(nowMs).toISOString(),
  };
}

/** POST to the token endpoint. HighLevel docs show JSON; the official template uses form encoding — try both. */
async function postToken(fetchImpl, tokenUrl, body) {
  const attempts = [
    {
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
    },
    {
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams(body).toString(),
    },
  ];
  let last = { ok: false, status: 0, error: 'token_exchange_failed' };
  for (const attempt of attempts) {
    const response = await fetchImpl(tokenUrl, { method: 'POST', headers: attempt.headers, body: attempt.body });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (response.ok && payload && payload.access_token) {
      return { ok: true, data: payload };
    }
    last = { ok: false, status: response.status, error: payload?.error || payload?.message || 'token_exchange_failed' };
    // Only fall back to the other encoding when the body/format was rejected.
    if (![400, 415, 422].includes(response.status)) break;
  }
  return last;
}

/** Exchange a HighLevel authorization code for an access/refresh token pair. */
export async function exchangeCode({ fetchImpl = fetch, tokenUrl = DEFAULT_TOKEN_URL, clientId, clientSecret, code, redirectUri, userType = 'Location' }) {
  return postToken(fetchImpl, tokenUrl, {
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: 'authorization_code',
    code,
    user_type: userType,
    redirect_uri: redirectUri,
  });
}

/** Refresh an access token using the stored refresh token. */
export async function refreshAccessToken({ fetchImpl = fetch, tokenUrl = DEFAULT_TOKEN_URL, clientId, clientSecret, refreshToken, redirectUri, userType = 'Location' }) {
  return postToken(fetchImpl, tokenUrl, {
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    user_type: userType,
    redirect_uri: redirectUri,
  });
}

/** Call the HighLevel Uninstall API for this installation. */
export async function uninstallInstallation({ fetchImpl = fetch, apiBase = DEFAULT_API_BASE, appId, accessToken, record }) {
  const body = { reason: 'Disconnected by the user from the Rewuu Feedback Forms app page.' };
  if (record?.userType === 'Company' && record?.companyId) body.companyId = record.companyId;
  else body.locationId = record?.locationId;
  const response = await fetchImpl(`${apiBase}/marketplace/app/${encodeURIComponent(appId)}/installations`, {
    method: 'DELETE',
    headers: {
      authorization: `Bearer ${accessToken}`,
      version: 'v3',
      accept: 'application/json',
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  const alreadyGone = response.status === 404;
  return { ok: response.ok || alreadyGone, status: response.status, payload, alreadyGone };
}

/* ------------------------------------------------------------------ */
/* Webhook signature verification (Ed25519)                           */
/* ------------------------------------------------------------------ */

function base64Bytes(value) {
  const bin = atob(value);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function pemToDer(pem) {
  const body = String(pem).replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  return base64Bytes(body);
}

/** Verify a HighLevel webhook signature (X-GHL-Signature, Ed25519) over the raw body. */
export async function verifyWebhookSignature(rawBody, signature, publicKeys = GHL_WEBHOOK_PUBLIC_KEYS) {
  if (!signature || signature === 'N/A') return false;
  let signatureBytes;
  try {
    signatureBytes = base64Bytes(signature.trim());
  } catch {
    return false;
  }
  const data = new TextEncoder().encode(rawBody);
  for (const pem of publicKeys) {
    try {
      const key = await crypto.subtle.importKey('spki', pemToDer(pem), { name: 'Ed25519' }, false, ['verify']);
      const ok = await crypto.subtle.verify('Ed25519', key, signatureBytes, data);
      if (ok) return true;
    } catch {
      // Try the next key.
    }
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Worker                                                             */
/* ------------------------------------------------------------------ */

export function createWorker({ fetchImpl = fetch, webhookPublicKeys = GHL_WEBHOOK_PUBLIC_KEYS } = {}) {
  function redirectUriFor(env, url) {
    return env.GHL_REDIRECT_URI || `${url.origin}/oauth/callback`;
  }

  async function handleInstall(request, env) {
    const url = new URL(request.url);
    const clientId = env.GHL_CLIENT_ID;
    if (!clientId) return configErrorPage();

    const state = crypto.randomUUID();
    if (env.GHL_KV) {
      await env.GHL_KV.put(`state:${state}`, '1', { expirationTtl: 600 });
    }
    const installUrl = new URL(env.GHL_INSTALL_URL || DEFAULT_INSTALL_URL);
    installUrl.searchParams.set('response_type', 'code');
    installUrl.searchParams.set('client_id', clientId);
    installUrl.searchParams.set('redirect_uri', redirectUriFor(env, url));
    installUrl.searchParams.set('scope', APP_SCOPES);
    installUrl.searchParams.set('state', state);
    return Response.redirect(installUrl.toString(), 302);
  }

  async function handleCallback(request, env) {
    const url = new URL(request.url);
    const code = (url.searchParams.get('code') || '').trim();
    const state = (url.searchParams.get('state') || '').trim();
    if (!code) return missingCodePage();

    const clientId = env.GHL_CLIENT_ID;
    const clientSecret = env.GHL_CLIENT_SECRET;
    if (!clientId || !clientSecret) return configErrorPage();

    if (state) {
      let stored = null;
      if (env.GHL_KV) {
        try {
          stored = await env.GHL_KV.get(`state:${state}`);
        } catch {
          stored = null;
        }
      }
      if (!stored) return invalidStatePage();
      await env.GHL_KV.delete(`state:${state}`);
    }

    let result;
    try {
      result = await exchangeCode({
        fetchImpl,
        tokenUrl: env.GHL_TOKEN_URL || DEFAULT_TOKEN_URL,
        clientId,
        clientSecret,
        code,
        redirectUri: redirectUriFor(env, url),
        userType: 'Location',
      });
    } catch (error) {
      console.log('ghl_token_exchange_error', error?.message || String(error));
      return connectErrorPage();
    }
    if (!result.ok) {
      console.log('ghl_token_exchange_failed', result.status, result.error);
      return connectErrorPage();
    }

    const record = normalizeTokenRecord(result.data);
    const id = record.locationId || record.companyId;
    if (id && env.GHL_KV) {
      await env.GHL_KV.put(installKey(id), JSON.stringify(record));
    }
    return connectedPage({ id: record.locationId || record.companyId || undefined });
  }

  async function handleApp(request, env) {
    const url = new URL(request.url);
    const locationId = (url.searchParams.get('location_id') || url.searchParams.get('locationId') || '').trim();
    let connected = false;
    if (locationId && env.GHL_KV) {
      try {
        connected = Boolean(await env.GHL_KV.get(installKey(locationId)));
      } catch {
        connected = false;
      }
    }
    return appPage({ locationId, connected });
  }

  async function loadRecord(env, locationId) {
    if (!env.GHL_KV) return null;
    try {
      return await env.GHL_KV.get(installKey(locationId), 'json');
    } catch {
      return null;
    }
  }

  async function handleDisconnectPage(request, env) {
    const url = new URL(request.url);
    const locationId = (url.searchParams.get('locationId') || url.searchParams.get('companyId') || '').trim();
    if (!locationId) {
      return page({
        title: 'Rewuu Feedback Forms',
        badge: 'Disconnect',
        status: 'err',
        statusCode: 400,
        body: `<p>Open the Rewuu Feedback Forms page in your left navigation and use its Disconnect link.</p>`,
      });
    }
    const record = await loadRecord(env, locationId);
    return disconnectPage({ locationId, connected: Boolean(record) });
  }

  async function handleDisconnect(request, env) {
    let form;
    try {
      form = await request.formData();
    } catch {
      return page({ title: 'Could not disconnect', badge: 'Not disconnected', status: 'err', statusCode: 400, body: '<p>Invalid request.</p>' });
    }
    const locationId = String(form.get('locationId') || form.get('companyId') || '').trim();
    if (!locationId) return disconnectErrorPage();

    const key = installKey(locationId);
    const record = await loadRecord(env, locationId);
    if (!record) return disconnectPage({ locationId, connected: false });

    const clientId = env.GHL_CLIENT_ID;
    const clientSecret = env.GHL_CLIENT_SECRET;
    const appId = env.GHL_APP_ID;
    if (!clientId || !clientSecret || !appId) return configErrorPage();

    let accessToken = record.accessToken;
    let updated = null;
    const now = Date.now();
    if (!accessToken || (record.expiresAt && record.expiresAt - 60000 < now)) {
      if (!record.refreshToken) return disconnectErrorPage();
      try {
        const refreshed = await refreshAccessToken({
          fetchImpl,
          tokenUrl: env.GHL_TOKEN_URL || DEFAULT_TOKEN_URL,
          clientId,
          clientSecret,
          refreshToken: record.refreshToken,
          redirectUri: redirectUriFor(env, new URL(request.url)),
          userType: record.userType || 'Location',
        });
        if (!refreshed.ok) return disconnectErrorPage();
        updated = normalizeTokenRecord({ ...record, ...refreshed.data }, now);
        updated.connectedAt = record.connectedAt || updated.connectedAt;
        accessToken = updated.accessToken;
      } catch {
        return disconnectErrorPage();
      }
    }

    let result;
    try {
      result = await uninstallInstallation({
        fetchImpl,
        apiBase: env.GHL_API_BASE || DEFAULT_API_BASE,
        appId,
        accessToken,
        record,
      });
    } catch {
      return disconnectErrorPage();
    }
    if (!result.ok) return disconnectErrorPage();

    if (env.GHL_KV) await env.GHL_KV.delete(key);
    return disconnectedPage();
  }

  async function handleWebhook(request, env) {
    const rawBody = await request.text();
    const signature = request.headers.get('x-ghl-signature') || '';
    let valid = false;
    try {
      valid = await verifyWebhookSignature(rawBody, signature, webhookPublicKeys);
    } catch {
      valid = false;
    }
    if (!valid) return json({ ok: false, error: 'invalid_signature' }, { status: 401 });

    let event;
    try {
      event = JSON.parse(rawBody);
    } catch {
      return json({ ok: false, error: 'invalid_json' }, { status: 400 });
    }
    const type = String(event?.type || '').toUpperCase();
    const id = event?.locationId ? String(event.locationId) : event?.companyId ? String(event.companyId) : '';
    if (type === 'UNINSTALL' && id && env.GHL_KV) {
      await env.GHL_KV.delete(installKey(id));
    }
    return json({ ok: true, type: type || 'UNKNOWN' });
  }

  return {
    async fetch(request, env = {}) {
      const url = new URL(request.url);
      const path = url.pathname.replace(/\/+$/, '') || '/';

      if (request.method === 'GET' && path === '/') return landingPage();
      if (request.method === 'GET' && path === '/health') {
        return json({
          ok: true,
          service: SERVICE_NAME,
          version: SERVICE_VERSION,
          configured: Boolean(env.GHL_CLIENT_ID && env.GHL_CLIENT_SECRET),
          time: new Date().toISOString(),
        });
      }
      if (request.method === 'GET' && path === '/install') return handleInstall(request, env);
      if (request.method === 'GET' && path === '/oauth/callback') return handleCallback(request, env);
      if (request.method === 'GET' && path === '/app') return handleApp(request, env);
      if (request.method === 'GET' && path === '/disconnect') return handleDisconnectPage(request, env);
      if (request.method === 'POST' && path === '/disconnect') return handleDisconnect(request, env);
      if (request.method === 'POST' && path === '/webhook') return handleWebhook(request, env);
      return json({ ok: false, error: 'not_found' }, { status: 404 });
    },
  };
}

export default createWorker();
