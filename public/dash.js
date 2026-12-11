// Reveal / copy API key, and render timestamps in the visitor's own timezone.
document.querySelectorAll('[data-reveal]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const el = document.getElementById('apikey');
    if (!el) return;
    const full = el.dataset.key;
    const hidden = el.dataset.hidden !== 'false';
    el.textContent = hidden ? full : full.slice(0, 12) + '••••••••';
    el.dataset.hidden = hidden ? 'false' : 'true';
    btn.textContent = hidden ? 'Hide' : 'Reveal';
  });
});
document.querySelectorAll('[data-copy]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const el = document.getElementById('apikey');
    if (!el) return;
    try { await navigator.clipboard.writeText(el.dataset.key); btn.textContent = 'Copied'; }
    catch { btn.textContent = 'Select it manually'; }
    setTimeout(() => (btn.textContent = 'Copy'), 1600);
  });
});
const pad = (n) => String(n).padStart(2, '0');
document.querySelectorAll('time[datetime]').forEach((el) => {
  const d = new Date(el.getAttribute('datetime'));
  if (Number.isNaN(d.getTime())) return;
  const diff = (Date.now() - d.getTime()) / 1000;
  const rel = diff < 60 ? 'just now' : diff < 3600 ? Math.round(diff / 60) + ' min ago'
    : diff < 86400 ? Math.round(diff / 3600) + ' h ago' : Math.round(diff / 86400) + ' d ago';
  el.textContent = d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' · ' + rel;
  el.title = d.toISOString();
});
