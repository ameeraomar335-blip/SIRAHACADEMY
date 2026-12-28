/**
 * Site-wide motion, built on GSAP + ScrollTrigger (scroll animation) and Lenis (smooth wheel scrolling).
 * The libraries are vendored in /assets/vendor and loaded as deferred scripts before site.js.
 *
 * The motion is deliberately calm:
 *  - smooth scrolling, and content that fades softly into place as it enters (never re-hidden);
 *  - the header steps aside while reading down and returns when scrolling up;
 *  - the night-flow timeline draws itself as you read it;
 *  - only transform and opacity are animated, and nothing holds the page in place.
 * Nothing runs when the visitor prefers reduced motion, or if the libraries failed to load
 * (the page then falls back to the simple CSS reveal in site.js).
 */
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const g = window.gsap, ST = window.ScrollTrigger;

/** True when GSAP-driven motion is active on this page. */
export const motionOn = !reduce && !!(g && ST);

export let lenis = null;

// The head script adds has-motion before paint; take it back if the libraries did not load.
if (!motionOn) document.documentElement.classList.remove('has-motion');

if (motionOn) {
  g.registerPlugin(ST);
  ST.config({ ignoreMobileResize: true });
  document.documentElement.classList.add('has-motion');

  /* ---------- smooth scrolling (wheel and trackpad; touch keeps native scrolling) ---------- */
  if (window.Lenis) {
    const headerH = () => (document.querySelector('.site-header')?.offsetHeight || 72) + 16;
    lenis = new window.Lenis({ lerp: 0.1, wheelMultiplier: 1, anchors: { offset: -headerH() } });
    lenis.on('scroll', ST.update);
    g.ticker.add((t) => lenis.raf(t * 1000));
    g.ticker.lagSmoothing(0);
  }

  /* ---------- header slides away while reading down, returns when scrolling up ---------- */
  const header = document.querySelector('.site-header');
  if (header) {
    let last = scrollY;
    ST.create({
      start: 0, end: 'max',
      onUpdate: () => {
        const y = scrollY, menuOpen = document.querySelector('#site-nav.open');
        header.classList.toggle('is-away', !menuOpen && y > 160 && y > last + 2);
        if (y < last - 2 || y <= 160) header.classList.remove('is-away');
        last = y;
      }
    });
  }
}

/* ---------- content fades softly into place as it enters ---------- */
const BLOCKS = [
  '.reveal', '.section-head', '.p-card', '.chooser', '.route > li', '.jwp-facts', '.event', '.speaker-card',
  '.edition', '.glance-box', '.category-tile', '.contact-row', '.contact-main', '.prog-card', '.prog-steps > li',
  '.prog-story', '.faq', '.verse', '.timeline', '.session', '.package', '.facts', '.notice', '.form-card', '.soon',
  '.product-card', '.portrait-arch', '.cta-card', '.pillar-list > li', '.country-tabs'
].join(',');

function animateBlocks(root = document) {
  // Skip blocks inside another animated block (the parent carries them) and anything in a page's first screen.
  const els = [...root.querySelectorAll(BLOCKS)].filter((el) =>
    !el.dataset.mv && !el.closest('.hero-v3, .prog-hero, .page-hero, .site-header') && !el.parentElement.closest(BLOCKS));
  if (!els.length) return 0;
  const waiting = [];
  els.forEach((el) => {
    el.dataset.mv = '1';
    el.classList.remove('reveal', 'pending'); // GSAP owns these now
    // Elements already on screen when the page opens are left alone, so nothing flashes.
    if (el.getBoundingClientRect().top < innerHeight * 0.92) return;
    waiting.push(el);
    g.set(el, { opacity: 0, y: 24 }); // opacity only (not visibility), so links and buttons stay clickable
  });
  if (waiting.length) {
    ST.batch(waiting, {
      start: 'top 92%',
      once: true,
      onEnter: (batch) => g.to(batch, { opacity: 1, y: 0, duration: 0.8, ease: 'power2.out', stagger: 0.06, overwrite: true, clearProps: 'transform' })
    });
  }
  return els.length;
}

/* ---------- timelines draw their line as you read, and each step fills in when reached ---------- */
function timelines() {
  // Lists can be filled in later by page scripts, so this is safe to call again.
  document.querySelectorAll('.timeline').forEach((tl) => {
    if (!tl.classList.contains('draws')) {
      tl.classList.add('draws');
      g.fromTo(tl, { '--draw': 0 }, { '--draw': 1, ease: 'none', scrollTrigger: { trigger: tl, start: 'top 72%', end: 'bottom 62%', scrub: 0.5 } });
    }
    tl.querySelectorAll(':scope > li:not([data-lit])').forEach((li) => {
      li.dataset.lit = '1';
      ST.create({ trigger: li, start: 'top 66%', toggleClass: 'lit' });
    });
  });
}

/** Runs once on load, then again (cheaply) whenever page scripts add cards or lists. */
let refreshTimer = 0;
export function refreshMotion(root) {
  if (!motionOn) return;
  // Text updates (countdowns, form messages) also trigger this: only do work when new blocks appeared.
  const added = animateBlocks(root);
  timelines();
  if (!added) return;
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => ST.refresh(), 120);
}

if (motionOn) {
  animateBlocks();
  timelines();
  // Fonts and images change heights after load: recalculate trigger positions once they settle.
  addEventListener('load', () => ST.refresh());
  document.fonts?.ready.then(() => ST.refresh());
}
