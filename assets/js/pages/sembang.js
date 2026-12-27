import { $, esc, now, timeStatus } from '../lib/util.js';
import { SEMBANG } from '../data/programmes.js';
import { badge } from '../components/cards.js';

const t = now();
$('#session-list').innerHTML = SEMBANG.sessions.map((s) => {
  const st = timeStatus(s, t); // 'completed' | 'ongoing' | 'upcoming'
  const label = st === 'completed' ? 'Completed' : st === 'ongoing' ? 'Happening now' : 'Upcoming';
  return `<article class="session ${st === 'completed' ? 'is-completed' : ''}">
    <div class="no">Session ${s.no}</div>
    <div class="when">${esc(s.dateText)} · ${esc(s.weekday)}</div>
    <h3>${esc(s.title)}</h3>
    <div class="theme">${esc(s.theme)}</div>
    ${badge(st, label)}
  </article>`;
}).join('');

/* A package with data-until (the 2-session bundle) disappears once that time has passed. */
document.querySelectorAll('.package[data-until]').forEach((el) => {
  if (t >= Date.parse(el.dataset.until)) el.remove();
});
const remaining = SEMBANG.sessions.filter((s) => timeStatus(s, t) !== 'completed');
if (remaining.length === 1) {
  const n = $('#session1-notice p');
  if (n) n.innerHTML = `<b>One session left: ${esc(remaining[0].title)}, ${esc(remaining[0].dateText)}.</b> Registration is per class (RM89).`;
}

/* Once every session has passed, say so instead of inviting registrations. */
if (SEMBANG.sessions.every((s) => timeStatus(s, t) === 'completed')) {
  const n = $('#session1-notice p');
  if (n) n.innerHTML = '<b>This series has ended.</b> Thank you to everyone who joined. Follow Sirah Academy for the next series.';
}
