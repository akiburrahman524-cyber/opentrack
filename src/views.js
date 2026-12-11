import { PLANS, BILLING_ENABLED } from './plans.js';

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function layout({ title, account, body, active = '' }) {
  const nav = account
    ? `<nav class="nav">
        <a class="brand" href="/dashboard"><span class="dot"></span>OpenTrack</a>
        <div class="navlinks">
          <a class="${active === 'dash' ? 'on' : ''}" href="/dashboard">Emails</a>
          <a class="${active === 'upgrade' ? 'on' : ''}" href="/upgrade">Plans</a>
          <a class="${active === 'docs' ? 'on' : ''}" href="/docs">Limits &amp; privacy</a>
          <form method="post" action="/logout" class="inline"><button class="link">Log out</button></form>
        </div>
      </nav>`
    : `<nav class="nav">
        <a class="brand" href="/"><span class="dot"></span>OpenTrack</a>
        <div class="navlinks">
          <a href="/pricing">Pricing</a>
          <a href="/docs">Limits</a>
          <a href="/login">Log in</a>
          <a class="cta" href="/signup">Get started</a>
        </div>
      </nav>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} - OpenTrack</title>
<link rel="stylesheet" href="/app.css">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='8' fill='%234f8cff'/><circle cx='16' cy='16' r='5' fill='%230b1020'/></svg>">
</head>
<body>
${nav}
<main class="wrap">
${body}
</main>
<footer class="foot">
  <div>
    <strong>OpenTrack</strong> - open and click tracking for Gmail.
    <span class="muted">Tracking only works where recipients are told. Never use it to watch people without their knowledge.</span>
  </div>
  <div class="muted small">
    <a href="/docs">Limits, privacy and what this cannot do</a>
  </div>
</footer>
<script src="/dash.js" defer></script>
</body>
</html>`;
}

export function landing() {
  return layout({
    title: 'Know when your email was opened',
    body: `
<section class="hero">
  <h1>Know when your email<br>was actually opened.</h1>
  <p class="lead">OpenTrack adds a quiet tracking pixel and tracked links to the emails you send from Gmail, then shows you opens, repeat opens and clicks on one dashboard. It also tells you when the signal is weak.</p>
  <div class="row">
    <a class="btn" href="/signup">Create a free account</a>
    <a class="btn ghost" href="/docs">Read the limits first</a>
  </div>
  <p class="muted small">Free plan: ${PLANS.free.cap} tracked emails a month. No card, ever, for the free plan.</p>
</section>

<section class="grid3">
  <div class="card"><h3>1. Install the extension</h3><p>Load the OpenTrack add-on in Firefox or Chrome, paste your API key once.</p></div>
  <div class="card"><h3>2. Send as usual</h3><p>A small "Track" switch sits in the Gmail compose window. Links are rewritten and a pixel is added at send time.</p></div>
  <div class="card"><h3>3. Watch the dashboard</h3><p>Open count, last open time, device guess, click count, and a confidence note for each event.</p></div>
</section>

<section class="panel">
  <h2>What it can do</h2>
  <ul class="ticks">
    <li>Open tracking with a 1x1 pixel, including repeat opens and exact timestamps</li>
    <li>Click tracking: links are rewritten to pass through OpenTrack, then redirect to the real destination</li>
    <li>Per-email view: every open and click in order, with client guess and confidence</li>
    <li>Monthly usage against your plan, enforced on the server</li>
  </ul>
  <h2>What it cannot do</h2>
  <ul class="crosses">
    <li><strong>It cannot see downloads of files attached to the email.</strong> Attachments leave Gmail directly; there is no pixel inside a PDF or a Word file. Anything claiming otherwise is guessing.</li>
    <li>It cannot tell you a person read the words, only that an image was fetched or a link was clicked.</li>
    <li>It does not work in Gmail's plain-text mode or when the recipient blocks images.</li>
  </ul>
</section>

${pricingBlock()}
`
  });
}

export function pricingBlock() {
  const cards = Object.values(PLANS)
    .map((p) => {
      const price = p.price === 0 ? '$0' : `$${p.price.toFixed(2)}`;
      const per = p.price === 0 ? 'forever' : 'per user / month';
      return `<div class="card plan ${p.id === 'pro' ? 'featured' : ''}">
        <div class="planhead"><h3>${p.name}</h3>${p.id === 'pro' ? '<span class="pill">Popular</span>' : ''}</div>
        <div class="price">${price}<span class="per">${per}</span></div>
        <p class="muted">${p.tagline}</p>
        <ul>${p.features.map((f) => `<li>${f}</li>`).join('')}</ul>
        <a class="btn ${p.id === 'free' ? 'ghost' : ''}" href="/signup">${p.id === 'free' ? 'Start free' : 'Choose ' + p.name}</a>
      </div>`;
    })
    .join('');
  return `<section id="pricing"><h2>Pricing</h2>
  <div class="grid3 plans">${cards}</div>
  <p class="muted small">${BILLING_ENABLED ? '' : 'Paid plans are shown for the plan structure only. Card payments are not connected yet, so nobody can be charged: the free plan is the only active plan today.'}</p>
  </section>`;
}

export function pricingPage(account) {
  return layout({ title: 'Pricing', account, active: 'upgrade', body: pricingBlock() });
}

export function authPage({ mode, error }) {
  const isSignup = mode === 'signup';
  return layout({
    title: isSignup ? 'Create account' : 'Log in',
    body: `
<section class="narrow">
  <h1>${isSignup ? 'Create your account' : 'Log in'}</h1>
  ${error ? `<p class="error">${esc(error)}</p>` : ''}
  <form method="post" action="/${isSignup ? 'signup' : 'login'}" class="stack">
    <label>Email<input type="email" name="email" required autocomplete="email" placeholder="you@example.com"></label>
    <label>Password<input type="password" name="password" required minlength="8" autocomplete="${isSignup ? 'new-password' : 'current-password'}" placeholder="At least 8 characters"></label>
    <button class="btn" type="submit">${isSignup ? 'Create account' : 'Log in'}</button>
  </form>
  <p class="muted">${isSignup
      ? 'No card, no email verification loop. Your API key appears on the dashboard as soon as you sign up.'
      : 'New here? <a href="/signup">Create an account</a>.'}</p>
</section>`
  });
}
