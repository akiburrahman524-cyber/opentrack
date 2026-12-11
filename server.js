import express from 'express';
import crypto from 'node:crypto';
import { initDb, all, get, run } from './src/db.js';
import {
  newId, newApiKey, hashPassword, verifyPassword, hashIp, parseCookies, monthKey
} from './src/auth.js';
import { buildTrackedHtml, classifyOpen, summariseEvents } from './src/track.js';
import { PLANS, planFor, BILLING_ENABLED } from './src/plans.js';
import { landing, pricingPage, authPage, layout, esc } from './src/views.js';
import { dashboard, emailDetail, upgradePage, docsPage } from './src/views-dash.js';

const app = express();
const PORT = process.env.PORT || 8787;
const SESSION_DAYS = 30;
const FREE_CAP = Number(process.env.FREE_MONTHLY_CAP || 50);
const PIXEL = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

function baseUrl(req) {
  if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL.replace(/\/$/, '');
  return `${req.protocol}://${req.get('host')}`;
}

function clientIp(req) {
  return (req.get('x-forwarded-for') || req.socket.remoteAddress || '').split(',')[0].trim();
}

app.set('trust proxy', true);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use('/assets', express.static('public', { maxAge: '1h' }));
app.use('/downloads', express.static('build', { maxAge: '5m' }));
app.get('/app.css', (_req, res) => res.sendFile(new URL('./public/app.css', import.meta.url).pathname));
app.get('/dash.js', (_req, res) => res.sendFile(new URL('./public/dash.js', import.meta.url).pathname));

// ---------- accounts and sessions ----------
const attempts = new Map();
function throttled(key, limit = 12, windowMs = 10 * 60 * 1000) {
  const now = Date.now();
  const rec = attempts.get(key) || { n: 0, reset: now + windowMs };
  if (now > rec.reset) { rec.n = 0; rec.reset = now + windowMs; }
  rec.n += 1;
  attempts.set(key, rec);
  return rec.n > limit;
}

async function createSession(res, accountId) {
  const id = newId('ses');
  const now = Date.now();
  await run('INSERT INTO sessions (id, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
    [id, accountId, now, now + SESSION_DAYS * 864e5]);
  res.cookie('ot_session', id, { httpOnly: true, sameSite: 'lax', maxAge: SESSION_DAYS * 864e5, secure: baseUrl({ protocol: 'https', get: () => '' }) !== '' });
}

async function accountFromCookie(req) {
  const id = parseCookies(req.get('cookie')).ot_session;
  if (!id) return null;
  const s = await get('SELECT * FROM sessions WHERE id = ?', [id]);
  if (!s || Number(s.expires_at) < Date.now()) return null;
  return get('SELECT * FROM accounts WHERE id = ?', [s.account_id]);
}

async function accountFromKey(req) {
  const header = req.get('authorization') || '';
  const key = header.replace(/^Bearer\s+/i, '').trim();
  if (!key) return null;
  return get('SELECT * FROM accounts WHERE api_key = ?', [key]);
}

async function monthlyUsage(accountId) {
  const row = await get('SELECT COUNT(*) AS n FROM tracked_emails WHERE account_id = ? AND month_key = ?',
    [accountId, monthKey()]);
  return Number(row?.n || 0);
}

// ---------- public pages ----------
app.get('/', (_req, res) => res.send(landing()));
app.get('/pricing', async (req, res) => res.send(pricingPage(await accountFromCookie(req))));
app.get('/docs', async (req, res) => res.send(docsPage({ account: await accountFromCookie(req) })));

app.get('/signup', (req, res) => res.send(authPage({ mode: 'signup', error: req.query.error })));
app.get('/login', (req, res) => res.send(authPage({ mode: 'login', error: req.query.error })));

app.post('/signup', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (throttled('signup:' + clientIp(req))) return res.redirect('/signup?error=' + encodeURIComponent('Too many attempts, wait a few minutes.'));
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.redirect('/signup?error=' + encodeURIComponent('Enter a valid email address.'));
  if (password.length < 8) return res.redirect('/signup?error=' + encodeURIComponent('Password needs at least 8 characters.'));
  if (await get('SELECT id FROM accounts WHERE email = ?', [email])) {
    return res.redirect('/signup?error=' + encodeURIComponent('That email already has an account. Log in instead.'));
  }
  const id = newId('acc');
  await run('INSERT INTO accounts (id, email, password_hash, api_key, plan, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [id, email, hashPassword(password), newApiKey(), 'free', Date.now()]);
  await createSession(res, id);
  res.redirect('/dashboard');
});

app.post('/login', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (throttled('login:' + clientIp(req))) return res.redirect('/login?error=' + encodeURIComponent('Too many attempts, wait a few minutes.'));
  const account = await get('SELECT * FROM accounts WHERE email = ?', [email]);
  if (!account || !verifyPassword(password, account.password_hash)) {
    return res.redirect('/login?error=' + encodeURIComponent('Email or password is wrong.'));
  }
  await createSession(res, account.id);
  res.redirect('/dashboard');
});

app.post('/logout', async (req, res) => {
  const id = parseCookies(req.get('cookie')).ot_session;
  if (id) await run('DELETE FROM sessions WHERE id = ?', [id]);
  res.clearCookie('ot_session');
  res.redirect('/');
});

// ---------- dashboard ----------
app.get('/dashboard', async (req, res) => {
  const account = await accountFromCookie(req);
  if (!account) return res.redirect('/login');
  const emails = await all('SELECT * FROM tracked_emails WHERE account_id = ? ORDER BY created_at DESC LIMIT 200', [account.id]);
  const out = [];
  for (const e of emails) {
    const events = await all('SELECT * FROM events WHERE email_id = ? ORDER BY ts ASC', [e.id]);
    const s = summariseEvents(events);
    out.push({ ...e, ...s, low_confidence: s.lowConfidence });
  }
  res.send(dashboard({ account, emails: out, usage: await monthlyUsage(account.id) }));
});

app.get('/emails/:id', async (req, res) => {
  const account = await accountFromCookie(req);
  if (!account) return res.redirect('/login');
  const email = await get('SELECT * FROM tracked_emails WHERE id = ? AND account_id = ?', [req.params.id, account.id]);
  if (!email) return res.status(404).send(layout({ title: 'Not found', account, body: '<h1>Email not found</h1>' }));
  const events = await all('SELECT * FROM events WHERE email_id = ? ORDER BY ts ASC', [email.id]);
  const links = await all('SELECT * FROM links WHERE email_id = ? ORDER BY position ASC', [email.id]);
  const withTargets = [];
  for (const l of links) {
    const clicks = await get("SELECT COUNT(*) AS n FROM events WHERE email_id = ? AND kind = 'click' AND link_id = ?", [email.id, l.id]);
    withTargets.push({ ...l, clicks: Number(clicks?.n || 0) });
  }
  res.send(emailDetail({ account, email, events, links: withTargets }));
});

app.get('/upgrade', async (req, res) => {
  const account = await accountFromCookie(req);
  if (!account) return res.redirect('/login');
  res.send(upgradePage({ account, usage: await monthlyUsage(account.id) }));
});

app.post('/api-key/rotate', async (req, res) => {
  const account = await accountFromCookie(req);
  if (!account) return res.redirect('/login');
  await run('UPDATE accounts SET api_key = ? WHERE id = ?', [newApiKey(), account.id]);
  res.redirect('/dashboard');
});

// ---------- tracking endpoints ----------
app.options('/api/v1/track', (_req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Headers', 'authorization, content-type');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.sendStatus(204);
});

app.post('/api/v1/track', async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  const account = await accountFromKey(req);
  if (!account) return res.status(401).json({ error: 'invalid_api_key' });
  const plan = planFor(account);
  const cap = plan.cap === Infinity ? Infinity : Math.min(plan.cap, FREE_CAP);
  const used = await monthlyUsage(account.id);
  if (used >= cap) {
    return res.status(402).json({ error: 'monthly_limit', used, cap, plan: plan.id, upgrade: '/upgrade' });
  }
  const subject = String(req.body.subject || '').slice(0, 500);
  const recipients = String(req.body.recipients || '').slice(0, 1000);
  const html = String(req.body.html || '');
  if (!html.trim()) return res.status(400).json({ error: 'empty_body' });
  if (html.length > 500000) return res.status(413).json({ error: 'body_too_large' });

  const id = newId('eml');
  const optToken = crypto.randomBytes(12).toString('base64url');
  const base = baseUrl(req);
  const { html: trackedHtml, links } = buildTrackedHtml(html, id, base);
  const notice = plan.promoLine
    ? 'Sender notified with OpenTrack'
    : 'This email uses open tracking';
  const footer = `<p style="font-size:11px;line-height:1.5;color:#8a8f98;margin:16px 0 0">` +
    `${notice} &middot; <a href="${base}/o/${id}?t=${optToken}" style="color:#8a8f98">Opt out</a></p>`;
  const finalHtml = /<\/body>/i.test(trackedHtml)
    ? trackedHtml.replace(/<\/body>/i, `${footer}</body>`)
    : trackedHtml + footer;

  await run(`INSERT INTO tracked_emails (id, account_id, subject, recipients, html, source, month_key, created_at, opted_out, opt_token)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    [id, account.id, subject, recipients, finalHtml, String(req.body.source || 'extension').slice(0, 40), monthKey(), Date.now(), optToken]);
  for (const l of links) {
    await run('INSERT INTO links (id, email_id, target, position) VALUES (?, ?, ?, ?)', [l.id, id, l.target, l.position]);
  }
  res.json({ id, html: finalHtml, pixel_url: `${base}/p/${id}.gif`, links: links.map((l) => l.target), used: used + 1, cap: cap === Infinity ? null : cap });
});

async function recordEvent({ email, kind, req, linkId = null, client = null, confidence = null, note = null }) {
  if (!email || Number(email.opted_out) === 1) return;
  await run(`INSERT INTO events (id, email_id, kind, ts, ua, ip_hash, referer, link_id, client, note)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [newId('evt'), email.id, kind, Date.now(), String(req.get('user-agent') || '').slice(0, 400),
      hashIp(clientIp(req)), String(req.get('referer') || '').slice(0, 400), linkId, client,
      note ? `${note}${confidence ? ' (' + confidence + ')' : ''}` : confidence]);
}

app.get('/p/:id.gif', async (req, res) => {
  res.set('Content-Type', 'image/gif');
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private, max-age=0');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  res.set('Access-Control-Allow-Origin', '*');
  const email = await get('SELECT * FROM tracked_emails WHERE id = ?', [req.params.id.replace(/\.gif$/, '')]);
  if (email) {
    const prior = await all('SELECT * FROM events WHERE email_id = ? ORDER BY ts DESC LIMIT 5', [email.id]);
    const c = classifyOpen({ ua: req.get('user-agent'), ipHash: hashIp(clientIp(req)), priorEvents: prior });
    await recordEvent({ email, kind: 'open', req, client: c.client, confidence: c.confidence, note: c.note });
  }
  res.send(PIXEL);
});

app.get('/c/:emailId/:linkId', async (req, res) => {
  const email = await get('SELECT * FROM tracked_emails WHERE id = ?', [req.params.emailId]);
  const link = await get('SELECT * FROM links WHERE id = ? AND email_id = ?', [req.params.linkId, req.params.emailId]);
  if (!link) return res.status(404).send('Link not found');
  if (!/^https?:\/\//i.test(link.target)) return res.status(400).send('Bad link');
  await recordEvent({
    email, kind: 'click', req, linkId: link.id,
    client: String(req.get('user-agent') || '').slice(0, 40) || 'unknown', confidence: 'high',
    note: 'Clicked ' + link.target.slice(0, 120)
  });
  res.redirect(302, link.target);
});

app.get('/o/:id', async (req, res) => {
  const email = await get('SELECT * FROM tracked_emails WHERE id = ?', [req.params.id]);
  if (email && req.query.t === email.opt_token) {
    await run('UPDATE tracked_emails SET opted_out = 1 WHERE id = ?', [email.id]);
  }
  res.send(layout({
    title: 'Opted out',
    body: `<section class="narrow"><h1>Tracking turned off</h1>
    <p>No more opens or clicks will be recorded for this email. The sender may still have seen earlier opens.</p></section>`
  }));
});

// ---------- api ----------
app.get('/api/v1/me', async (req, res) => {
  const account = await accountFromKey(req);
  if (!account) return res.status(401).json({ error: 'invalid_api_key' });
  const plan = planFor(account);
  res.json({
    email: account.email, plan: plan.id, used: await monthlyUsage(account.id),
    cap: plan.cap === Infinity ? null : plan.cap, billing_enabled: BILLING_ENABLED
  });
});

app.post('/api/v1/admin/set-plan', async (req, res) => {
  const token = req.get('x-admin-token');
  if (!process.env.ADMIN_TOKEN || token !== process.env.ADMIN_TOKEN) return res.status(403).json({ error: 'forbidden' });
  const { email, plan } = req.body || {};
  if (!PLANS[plan]) return res.status(400).json({ error: 'unknown_plan', plans: Object.keys(PLANS) });
  const account = await get('SELECT * FROM accounts WHERE email = ?', [String(email || '').toLowerCase()]);
  if (!account) return res.status(404).json({ error: 'no_account' });
  await run('UPDATE accounts SET plan = ? WHERE id = ?', [plan, account.id]);
  res.json({ ok: true, email: account.email, plan });
});

app.get('/healthz', (_req, res) => res.json({ ok: true, billing: BILLING_ENABLED, plans: Object.keys(PLANS) }));

const driver = await initDb();
app.listen(PORT, () => console.log(`OpenTrack on :${PORT} using ${driver}`));
