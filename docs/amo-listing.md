# Firefox (addons.mozilla.org) listing — every field drafted

Ready to paste when the account holder is at his Mozilla account. Nothing here needs editing except the screenshot set.

## Add-on file
`opentrack-firefox.xpi` (built by `python3 build.py https://opentrack-ma90.onrender.com`, signed by AMO on submission; unlisted or listed both work).

## Name
OpenTrack - email open & click tracking for Gmail

## Summary (max 250 characters)
See when the Gmail messages you send are opened and which links get clicked. Open count, last open time and per-link clicks in one dashboard. Recipients are told they are tracked and can opt out.

## Description
OpenTrack adds a small "Tracking on" switch to the Gmail compose window. When you send with it on:

- every link in the message is rewritten to pass through your OpenTrack service and then redirect to the real destination, so clicks are recorded per link;
- a 1x1 tracking pixel is added at the end of the message, so opens are recorded with a timestamp;
- the message carries a visible line, "Sender notified with OpenTrack - Opt out", with a working opt-out link.

The dashboard (hosted with the service) shows each tracked email with its open count, last open time, click count, a timeline of every event with a device guess, and a confidence label per event.

It is honest about what it cannot see: Gmail fetches images through Google's proxy, Apple Mail can prefetch them under Mail Privacy Protection, and recipients who block images never fire the pixel. Those events are marked low confidence rather than being presented as a read. Downloads of attached files cannot be tracked at all.

You need an OpenTrack account (free tier: 50 tracked emails a month) and its API key; paste the key into the add-on once. This add-on talks only to the OpenTrack service you configure, and only to Gmail's web interface.

## Category
Productivity

## Tags
email, gmail, tracking, productivity

## Website
https://opentrack-ma90.onrender.com

## Support email
akibur.rahman.auc@gmail.com

## Privacy policy (required field)
OpenTrack stores the tracked message (subject, recipients, and the HTML you sent) on the OpenTrack service you use, together with one record per open or click containing the time, the browser User-Agent string, and a salted SHA-256 hash of the IP address. Raw IP addresses are not stored, and no recipient data is looked up, enriched or sold. The add-on itself stores only your API key, the server address and the tracking switch state, in the browser's local extension storage. Nothing is sent anywhere except the OpenTrack service configured in the add-on, and only when you send a message with tracking on.

## Permissions justification
- `storage` — saves your API key, the server address and the default tracking switch in the browser's local extension storage.
- `https://mail.google.com/*` — required to add the tracking switch to the compose window and to rewrite the message body (tracked links plus the pixel) at the moment you press Send.
- `https://opentrack-ma90.onrender.com/*` — the add-on's own service: it sends the composed HTML to be rewritten and reads your account status for the popup.
- No remote code, no eval, no third-party scripts.

## Notes for reviewers
1. Install the add-on, open the popup, paste a test API key. A free key is issued instantly at https://opentrack-ma90.onrender.com/signup (email + password, no card).
2. Open Gmail, click Compose. A "Tracking on / Tracking off" chip appears in the compose toolbar.
3. Send a message to yourself. Before Gmail sends, the add-on POSTs the body to `/api/v1/track` and swaps in the returned HTML: links now point at `/c/<email>/<link>` and a pixel at `/p/<id>.gif` is appended.
4. Open the received message; the open appears at `/dashboard` and `/emails/<id>` with the client guess and confidence. Clicking a tracked link records a click and redirects to the original destination.
5. The recipient notice line and its opt-out link are added by the service, not hidden by the add-on.

No user data leaves the machine except to the service the user configures.

## Screenshots (1280x800 or larger)
1. `dashboard-detail.png` — the per-email timeline with opens, click, client guesses and confidence labels (available: /downloads/cloud-browser-20261211-191434.png).
2. `compose-switch.png` — Gmail compose window with the "Tracking on" chip. Still to capture on a machine where the add-on can be loaded (the agent's cloud browser cannot load unpacked extensions).

## License
All Rights Reserved.

## Version and compatibility
Version 1.0.0. Firefox 121+ (Manifest V3 with `browser_specific_settings.gecko.id` set in the Firefox build).
