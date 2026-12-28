import { $, $$, esc, now } from '../lib/util.js';
import { PROGRAMMES, JOURNEY, RAMADAN, PATH_OPTIONS, NAF_COUNTRIES } from '../data/programmes.js';
import { programmeCard, eventRow } from '../components/cards.js';
import { upcomingEvents, nextFor, ramadanCountdown } from '../lib/schedule.js';
import { getPref, setPref, clearPref, getName } from '../lib/prefs.js';
import { observeReveals, countUp } from '../site.js';

/* Links shared before the move (e.g. …vercel.app/#register) pointed at sections of the
   old single-page travel site. Forward those anchors to the Journey page. */
const LEGACY_ANCHORS = ['register', 'journey', 'package', 'mentor', 'why', 'letter'];
const hash = location.hash.slice(1);
if (LEGACY_ANCHORS.includes(hash)) location.replace('/journeys/journey-with-purpose/#' + hash);

const t = now();
const byId = Object.fromEntries(PROGRAMMES.map((p) => [p.id, p]));
const matchFor = (seeking) => PROGRAMMES.find((p) => (p.seeking || []).includes(seeking));

/* ---------- greeting (only if the visitor shared a first name on the Journey page) ---------- */
const name = getName();
if (name) { const g = $('#greeting'); g.textContent = `Assalamualaikum, ${name}. Welcome back.`; g.hidden = false; }

/* ---------- "next up" card in the hero ---------- */
const events = upcomingEvents(t);
function renderNextUp(pref) {
  const box = $('#next-up');
  const preferred = pref.seeking && matchFor(pref.seeking);
  const e = (preferred && events.find((x) => x.programmeId === preferred.id)) || events[0];
  if (!e) { box.hidden = true; return; }
  const n = nextFor(e.programmeId, t);
  box.href = e.url;
  box.innerHTML = `<span class="k">${preferred && e.programmeId === preferred.id ? 'Next for you' : 'Coming up next'}</span>
    <b>${esc(e.programme)}</b><span>${esc(e.title)}</span><small>${esc(n ? n.label.replace(/^Next: /, '') : '')}</small>`;
  box.hidden = false;
}

/* ---------- programme cards, recommended first ---------- */
function renderCards(pref) {
  const rec = pref.seeking && matchFor(pref.seeking);
  const list = rec ? [rec, ...PROGRAMMES.filter((p) => p !== rec)] : PROGRAMMES;
  $('#featured-programmes').innerHTML = list.map((p) => programmeCard(p, {
    recommended: rec === p, next: nextFor(p.id, t)
  })).join('');
}

/* ---------- Find your path ---------- */
const opts = $('#path-options'), result = $('#path-result'), reset = $('#path-reset');
opts.innerHTML = PATH_OPTIONS.map((o) =>
  `<button type="button" class="choice" data-seeking="${esc(o.key)}" aria-pressed="false"><b>${esc(o.label)}</b><small>${esc(o.hint)}</small></button>`).join('');

function renderResult(pref) {
  $$('.choice', opts).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.seeking === pref.seeking)));
  reset.hidden = !pref.seeking;
  const p = pref.seeking && matchFor(pref.seeking);
  if (!p) { result.hidden = true; result.innerHTML = ''; return; }
  const n = nextFor(p.id, t);
  let url = p.url;
  if (p.id === 'nisa-al-fajr') {
    // Country remembered from an earlier visit to the Nisa' Al-Fajr page, if any.
    const slug = NAF_COUNTRIES.find((c) => c.name === pref.country)?.slug;
    if (slug) url += '?country=' + slug;
    url += '#editions';
  }
  result.innerHTML = `<p class="k">We'd suggest</p>
    <h3>${esc(p.name)}</h3>
    <p>${esc(p.plain)}</p>
    ${n ? `<p class="next-date">${esc(n.label)}</p>` : ''}
    <a class="btn" href="${esc(url)}">${esc(p.cta)} →</a>`;
  result.hidden = false;
}

function apply(pref) { renderResult(pref); renderCards(pref); renderNextUp(pref); }

opts.addEventListener('click', (e) => {
  const b = e.target.closest('.choice'); if (!b) return;
  const seeking = b.dataset.seeking;
  apply(setPref({ seeking }));
});
reset.addEventListener('click', () => { clearPref(); apply({}); });

apply(getPref());

/* ---------- Journey with Purpose, explained ---------- */
$('#jwp-route').innerHTML = JOURNEY.route.map((r, i) =>
  `<li><span class="step">${i + 1}</span><div><p class="days">${esc(r.days)}</p><h3>${esc(r.place)}</h3><p>${esc(r.text)}</p></div></li>`).join('');
const jwpNext = nextFor('journey-with-purpose', t);
$('#jwp-facts').innerHTML = [
  ['Dates', JOURNEY.dateText],
  ['Group', `Only ${JOURNEY.seats} travellers`],
  ['Package', `${JOURNEY.price} per person`],
  ['To book', `${JOURNEY.deposit} deposit · balance by ${JOURNEY.balanceDue}`],
  ['Operated by', 'Egypt Malaya Tours']
].map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('') +
  (jwpNext ? `<div><dt>Departure</dt><dd>${esc(jwpNext.label.replace(/^Next: /, ''))}</dd></div>` : '');

/* ---------- Road to Ramadan ---------- */
const days = ramadanCountdown(t);
if (days !== null) {
  const c = $('#ramadan-countdown');
  c.innerHTML = `<span class="num">${days}</span><span><b>${days === 1 ? 'day' : 'days'} until Ramadan ${esc(RAMADAN.year)}</b><br><small>Expected ${esc(RAMADAN.label)}, subject to moon sighting. Every programme below helps you prepare.</small></span>`;
  countUp($('.num', c), days);
  c.hidden = false;
}
$('#upcoming-events').innerHTML = events.length
  ? events.map(eventRow).join('')
  : '<li class="event"><div></div><div><h3>New dates coming soon</h3><div class="where">Follow our programme pages for announcements.</div></div></li>';

observeReveals();

/* ---------- hero: night sky that turns to Fajr as you scroll ---------- */
(() => {
  const stage = $('#hero-stage'), pin = $('#hero-pin'), stars = $('#stars');
  if (!stage || !pin) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Stars: placed once, in the upper sky, each with its own twinkle rhythm.
  const n = innerWidth < 600 ? 55 : 110;
  let html = '';
  for (let i = 0; i < n; i++) {
    const s = Math.random() < 0.85 ? 1 + Math.random() * 1.4 : 2.4 + Math.random();
    html += `<i style="left:${(Math.random() * 100).toFixed(2)}%;top:${(Math.random() * 62).toFixed(2)}%;width:${s.toFixed(1)}px;height:${s.toFixed(1)}px;--t:${(2.5 + Math.random() * 4).toFixed(1)}s;--d:-${(Math.random() * 5).toFixed(1)}s"></i>`;
  }
  stars.innerHTML = html;
  if (still) return;

  // Scroll progress through the pinned section: 0 = night, 1 = dawn.
  let ticking = false;
  const update = () => {
    ticking = false;
    const r = pin.getBoundingClientRect();
    const span = Math.max(1, r.height - stage.offsetHeight);
    const p = Math.min(1, Math.max(0, -r.top / span));
    stage.style.setProperty('--p', p.toFixed(3));
  };
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  update();

  // Desktop: the sky layers drift gently with the pointer.
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    stage.addEventListener('pointermove', (e) => {
      const r = stage.getBoundingClientRect();
      stage.style.setProperty('--mx', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
      stage.style.setProperty('--my', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
    });
    stage.addEventListener('pointerleave', () => { stage.style.setProperty('--mx', '0'); stage.style.setProperty('--my', '0'); });
  }
})();
