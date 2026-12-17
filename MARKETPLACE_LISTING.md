# GoHighLevel Marketplace listing — Rewuu Feedback Forms

Use these values in the HighLevel developer portal (My Apps → Rewuu Feedback Forms).

## Basic info

- **App name:** Rewuu Feedback Forms
- **App type:** Public
- **Target user:** Sub-account
- **Who can install:** Both Agency & Sub-account
- **Listing type:** Standard
- **Tagline:** Open Rewuu Feedback Forms from your account and share your feedback form link with customers.
- **Company name:** Rewuu
- **Website:** https://rewuu.com
- **Category:** Customer feedback
- **Niche:** Customer feedback, Forms
- **Logo:** `assets/icon-512x512.png` — 512×512 PNG

## Description

Rewuu builds AI customer feedback software. Rewuu Feedback Forms turns questions into short, natural conversations: customers answer in their own words and Rewuu follows up on what matters to them. Install Rewuu Feedback Forms to open Rewuu from inside your account and share your feedback form link with your customers. Rewuu Feedback Forms is not affiliated with or endorsed by HighLevel.

## Key features

- Open Rewuu Feedback Forms from your account's left navigation
- Share your feedback form link with customers
- Customers answer in their own words
- Free to install and use

## Setup guide

1. Install Rewuu Feedback Forms and choose the account to connect.
2. Approve access.
3. Open Rewuu Feedback Forms from the left navigation or the connected page.
4. Sign in to Rewuu at https://rewuu.com, create a form and copy its link.
5. Share the link with your customers.
6. To disconnect, open the Rewuu Feedback Forms page and click Disconnect.

Support: madashti23@gmail.com — first response within 24 hours.

## Screenshots

- `assets/screenshot-1.png` — connected page (1000×600)
- `assets/screenshot-2.png` — Custom Page inside the left navigation (1000×600)
- `assets/screenshot-3.png` — landing page (1000×600)

## Support

- **Support email:** madashti23@gmail.com
- **First response:** within 24 hours
- **Support website:** https://rewuu.com
- **Privacy policy:** https://rewuu.com/privacy
- **Documentation:** https://github.com/madashti23/rewuu-gohighlevel-app

## Pricing

Free. Business model: Free. No billing URL, no paid plan.

## Modules

- **Custom Page** — URL `https://rewuu-gohighlevel-app.madashti23.workers.dev/app?location_id={{location.id}}`, placement: left navigation.

## OAuth

- **Scopes:** `oauth.write`
- **Redirect URL:** https://rewuu-gohighlevel-app.madashti23.workers.dev/oauth/callback
- **Webhook URL:** https://rewuu-gohighlevel-app.madashti23.workers.dev/webhook

## Review details

- **End-to-end demo (Loom):** https://www.loom.com/share/04c9029bbc9744b680504d382e1144b9
- **Scopes demo (Loom):** https://www.loom.com/share/8b73a2b8aeec44a28650f1d6e3909df2
- **Additional details:** Rewuu Feedback Forms is a lightweight companion app: it connects the account through HighLevel OAuth, adds a Custom Page in the left navigation that links to https://rewuu.com, and supports a clean disconnect through the HighLevel Uninstall API. It requests only the oauth.write scope, which is needed to disconnect cleanly. It stores only the OAuth token for the installation in Cloudflare Workers KV; no customer data is stored.

### Demo outline (for the Loom recording)

1. Install Rewuu Feedback Forms from the Marketplace and choose the account.
2. Show the permission screen (oauth.write) and approve.
3. Show the connected page and click **Open Rewuu**.
4. Show the **Rewuu Feedback Forms** Custom Page in the left navigation.
5. Open Rewuu at https://rewuu.com, show a feedback form link.
6. Open the Custom Page → **Disconnect**, show the confirmation text and click **Disconnect**.
7. Show the disconnected confirmation page.
