const api = globalThis.browser || globalThis.chrome;
const $ = (id) => document.getElementById(id);

async function load() {
  const s = await api.storage.local.get({ server: OPENTRACK_SERVER, apiKey: '', trackByDefault: true });
  $('server').value = s.server;
  $('key').value = s.apiKey;
  $('default').checked = s.trackByDefault !== false;
  $('dash').href = s.server.replace(/\/$/, '') + '/dashboard';
  check(s.server, s.apiKey);
}

async function check(server, key) {
  if (!key) { $('status').textContent = 'No API key saved yet.'; return; }
  try {
    const res = await fetch(server.replace(/\/$/, '') + '/api/v1/me', { headers: { Authorization: 'Bearer ' + key } });
    if (!res.ok) { $('status').textContent = res.status === 401 ? 'That API key is not valid.' : 'Server error ' + res.status; return; }
    const d = await res.json();
    $('status').textContent = `${d.email} - ${d.plan} plan - ${d.used}${d.cap ? '/' + d.cap : ''} tracked this month`;
  } catch (e) { $('status').textContent = 'Cannot reach the server.'; }
}

$('save').addEventListener('click', async () => {
  const server = $('server').value.trim();
  const apiKey = $('key').value.trim();
  await api.storage.local.set({ server, apiKey, trackByDefault: $('default').checked });
  $('dash').href = server.replace(/\/$/, '') + '/dashboard';
  $('status').textContent = 'Saved. Reload Gmail.';
  check(server, apiKey);
});
load();
