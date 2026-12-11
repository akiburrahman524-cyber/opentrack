import { PLANS, planFor, BILLING_ENABLED } from './plans.js';
import { layout, esc, pricingBlock } from './views.js';

const t = (ms) => `<time datetime="${new Date(Number(ms)).toISOString()}">${new Date(Number(ms)).toISOString().replace('T', ' ').slice(0, 16)} UTC</time>`;

export function dashboard({ account, emails, usage }) {
  const plan = planFor(account);
  const pct = plan.cap === Infinity ? 0 : Math.min(100, Math.round((usage / plan.cap) * 100));
  const rows = emails
    .map(
      (e) => `<tr>
      <td><a href="/emails/${esc(e.id)}">${esc(e.subject || '(no subject)')}</a><div class="muted small">${esc(e.recipients || '')}</div></td>
      <td class="num">${e.opens}</td>
      <td class="num">${e.clicks}</td>
      <td>${e.last_open ? t(e.last_open) : '<span class="muted">not yet</span>'}</td>
      <td>${e.low_confidence ? '<span class="pill warn">weak signal</span>' : e.opens ? '<span class="pill ok">ok</span>' : '<span class="muted small">-</span>'}</td>
    </tr>`
    )
    .join('');

  return layout({
    title: 'Dashboard',
    account,
    active: 'dash',
    body: `
<div class="pagehead">
  <div><h1>Tracked emails</h1><p class="muted">Signed in as ${esc(account.email)} - <span class="pill ${account.plan === 'free' ? '' : 'ok'}">${plan.name}</span></p></div>
  <div class="usage">
    <div class="small muted">${plan.cap === Infinity ? 'Unlimited this month' : `${usage} of ${plan.cap} tracked emails this month`}</div>
    ${plan.cap === Infinity ? '' : `<div class="bar"><span style="width:${pct}%"></span></div>`}
  </div>
</div>

<div class="panel keybox">
  <div>
    <h3>Your API key</h3>
    <p class="muted small">Paste this into the OpenTrack extension once. Treat it like a password.</p>
    <code id="apikey" data-key="${esc(account.api_key)}">${esc(account.api_key.slice(0, 12))}&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;</code>
  </div>
  <div class="row">
    <button class="btn ghost" data-reveal>Reveal</button>
    <button class="btn ghost" data-copy>Copy</button>
    <form method="post" action="/api-key/rotate" class="inline"><button class="link danger">Rotate key</button></form>
  </div>
</div>

<section class="panel">
  ${emails.length ? `<table class="table">
    <thead><tr><th>Email</th><th class="num">Opens</th><th class="num">Clicks</th><th>Last open</th><th>Signal</th></tr></thead>
    <tbody>${rows}</tbody></table>` : `<div class="empty">
      <h3>No tracked emails yet</h3>
      <p class="muted">Install the extension, paste your API key, then send a Gmail message with the Track switch on. It shows up here within seconds of the first open.</p>
      <a class="btn" href="/docs#install">Install steps</a>
    </div>`}
</section>
<p class="muted small">Opens are evidence that an image was fetched, not proof a person read the message. <a href="/docs#limits">What that means</a>.</p>
`
  });
}

export function emailDetail({ account, email, events, links }) {
  const rows = events
    .map(
      (e) => `<tr>
      <td>${t(e.ts)}</td>
      <td>${e.kind === 'click' ? '<span class="pill ok">click</span>' : '<span class="pill">open</span>'}</td>
      <td>${esc(e.client || 'Unknown')}</td>
      <td>${e.confidence === 'low' ? '<span class="pill warn">low confidence</span>' : '<span class="pill ok">normal</span>'}</td>
      <td class="small muted">${esc(e.note || '')}${e.link_target ? `<br><span class="mono">${esc(e.link_target)}</span>` : ''}</td>
    </tr>`
    )
    .join('');
  const linkRows = links
    .map((l) => `<li><span class="mono small">${esc(l.target)}</span> <span class="pill ${l.clicks ? 'ok' : ''}">${l.clicks} click${l.clicks === 1 ? '' : 's'}</span></li>`)
    .join('');
  return layout({
    title: email.subject || 'Email',
    account,
    active: 'dash',
    body: `
<p class="small"><a href="/dashboard">&larr; All emails</a></p>
<h1>${esc(email.subject || '(no subject)')}</h1>
<p class="muted">To ${esc(email.recipients || 'unknown')} &middot; tracked ${t(email.created_at)}</p>
<div class="grid3">
  <div class="card stat"><div class="big">${events.filter((e) => e.kind === 'open').length}</div><div class="muted">opens</div></div>
  <div class="card stat"><div class="big">${events.filter((e) => e.kind === 'click').length}</div><div class="muted">clicks</div></div>
  <div class="card stat"><div class="big">${new Set(events.filter((e) => e.kind === 'open').map((e) => e.ip_hash)).size}</div><div class="muted">distinct networks</div></div>
</div>
<section class="panel">
  <h2>Timeline</h2>
  ${events.length ? `<table class="table"><thead><tr><th>When</th><th>Event</th><th>Client guess</th><th>Signal</th><th>Note</th></tr></thead><tbody>${rows}</tbody></table>`
      : '<p class="muted">Nothing yet. The pixel fires when the message is rendered with images on.</p>'}
</section>
<section class="panel">
  <h2>Tracked links</h2>
  ${links.length ? `<ul class="links">${linkRows}</ul>` : '<p class="muted">This email had no links.</p>'}
</section>
<p class="muted small">Client guesses come from the User-Agent string. Gmail fetches images through its own proxy and Apple Mail can prefetch them, so a single "open" is a weak signal. Click events are stronger because they need a person to act.</p>
`
  });
}

export function upgradePage({ account, usage }) {
  const plan = planFor(account);
  const cards = Object.values(PLANS)
    .map((p) => {
      const current = p.id === plan.id;
      return `<div class="card plan ${p.id === 'pro' ? 'featured' : ''}">
      <div class="planhead"><h3>${p.name}</h3>${current ? '<span class="pill ok">current plan</span>' : p.id === 'pro' ? '<span class="pill">Popular</span>' : ''}</div>
      <div class="price">${p.price === 0 ? '$0' : '$' + p.price.toFixed(2)}<span class="per">${p.price === 0 ? 'forever' : 'per user / month'}</span></div>
      <ul>${p.features.map((f) => `<li>${f}</li>`).join('')}</ul>
      ${current ? '<button class="btn ghost" disabled>Your plan</button>' : `<button class="btn" disabled title="Billing is not live yet">Upgrade (billing not live)</button>`}
    </div>`;
    })
    .join('');
  return layout({
    title: 'Plans',
    account,
    active: 'upgrade',
    body: `
<h1>Plans</h1>
<p class="muted">You are on <strong>${plan.name}</strong>${plan.cap === Infinity ? '' : ` and have used ${usage} of ${plan.cap} tracked emails this month`}.</p>
${BILLING_ENABLED ? '' : `<div class="notice"><strong>Billing is not connected.</strong> These buttons cannot charge anyone and no card field exists anywhere in OpenTrack. The paid plans are here so the structure is ready when payments are switched on.</div>`}
<div class="grid3 plans">${cards}</div>
`
  });
}

export function docsPage({ account }) {
  return layout({
    title: 'Limits and privacy',
    account,
    active: 'docs',
    body: `
<h1>Limits, privacy and honest signals</h1>
<section class="panel" id="limits">
  <h2>What OpenTrack cannot see</h2>
  <ul class="crosses">
    <li><strong>Attachment downloads.</strong> If you attach a PDF or a Word file, OpenTrack cannot tell you when it is opened or downloaded. The file leaves Gmail without any tracking code in it, and a pixel cannot live inside a PDF this tool produces. Any tool that claims to track attached files is either embedding a beacon in the file (a different product) or guessing.</li>
    <li><strong>A person reading.</strong> A pixel only proves an image was fetched. Clicks prove someone acted, but a link scanner can click too.</li>
    <li><strong>Recipients who block images.</strong> Many corporate mail servers and every recipient who turns images off will never fire the pixel. Those emails will show zero opens even if they were read.</li>
  </ul>
  <h2>Why an open can be false</h2>
  <ul>
    <li><strong>Gmail image proxy.</strong> Gmail fetches remote images through Google's proxy. The fetch happens when the message is displayed, and can also happen on a prefetch or from cache, so one email can look like several opens.</li>
    <li><strong>Apple Mail Privacy Protection.</strong> Apple downloads remote images in advance, on Apple's servers, whether or not the person opens the message. Opens from Apple Mail are marked low confidence for that reason.</li>
    <li><strong>Security scanners.</strong> Outlook Safe Links and mail gateways open links and images to inspect them.</li>
    <li><strong>Free hosting cold start.</strong> The tracking service runs on a free tier that sleeps when idle. The first fetch after a quiet period can be slow enough that the mail client gives up, so the first open of a cold day can be missed. Reloading the message usually registers.</li>
  </ul>
  <p>That is why every event carries a confidence label instead of a plain "read" claim.</p>
</section>
<section class="panel" id="install">
  <h2>Install the extension</h2>
  <h3>Firefox</h3>
  <ol>
    <li>Download <a href="/downloads/opentrack-firefox.xpi">opentrack-firefox.xpi</a>.</li>
    <li>Open Firefox, go to <code>about:addons</code>, click the gear icon, choose "Install Add-on From File" and pick the file. A signed add-on installs like any store add-on.</li>
    <li>Open Gmail, click the OpenTrack icon, paste your API key, save.</li>
  </ol>
  <h3>Chrome, Edge, Brave</h3>
  <ol>
    <li>Download <a href="/downloads/opentrack-chrome.zip">opentrack-chrome.zip</a> and unzip it.</li>
    <li>Open <code>chrome://extensions</code>, turn on Developer mode, click "Load unpacked", and choose the unzipped folder.</li>
    <li>Open Gmail, click the OpenTrack icon, paste your API key, save.</li>
  </ol>
  <p class="muted small">The Chrome Web Store charges a one-time $5 developer fee, so this build ships as a signed Firefox add-on plus an unpacked Chrome build instead.</p>
</section>
<section class="panel" id="privacy">
  <h2>What is stored</h2>
  <ul>
    <li>The email you tracked: subject, recipients, and the HTML body you sent.</li>
    <li>For each open or click: the time, the User-Agent string, and a salted hash of the IP address. The raw IP is not stored.</li>
    <li>Nothing about the recipient is looked up, enriched or sold.</li>
  </ul>
  <p>Tracking people's email without telling them is illegal in the EU and UK (ePrivacy and GDPR) and unwelcome everywhere. OpenTrack puts a visible "Sender notified with OpenTrack - Opt out" line in the compose window for this reason, and the recipient can opt out of tracking from that link. Keep the line in. Removing it is your legal risk, not a feature.</p>
</section>
`
  });
}
