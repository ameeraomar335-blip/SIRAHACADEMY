/** Shared behaviour for every Sirah Academy page: mobile menu, reveal-on-scroll, footer year. */
import { $, $$ } from './lib/util.js';

/* mobile navigation */
const toggle = $('.nav-toggle'), nav = $('#site-nav');
if (toggle && nav) {
  const setOpen = (open) => { toggle.setAttribute('aria-expanded', String(open)); nav.classList.toggle('open', open); };
  toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('open')) { setOpen(false); toggle.focus(); } });
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
  matchMedia('(min-width: 861px)').addEventListener('change', (m) => { if (m.matches) setOpen(false); });
}

/* reveal: only elements still below the fold are hidden, so nothing flashes on load */
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
export function observeReveals(root = document) {
  if (reduce || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }), { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  $$('.reveal:not(.pending)', root).forEach((el) => {
    if (el.getBoundingClientRect().top > innerHeight) { el.classList.add('pending'); io.observe(el); }
  });
}
observeReveals();

/* footer year */
$$('[data-year]').forEach((el) => { el.textContent = new Date().getFullYear(); });
