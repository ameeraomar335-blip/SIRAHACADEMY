/** Small shared helpers: HTML escaping, date status, DOM shortcuts. */

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Escape any value for safe insertion into HTML text or attributes. */
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/** Current time; overridable for tests via ?now=2027-01-20T00:00:00+08:00 (non-production aid). */
export function now() {
  const q = new URLSearchParams(location.search).get('now');
  const t = q ? Date.parse(q) : NaN;
  return Number.isFinite(t) ? t : Date.now();
}

/**
 * Status of a dated item.
 *  - explicit `status: 'completed'` always wins
 *  - no confirmed start → 'tba'
 *  - ended → 'completed'; started but not ended → 'ongoing'; else 'upcoming'
 */
export function timeStatus(item, t = now()) {
  if (item.status === 'completed') return 'completed';
  if (!item.start) return 'tba';
  const s = Date.parse(item.start), e = Date.parse(item.end || item.start);
  if (t > e) return 'completed';
  if (t >= s) return 'ongoing';
  return 'upcoming';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Date parts in the event's own UTC offset (taken from the ISO string). */
export function localParts(iso) {
  const m = String(iso).match(/([+-])(\d{2}):(\d{2})$/);
  const off = m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
  const d = new Date(Date.parse(iso) + off * 60000);
  return { day: d.getUTCDate(), mon: MONTHS[d.getUTCMonth()], year: d.getUTCFullYear(), dow: DAYS[d.getUTCDay()] };
}

export const STATUS_LABEL = {
  upcoming: 'Upcoming', completed: 'Completed', ongoing: 'Happening now', tba: 'Details to be announced',
  open: 'Registration open', interest: 'Register interest', closed: 'Registration closed'
};

export function waLink(number, text) {
  return 'https://wa.me/' + number + (text ? '?text=' + encodeURIComponent(text) : '');
}
