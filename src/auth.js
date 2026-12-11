import crypto from 'node:crypto';

export function newId(prefix) {
  const alphabet = '0123456789abcdefghjkmnpqrstvwxyz';
  const bytes = crypto.randomBytes(12);
  let out = '';
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return prefix ? `${prefix}_${out}` : out;
}

export function newApiKey() {
  return 'ot_live_' + crypto.randomBytes(24).toString('base64url');
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  try {
    const [, salt, hash] = String(stored).split('$');
    if (!salt || !hash) return false;
    const calc = crypto.scryptSync(password, salt, 64);
    const known = Buffer.from(hash, 'hex');
    return calc.length === known.length && crypto.timingSafeEqual(calc, known);
  } catch {
    return false;
  }
}

export function hashIp(ip) {
  const salt = process.env.IP_SALT || 'opentrack-static-salt';
  return crypto.createHash('sha256').update(String(ip) + salt).digest('hex').slice(0, 16);
}

export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

export function monthKey(d = new Date()) {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
