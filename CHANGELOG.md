# Changelog

## 1.0.0 — 2026-12-17

- Initial release of the Rewuu Feedback Forms GoHighLevel Marketplace app.
- HighLevel OAuth 2.0 authorization-code flow (`/oauth/callback`) with single-use `state` validation.
- Token storage in Cloudflare Workers KV (`install:<locationId>`), with refresh-token support.
- Custom Page module (`/app`) embedded in the HighLevel left navigation, linking to https://rewuu.com.
- Disconnect flow (`/disconnect`) using the HighLevel Uninstall API (`DELETE /marketplace/app/{appId}/installations`).
- Webhook endpoint (`/webhook`) with `X-GHL-Signature` Ed25519 verification for `INSTALL` / `UNINSTALL` events.
- Zero-dependency Cloudflare Worker on the Workers Free plan; unit tests and wording scan.
