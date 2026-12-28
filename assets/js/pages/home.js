import { $, $$, esc, now } from '../lib/util.js';
import { PROGRAMMES, JOURNEY, RAMADAN, PATH_OPTIONS, NAF_COUNTRIES } from '../data/programmes.js';
import { programmeCard, eventRow } from '../components/cards.js';
import { upcomingEvents, nextFor, ramadanCountdown } from '../lib/schedule.js';
import { getPref, setPref, clearPref, getName } from '../lib/prefs.js';
import { observeReveals, countUp } from '../site.js';
import { motionOn } from '../motion.js';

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
  const stage = $('#hero-stage');
  if (!stage) return;

  // Stars: three box-shadow layers (one element each) instead of a hundred twinkling elements.
  const layers = $$('#stars .star-layer');
  const per = innerWidth < 600 ? 22 : 45;
  layers.forEach((layer, k) => {
    const dots = [];
    for (let i = 0; i < per; i++) {
      const size = k === 2 ? 1.2 : Math.random() < 0.8 ? 0.4 : 0.9;
      dots.push(`${(Math.random() * 100).toFixed(2)}vw ${(Math.random() * 60).toFixed(2)}vh 0 ${size}px rgba(255,246,236,${(0.55 + Math.random() * 0.45).toFixed(2)})`);
    }
    layer.style.boxShadow = dots.join(',');
  });

  if (!motionOn) return; // reduced motion or no GSAP: the CSS shows a still dusk scene
  const gsap = window.gsap;
  const q = (sel) => stage.querySelector(sel);

  // Scroll: the stage is pinned while the night turns to dawn (scrubbed, so it follows the scroll exactly).
  const tl = gsap.timeline({
    defaults: { ease: 'none', duration: 1 },
    scrollTrigger: { trigger: stage, start: 'top top', end: () => '+=' + Math.round(innerHeight * (innerWidth < 600 ? 0.8 : 1.1)), pin: true, scrub: 0.6, anticipatePin: 1, invalidateOnRefresh: true }
  });
  tl.to(q('.sky-dawn'), { opacity: 1 }, 0)
    .to(q('.stars'), { opacity: 0, yPercent: -12 }, 0)
    .to(q('.moon-wrap'), { yPercent: -160, opacity: 0 }, 0)
    .to(q('.lanterns'), { yPercent: -30, opacity: 0.35 }, 0)
    .fromTo(q('.sun'), { yPercent: 70, opacity: 0, scale: 0.85 }, { yPercent: 0, opacity: 1, scale: 1, duration: 0.85 }, 0.15)
    .to(q('.horizon-glow'), { opacity: 1, duration: 0.8 }, 0.2)
    .to(q('.skyline.far'), { yPercent: -6, opacity: 0.55 }, 0)
    .to(q('.skyline.near'), { yPercent: -2 }, 0)
    .to(q('.scroll-cue'), { opacity: 0, duration: 0.12 }, 0)
    .to(q('.hero-copy'), { y: -80, opacity: 0, duration: 0.45, ease: 'power1.in' }, 0.02);

  // Desktop: the sky layers drift gently with the pointer (quickTo keeps it to one smooth tween per layer).
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    const drift = [['.stars', 14], ['.moon-wrap', 26], ['.skyline.far', 10], ['.skyline.near', 22], ['.lanterns', 18]]
      .map(([sel, d]) => ({ x: gsap.quickTo(q(sel), 'x', { duration: 1.2, ease: 'power3.out' }), y: gsap.quickTo(q(sel), 'y', { duration: 1.2, ease: 'power3.out' }), d }));
    stage.addEventListener('pointermove', (e) => {
      const mx = e.clientX / innerWidth - 0.5, my = e.clientY / innerHeight - 0.5;
      drift.forEach((l) => { l.x(-mx * l.d); l.y(-my * l.d * 0.6); });
    });
    stage.addEventListener('pointerleave', () => drift.forEach((l) => { l.x(0); l.y(0); }));
  }
})();
