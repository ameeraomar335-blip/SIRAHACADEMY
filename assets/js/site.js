/** Shared behaviour for every Sirah Academy page: mobile menu, reveal-on-scroll, motion, footer year. */
import { $, $$ } from './lib/util.js';
import { motionOn, refreshMotion } from './motion.js';

/* mobile navigation */
const toggle = $('.nav-toggle'), nav = $('#site-nav');
if (toggle && nav) {
  const setOpen = (open) => { toggle.setAttribute('aria-expanded', String(open)); nav.classList.toggle('open', open); };
  toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('open')) { setOpen(false); toggle.focus(); } });
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
  matchMedia('(min-width: 861px)').addEventListener('change', (m) => { if (m.matches) setOpen(false); });
}

/* All motion below is skipped when the visitor prefers reduced motion. */
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* reveal: only elements still below the fold are hidden, so nothing flashes on load */
// Fallback only: when GSAP motion is on (motion.js), it reveals content instead.
const io = (!reduce && !motionOn && 'IntersectionObserver' in window) ? new IntersectionObserver((es) => es.forEach((e) => {
  if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
}), { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }) : null;

export function observeReveals(root = document) {
  if (motionOn) { refreshMotion(root); return; }
  if (!io) return;
  $$('.reveal:not([data-rv])', root).forEach((el) => {
    el.dataset.rv = '';
    if (el.getBoundingClientRect().top > innerHeight) { el.classList.add('pending'); io.observe(el); }
  });
}

// Content blocks that fade up as they scroll into view; siblings get a small stagger.
const AUTO_REVEAL = '.p-card, .chooser, .route > li, .jwp-facts > div, .countdown, .event-row, .speaker-card, .edition, .glance-box, .category-tile, .contact-item, .section-head';
function tagReveals() {
  if (!io) return;
  $$(AUTO_REVEAL).forEach((el) => {
    if (el.classList.contains('reveal')) return;
    el.classList.add('reveal');
    const i = [...el.parentElement.children].indexOf(el);
    el.style.setProperty('--d', Math.min(i, 5) * 90 + 'ms');
  });
  observeReveals();
}
tagReveals();
// Programme cards and event lists are rendered by page scripts after load: tag them as they appear.
if ((io || motionOn) && 'MutationObserver' in window) {
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; motionOn ? refreshMotion() : tagReveals(); });
  }).observe($('main') || document.body, { childList: true, subtree: true });
}

/* header shadow once the page scrolls, and a thin gold reading-progress bar */
const header = $('.site-header');
if (header) {
  const bar = document.createElement('span');
  bar.className = 'scroll-progress';
  bar.setAttribute('aria-hidden', 'true');
  header.appendChild(bar);
  let ticking = false;
  const onScroll = () => {
    ticking = false;
    const max = document.documentElement.scrollHeight - innerHeight;
    header.classList.toggle('scrolled', scrollY > 8);
    if (!reduce) bar.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();
}

/** Counts a number up from 0 the first time it scrolls into view. */
export function countUp(el, to, ms = 1400) {
  if (reduce || !('IntersectionObserver' in window)) { el.textContent = String(to); return; }
  el.textContent = '0';
  const seen = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    seen.disconnect();
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      el.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, { threshold: 0.6 });
  seen.observe(el);
}

/* Back button: goes back to the page the visitor came from on this site (keeping their scroll
   position); if they arrived from elsewhere, the link simply opens the parent page. */
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-back]');
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  let ref = null;
  try { ref = document.referrer ? new URL(document.referrer) : null; } catch { ref = null; }
  if (ref && ref.origin === location.origin && ref.pathname !== location.pathname && history.length > 1) {
    e.preventDefault();
    history.back();
  }
});

/* footer year */
$$('[data-year]').forEach((el) => { el.textContent = new Date().getFullYear(); });

/* Floating WhatsApp button: names the programme in the first message, and steps aside
   while a form or the footer (which has its own WhatsApp link) is on screen. */
(() => {
  const wa = document.getElementById('wa-float');
  if (!wa) return;
  const topic = [['/programmes/sembang-sirah/', 'Sembang Sirah'], ['/programmes/nisa-al-fajr/', "Nisa' Al-Fajr"], ['/journeys/', 'Journey with Purpose']]
    .find(([p]) => location.pathname.startsWith(p));
  wa.href += '?text=' + encodeURIComponent('Assalamualaikum Ameera, I have a question' + (topic ? ' about ' + topic[1] : '') + '.');
  if (!('IntersectionObserver' in window)) return;
  const seen = new Set();
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => (e.isIntersecting ? seen.add(e.target) : seen.delete(e.target)));
    wa.classList.toggle('is-hidden', seen.size > 0);
  });
  document.querySelectorAll('.site-footer, .form-card').forEach((el) => io.observe(el));
})();
