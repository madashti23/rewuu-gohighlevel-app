# Rewuu Feedback Forms — GoHighLevel Marketplace app

Rewuu builds **AI customer feedback software**. **Rewuu Feedback Forms** turns questions into short, natural conversations: customers answer in their own words and Rewuu follows up on what matters to them.

This repository is the GoHighLevel Marketplace app for Rewuu Feedback Forms: a zero-dependency Cloudflare Worker that completes the HighLevel OAuth install flow, adds a Custom Page inside the account, and supports a clean disconnect through the HighLevel Uninstall API.

- App name: **Rewuu Feedback Forms**
- Developer: **Rewuu**
- Scope: `oauth.write` (only — used to disconnect cleanly through the Uninstall API)
- Support: madashti23@gmail.com — first response within 24 hours
- Privacy policy: https://rewuu.com/privacy
- Pricing: Free
- License: MIT

> Rewuu Feedback Forms is not affiliated with or endorsed by HighLevel.

## What the app does

1. A user installs **Rewuu Feedback Forms** from the GoHighLevel Marketplace and chooses the account to connect.
2. HighLevel redirects to the app's OAuth redirect URL with a one-time `code` (valid for five minutes). The Worker exchanges it at `https://services.leadconnectorhq.com/oauth/token` and stores the installation in Workers KV.
3. A **Custom Page** appears in the account's left navigation. It explains how to create a feedback form in Rewuu and links to https://rewuu.com.
4. The user opens Rewuu at https://rewuu.com, creates a feedback form, copies its link and shares it with customers.
5. To disconnect, the user opens the Rewuu Feedback Forms page and clicks **Disconnect**. The Worker calls `DELETE https://services.leadconnectorhq.com/marketplace/app/{appId}/installations`, deletes the stored token and confirms what access was removed.

## Routes

| Route | Method | Purpose |
| --- | --- | --- |
| `/` | GET | Landing page describing Rewuu Feedback Forms |
| `/health` | GET | JSON health check |
| `/install` | GET | Creates a single-use `state` value and redirects to the HighLevel install URL |
| `/oauth/callback` | GET | HighLevel OAuth redirect URL — exchanges `code`, stores the installation, shows the connected page |
| `/app` | GET | Custom Page embedded in the HighLevel left navigation |
| `/disconnect` | GET | Disconnect confirmation page (explains what access is removed) |
| `/disconnect` | POST | Calls the HighLevel Uninstall API, deletes the stored token, confirms disconnect |
| `/webhook` | POST | HighLevel webhook receiver — verifies `X-GHL-Signature` (Ed25519), handles `INSTALL` / `UNINSTALL` |

## HighLevel API calls

| Purpose | Request |
| --- | --- |
| Exchange the authorization code | `POST https://services.leadconnectorhq.com/oauth/token` with `{ client_id, client_secret, grant_type: "authorization_code", code, user_type: "Location", redirect_uri }` |
| Refresh an access token | `POST https://services.leadconnectorhq.com/oauth/token` with `{ client_id, client_secret, grant_type: "refresh_token", refresh_token, user_type, redirect_uri }` |
| Uninstall (disconnect) | `DELETE https://services.leadconnectorhq.com/marketplace/app/{appId}/installations` with `Authorization: Bearer <token>`, `Version: v3` and `{ locationId, reason }` |
| Webhook events | `POST /webhook` from HighLevel, signed with `X-GHL-Signature` (Ed25519) |

Webhook signatures are verified against HighLevel's current and new Ed25519 public keys from the official Webhook documentation (the new key takes over on December 21, 2026, 07:30 UTC).

## Configuration

Environment variables (`wrangler.toml` → `[vars]`):

| Name | Value |
| --- | --- |
| `REWUU_SITE_URL` | `https://rewuu.com` |
| `REWUU_PRIVACY_URL` | `https://rewuu.com/privacy` |
| `GHL_TOKEN_URL` | `https://services.leadconnectorhq.com/oauth/token` |
| `GHL_API_BASE` | `https://services.leadconnectorhq.com` |
| `GHL_INSTALL_URL` | `https://marketplace.gohighlevel.com/oauth/chooselocation` |
| `GHL_REDIRECT_URI` | `https://rewuu-gohighlevel-app.madashti23.workers.dev/oauth/callback` |

Secrets (set with `npx wrangler secret put <NAME>`, never committed):

| Name | Where it comes from |
| --- | --- |
| `GHL_CLIENT_ID` | HighLevel developer portal → app → Advanced Settings → Auth → Client Keys |
| `GHL_CLIENT_SECRET` | Same screen (shown once — store it securely) |
| `GHL_APP_ID` | The HighLevel Marketplace app id |

The KV namespace `GHL_KV` stores `install:<locationId>` token records and single-use `state:<value>` entries.

## Setup

See [SETUP.md](SETUP.md) for the portal steps (app profile, Custom Page module, OAuth, webhook, client keys) and deployment commands. Listing copy lives in [MARKETPLACE_LISTING.md](MARKETPLACE_LISTING.md).

## Development

```bash
npm test               # node --test (worker unit tests, includes an Ed25519 webhook test)
npm run scan:wording   # public-copy wording check
npx wrangler dev       # local Worker
npx wrangler deploy    # deploy on the Workers Free plan
```

## License

MIT — see [LICENSE](LICENSE).
