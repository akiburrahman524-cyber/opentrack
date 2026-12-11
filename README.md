# OpenTrack

Open and click tracking for the emails you send from Gmail.

A browser extension puts a **Track** switch in the Gmail compose window. When you send with it on, OpenTrack rewrites every link to pass through its own redirect and appends a 1x1 tracking pixel. The dashboard then shows, per email: open count, last open time, click count, a per-event timeline with a device guess, and a confidence label for each event.

Live service: see the deployment URL in the repo description or `render.yaml`.
Built for the plan shape **Free / Pro $1.99 / Business $3.99 per user per month**. Payments are **not connected**: nothing in this build can charge anyone, and there is no card field anywhere.

---

## What it can do

- **Open tracking** with a 1x1 pixel: repeat opens, exact timestamps, distinct networks.
- **Click tracking**: every `http(s)` link in the outgoing HTML is rewritten to `/c/<email>/<link>` and 302-redirected to the real target, so clicks are recorded per link.
- **Per-email view**: ordered timeline, client guess from the User-Agent, confidence per event.
- **Visible recipient notice**: every tracked email carries a "Sender notified with OpenTrack - Opt out" line (Free) or "This email uses open tracking - Opt out" (paid plans). The opt-out link really works: clicking it stops recording for that email.
- **Server-enforced monthly cap** on the Free plan (default 50 tracked emails/month, `FREE_MONTHLY_CAP`).

## What it cannot do (read this before selling it)

- **It cannot track downloads of files attached to the email.** If you attach a PDF or DOCX, Gmail sends the file itself; there is no pixel inside it and this tool has no way to see when it is opened, downloaded or forwarded. The product says so in the UI and here. Any competitor claiming attachment-download tracking is either embedding a beacon in the file it generates, or guessing.
- **An open is not a read.** It means an image was fetched. Gmail fetches remote images through Google's image proxy, which can also prefetch or serve from cache; Apple Mail Privacy Protection downloads images ahead of time on Apple's servers. Both are labelled low confidence in the UI.
- **Recipients who block images are invisible.** Corporate gateways strip or block remote images, so those emails show zero opens even when read.
- **Scanners click too.** Outlook Safe Links and mail security products open links to inspect them, which looks like a click.
- **Free hosting sleeps.** The backend runs on a free tier that spins down after ~15 minutes idle. The first pixel fetch after a quiet spell can be slow enough for the mail client to give up, so the first open of a cold day can be missed. A reload usually registers. On a paid instance this disappears.
- **Keyboard send is not intercepted.** Tracking applies when you click the Send button in Gmail (Ctrl+Enter sends untracked).

## How it works

```
Gmail compose  --(extension)-->  POST /api/v1/track  -->  rewritten HTML + pixel
                                     |
   recipient opens mail  -->  GET /p/<id>.gif     -> event: open
   recipient clicks link -->  GET /c/<id>/<link>  -> event: click -> 302 target
                                     |
                          dashboard /emails/<id>
```

- `server.js` - Express app: auth, tracking API, pixel, redirect, dashboard, plan enforcement.
- `src/db.js` - one SQL surface, two drivers: Postgres when `DATABASE_URL` is set, `node:sqlite` otherwise (local dev).
- `src/track.js` - link rewriting, pixel injection, client/confidence classification.
- `extension/` - Manifest V3 extension (Chrome/Edge) and a Firefox build of the same code.
- `build.py` - packages `opentrack-chrome.zip` and `opentrack-firefox.xpi` with the deployed URL baked in.

## Run it locally

```bash
npm install
PORT=8787 PUBLIC_BASE_URL=http://localhost:8787 node server.js
# sign up at http://localhost:8787/signup, copy the API key from the dashboard
npm test        # unit tests for rewriting + classification
```

Without `DATABASE_URL` the app stores data in `./data/opentrack.db` (SQLite). With it, Postgres (tested on Neon free tier).

## Deploy (free tier, no card)

`render.yaml` describes a Render free web service. Set these environment variables:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon Postgres connection string (free tier). Without it the instance uses ephemeral SQLite and loses data on restart. |
| `PUBLIC_BASE_URL` | Public origin, e.g. `https://opentrack-xxxx.onrender.com`. Used in pixel and link URLs. |
| `FREE_MONTHLY_CAP` | Free plan monthly cap (default 50). |
| `ADMIN_TOKEN` | Required for `POST /api/v1/admin/set-plan`. Treat as a password. |
| `IP_SALT` | Salt for the stored IP hash. |

## Plans

| Plan | Price | Cap | Notes |
| --- | --- | --- | --- |
| Free | $0 | 50 tracked emails/month | Branded notice line |
| Pro | $1.99 / user / month | unlimited | Plain notice line, full history |
| Business | $3.99 / user / month | unlimited | Pro + up to 5 seats, CSV export |

The cap is enforced in `POST /api/v1/track` on the server, so clearing the extension's storage or editing the client does not lift it. Plans live in `src/plans.js`; the current plan for an account is a column, switched with:

```bash
curl -X POST https://<host>/api/v1/admin/set-plan \
  -H "x-admin-token: $ADMIN_TOKEN" -H 'content-type: application/json' \
  -d '{"email":"user@example.com","plan":"pro"}'
```

### To start taking money later

1. Create a Stripe account and a Product with two recurring Prices ($1.99 and $3.99, per seat).
2. Add Stripe Checkout to the upgrade page: `POST /billing/checkout` creates a Checkout Session for the chosen price with `client_reference_id = account.id`, then redirect to its URL. Stripe hosts the card form; OpenTrack must never hold card data.
3. Add `POST /billing/webhook` (verify `Stripe-Signature`), and on `checkout.session.completed` / `customer.subscription.updated` call the same update that `set-plan` does; on `customer.subscription.deleted` set the account back to `free`.
4. Set `BILLING_ENABLED=true` in `src/plans.js` (or an env var) to turn the upgrade buttons on.
5. Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in the host's environment.

Nothing else in the product needs to change: the cap, the plan gate and the upgrade screen already read from the account's plan.

## Extension install

**Firefox** - download `opentrack-firefox.xpi` from the service, then `about:addons` > gear > Install Add-on From File.

**Chrome / Edge / Brave** - download and unzip `opentrack-chrome.zip`, open `chrome://extensions`, enable Developer mode, "Load unpacked", pick the folder.

The Chrome Web Store charges a one-time $5 developer fee, so this build ships signed for Firefox and unpacked for Chromium browsers.

## API

`POST /api/v1/track` (header `Authorization: Bearer ot_live_...`)

```json
{ "subject": "Q1 follow-up", "recipients": "a@b.com", "html": "<p>Hi <a href=\"https://x.com\">link</a></p>" }
```

returns `{ id, html, pixel_url, links, used, cap }`. Over the cap: `402 {"error":"monthly_limit"}`.

`GET /api/v1/me` - account, plan, usage.

## Privacy

Stores the tracked email (subject, recipients, sent HTML) and, per event, the time, User-Agent and a salted SHA-256 of the IP. No raw IPs, no recipient enrichment, no resale. The recipient notice and opt-out exist because silent tracking is illegal in the EU/UK and unwelcome everywhere; removing the notice is the operator's legal risk, not a feature.

## License

All rights reserved. Private build for the account owner.
