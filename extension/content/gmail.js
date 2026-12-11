// OpenTrack content script for Gmail.
// Adds a Track switch to every compose window and rewrites links + pixel at send time.
(() => {
  const api = globalThis.browser || globalThis.chrome;
  const DEFAULTS = { server: OPENTRACK_SERVER, apiKey: '', trackByDefault: true };
  let settings = { ...DEFAULTS };
  let settingsLoaded = false;

  async function loadSettings() {
    try {
      const got = await api.storage.local.get(DEFAULTS);
      settings = { ...DEFAULTS, ...got };
    } catch (e) {
      console.warn('[OpenTrack] settings load failed', e);
    }
    settingsLoaded = true;
  }
  loadSettings();
  api.storage.onChanged.addListener((changes) => {
    for (const k of Object.keys(changes)) settings[k] = changes[k].newValue;
  });

  const COMPOSE_SEL = 'div[role="dialog"], div.AD';
  const state = new WeakMap(); // compose element -> { tracked, busy, chip, bypass }

  function findComposeBody(root) {
    return root.querySelector('div[aria-label="Message Body"][contenteditable="true"]') ||
      root.querySelector('div[aria-label="Message Body"]') ||
      root.querySelector('div.editable[contenteditable="true"]');
  }
  function findSendButton(root) {
    const candidates = root.querySelectorAll('[role="button"], .T-I');
    for (const el of candidates) {
      const label = (el.getAttribute('aria-label') || el.getAttribute('data-tooltip') || '').trim();
      if (/^send\b/i.test(label) && !el.closest('[role="menu"]')) return el;
    }
    return null;
  }
  function recipientsOf(root) {
    const found = new Set();
    root.querySelectorAll('[email]').forEach((n) => {
      const v = n.getAttribute('email');
      if (v && v.includes('@')) found.add(v);
    });
    if (!found.size) {
      const box = root.querySelector('div[aria-label^="To"]');
      const txt = (box?.getAttribute('aria-label') || box?.textContent || '').trim();
      const m = txt.match(/[^@\s,;]+@[^@\s,;]+/g);
      if (m) m.forEach((x) => found.add(x));
    }
    return [...found].join(', ');
  }
  function subjectOf(root) {
    const input = root.querySelector('input[name="subjectbox"]') ||
      root.querySelector('input[aria-label="Subject"]');
    return input ? input.value : '';
  }

  function toast(container, text, kind = 'info', ms = 6000) {
    let el = container.querySelector('.ot-toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'ot-toast';
      container.appendChild(el);
    }
    el.textContent = text;
    el.dataset.kind = kind;
    el.style.display = 'block';
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.display = 'none'; }, ms);
  }

  function makeChip(container, st) {
    const chip = document.createElement('div');
    chip.className = 'ot-chip';
    chip.setAttribute('role', 'button');
    chip.title = 'Track opens and clicks for this email';
    const paint = () => {
      chip.dataset.on = st.tracked ? 'true' : 'false';
      chip.innerHTML = `<span class="ot-dot"></span><span>${st.tracked ? 'Tracking on' : 'Tracking off'}</span>`;
    };
    chip.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      st.tracked = !st.tracked;
      paint();
      if (!settings.apiKey && st.tracked) toast(container, 'Add your OpenTrack API key in the extension popup first.', 'warn', 8000);
    });
    paint();
    const toolbar = container.querySelector('.btC') || container.querySelector('.aDh');
    if (toolbar && toolbar.parentElement) toolbar.parentElement.insertBefore(chip, toolbar);
    else container.appendChild(chip);
    return chip;
  }

  function setupCompose(container) {
    if (!container || state.has(container)) return;
    const st = { tracked: settings.trackByDefault !== false, busy: false, bypass: false };
    state.set(container, st);
    st.chip = makeChip(container, st);
  }

  async function track(container, st) {
    const body = findComposeBody(container);
    if (!body) throw new Error('no body');
    const payload = {
      subject: subjectOf(container),
      recipients: recipientsOf(container),
      html: body.innerHTML,
      source: 'gmail-extension'
    };
    const res = await fetch(`${settings.server.replace(/\/$/, '')}/api/v1/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settings.apiKey}` },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `HTTP ${res.status}`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    body.innerHTML = data.html;
    body.dispatchEvent(new InputEvent('input', { bubbles: true }));
    return data;
  }

  // Capture-phase click on any Send button so we can rewrite before Gmail serialises the body.
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest?.('[role="button"], .T-I');
    if (!btn) return;
    const label = (btn.getAttribute('aria-label') || btn.getAttribute('data-tooltip') || '').trim();
    if (!/^send\b/i.test(label)) return;
    const container = btn.closest(COMPOSE_SEL);
    if (!container) return;
    const st = state.get(container);
    if (!st || st.bypass) return;
    if (!st.tracked) return;

    e.preventDefault();
    e.stopPropagation();
    if (st.busy) return;
    st.busy = true;
    if (!settings.apiKey) {
      toast(container, 'No API key saved, sending without tracking.', 'warn', 7000);
      st.busy = false;
      resend(btn, st);
      return;
    }
    try {
      toast(container, 'Adding tracking...', 'info', 3000);
      await track(container, st);
      toast(container, 'Tracked. Sending...', 'ok', 3000);
      await new Promise((r) => setTimeout(r, 120));
      st.busy = false;
      resend(btn, st);
    } catch (err) {
      st.busy = false;
      let msg = 'Tracking failed, sending without it.';
      if (err.status === 402) msg = `Monthly limit reached (${err.data?.used}/${err.data?.cap}). Sending without tracking.`;
      if (err.status === 401) msg = 'API key rejected. Sending without tracking.';
      toast(container, msg, 'warn', 9000);
      setTimeout(() => resend(btn, st), 400);
    }
  }, true);

  function resend(btn, st) {
    st.bypass = true;
    btn.click();
    setTimeout(() => { st.bypass = false; }, 800);
  }

  // Find existing compose windows and watch for new ones.
  function scan() {
    document.querySelectorAll(COMPOSE_SEL).forEach((el) => {
      if (findComposeBody(el) && findSendButton(el)) setupCompose(el);
    });
  }
  const mo = new MutationObserver(() => {
    if (!settingsLoaded) return;
    scan();
  });
  mo.observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(scan, 1500);
  setTimeout(scan, 4000);
  setInterval(scan, 4000);
})();
