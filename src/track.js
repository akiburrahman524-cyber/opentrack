const ANCHOR_RE = /<a\b[^>]*>/gi;
const HREF_RE = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;

// Rewrite every http(s) anchor to go through our click endpoint and append the pixel.
export function buildTrackedHtml(html, emailId, baseUrl) {
  const links = [];
  let idx = 0;
  const rewritten = String(html).replace(ANCHOR_RE, (tag) => {
    const m = HREF_RE.exec(tag);
    if (!m) return tag;
    const href = (m[1] ?? m[2] ?? m[3] ?? '').trim();
    if (!/^https?:\/\//i.test(href)) return tag;
    if (href.startsWith(baseUrl)) return tag;
    const linkId = `lnk_${emailId}_${++idx}`;
    links.push({ id: linkId, target: href, position: idx });
    return tag.replace(m[0], `href="${baseUrl}/c/${emailId}/${linkId}"`);
  });
  const pixel =
    `<img src="${baseUrl}/p/${emailId}.gif" width="1" height="1" alt="" ` +
    `style="display:block;border:0;outline:none;width:1px;height:1px;max-height:1px;max-width:1px" />`;
  const body = /<\/body>/i.test(rewritten)
    ? rewritten.replace(/<\/body>/i, `${pixel}</body>`)
    : `${rewritten}${pixel}`;
  return { html: body, links };
}

const CLIENTS = [
  ['googleimageproxy', 'Gmail proxy'],
  ['ggpht', 'Gmail proxy'],
  ['yahoomailproxy', 'Yahoo proxy'],
  ['outlook', 'Outlook'],
  ['microsoft', 'Outlook'],
  ['applemail', 'Apple Mail'],
  ['thunderbird', 'Thunderbird'],
  ['iphone', 'iPhone Mail'],
  ['ipad', 'iPad Mail'],
  ['android', 'Android mail app'],
  ['chrome', 'Chrome / webmail'],
  ['safari', 'Safari / webmail'],
  ['firefox', 'Firefox / webmail']
];

export function describeClient(ua) {
  const s = String(ua || '').toLowerCase();
  if (!s) return 'Unknown client';
  for (const [needle, label] of CLIENTS) if (s.includes(needle)) return label;
  return 'Other client';
}

// Honest confidence: a proxied fetch is evidence the message was rendered somewhere,
// not proof a person read it.
export function classifyOpen({ ua, ipHash, priorEvents }) {
  const client = describeClient(ua);
  const notes = [];
  let confidence = 'medium';
  const proxied = /googleimageproxy|ggpht|yahoomailproxy/i.test(String(ua || ''));
  if (proxied) {
    confidence = 'low';
    notes.push('Fetched through the mail provider image proxy, so this can be a cache or prefetch rather than a person reading.');
  }
  const apple = /applemail|iphone|ipad|mac os x/i.test(String(ua || ''));
  if (apple && !proxied) {
    confidence = 'low';
    notes.push('Apple Mail can prefetch images with Mail Privacy Protection, which shows up as an open.');
  }
  const recent = (priorEvents || []).filter((e) => e.kind === 'open' && e.ip_hash === ipHash);
  const last = recent.sort((a, b) => Number(b.ts) - Number(a.ts))[0];
  if (last) {
    const gap = Date.now() - Number(last.ts);
    if (gap < 8000) {
      confidence = 'low';
      notes.push('Repeat fetch seconds after the previous one, likely the same render.');
    }
  }
  return { client, confidence, note: notes.join(' ') || null };
}

export function summariseEvents(events) {
  const opens = events.filter((e) => e.kind === 'open');
  const clicks = events.filter((e) => e.kind === 'click');
  const lowConfidence = opens.filter((e) => e.confidence === 'low').length;
  return {
    opens: opens.length,
    clicks: clicks.length,
    lowConfidence,
    lastOpen: opens.length ? Math.max(...opens.map((e) => Number(e.ts))) : null,
    lastClick: clicks.length ? Math.max(...clicks.map((e) => Number(e.ts))) : null
  };
}
