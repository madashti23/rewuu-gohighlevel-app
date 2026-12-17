# Setup — Rewuu Feedback Forms for GoHighLevel

These are the developer-side steps to configure and submit the app in the HighLevel Marketplace developer portal.

## 1. Developer account

1. Go to https://marketplace.gohighlevel.com/signup.
2. Sign up with **madashti23@gmail.com**, verify the phone number, then click the verification link in the email.
3. Sign in at https://marketplace.gohighlevel.com/ and open **My Apps**.

## 2. Create the app

Click **Create App** and use these values:

| Field | Value |
| --- | --- |
| App Name | `Rewuu Feedback Forms` |
| App Type | Public |
| Target User | Sub-account |
| Who Can Install | Both Agency & Sub-account |
| Listing Type | Standard |

## 3. Profile

| Field | Value |
| --- | --- |
| Logo | `assets/icon-512x512.png` (512×512 PNG) |
| Company Name | Rewuu |
| Website | https://rewuu.com |
| Category | Customer feedback (choose the closest category in the portal) |
| Tagline | Open Rewuu Feedback Forms from your account and share your feedback form link with customers. |
| Description | See [MARKETPLACE_LISTING.md](MARKETPLACE_LISTING.md) |
| Preview images | `assets/screenshot-1.png`, `assets/screenshot-2.png`, `assets/screenshot-3.png` (1000×600 PNG) |

## 4. Pricing

Business model: **Free**. Do not add a billing URL, paid plan or payment method.

## 5. Custom Page module

Add a **Custom Page** module with the URL:

```
https://rewuu-gohighlevel-app.madashti23.workers.dev/app?location_id={{location.id}}
```

Placement: left navigation. The page is served with a Content-Security-Policy that allows framing by https origins (no `X-Frame-Options`), so it loads inside the HighLevel iframe.

## 6. Advanced Settings → Auth

- **Scopes:** `oauth.write` only (minimum needed for the Uninstall API).
- **Redirect URL:** `https://rewuu-gohighlevel-app.madashti23.workers.dev/oauth/callback`
- **Client Keys:** create a client key. Copy the **Client ID** and **Client Secret** (the secret is shown once).

## 7. Webhook

- **Webhook URL:** `https://rewuu-gohighlevel-app.madashti23.workers.dev/webhook`
- Subscribe to app install / uninstall events (`INSTALL` is subscribed by default when a webhook URL is set).

The Worker verifies `X-GHL-Signature` (Ed25519) against HighLevel's current and new public keys before processing an event.

## 8. Support details

| Field | Value |
| --- | --- |
| Support email | madashti23@gmail.com (first response within 24 hours) |
| Support website | https://rewuu.com |
| Privacy policy | https://rewuu.com/privacy |

## 9. Deploy the Worker

```bash
npx wrangler deploy
npx wrangler secret put GHL_CLIENT_ID
npx wrangler secret put GHL_CLIENT_SECRET
npx wrangler secret put GHL_APP_ID
```

Verify:

```bash
curl -s https://rewuu-gohighlevel-app.madashti23.workers.dev/health
```

## 10. Review details and submission

- **End-to-end demo (Loom) URL:** record a short Loom demo showing installation, the connected page, the Custom Page in the left navigation, opening Rewuu, and the disconnect flow.
- **Scopes demo URL:** optional; a short clip of the `oauth.write` permission on the install screen.
- Run `ghl app validate --remote` (Marketplace CLI) if available, then submit the app for review from **My Apps → Rewuu Feedback Forms → Submit for review**.
- First publish uses version `1.0.0`.
