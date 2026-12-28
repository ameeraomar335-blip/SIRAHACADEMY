/**
 * Site-wide motion, built on GSAP + ScrollTrigger (scroll animation) and Lenis (smooth wheel scrolling).
 * The libraries are vendored in /assets/vendor and loaded as deferred scripts before site.js.
 *
 * Rules that keep it smooth:
 *  - only transform and opacity are animated (GPU-composited), never layout properties;
 *  - one ScrollTrigger.batch per group instead of one trigger per element;
 *  - nothing runs when the visitor prefers reduced motion, or if the libraries failed to load
 *    (the page then falls back to the simple CSS reveal in site.js).
 */
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
const g = window.gsap, ST = window.ScrollTrigger;

/** True when GSAP-driven motion is active on this page. */
export const motionOn = !reduce && !!(g && ST);

export let lenis = null;

if (motionOn) {
  g.registerPlugin(ST);
  ST.config({ ignoreMobileResize: true });
  document.documentElement.classList.add('has-motion');

  /* ---------- smooth scrolling (wheel and trackpad; touch keeps native scrolling) ---------- */
  if (window.Lenis) {
    const headerH = () => (document.querySelector('.site-header')?.offsetHeight || 72) + 16;
    lenis = new window.Lenis({ lerp: 0.09, wheelMultiplier: 1, anchors: { offset: -headerH() } });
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

/* ---------- headings: words rise out of a mask ---------- */
const HEADINGS = 'main .h2, main .page-hero h1, main .naf-hero h1, main .sembang-hero .title, main .hp-copy .h3, main .find .h2';

/** Wraps each word in <span class="ws"><span class="wi">…</span></span>, keeping inline elements such as <em>. */
function splitWords(el) {
  if (el.dataset.split) return;
  el.dataset.split = '1';
  const walk = (node) => {
    [...node.childNodes].forEach((n) => {
      if (n.nodeType === 3) {
        const parts = n.textContent.split(/(\s+)/);
        if (parts.length <= 1 && !n.textContent.trim()) return;
        const frag = document.createDocumentFragment();
        parts.forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
          const ws = document.createElement('span'); ws.className = 'ws';
          const wi = document.createElement('span'); wi.className = 'wi'; wi.textContent = part;
          ws.appendChild(wi); frag.appendChild(ws);
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && !n.classList.contains('saw')) walk(n);
    });
  };
  walk(el);
}

function animateHeadings() {
  document.querySelectorAll(HEADINGS).forEach((el) => {
    if (el.closest('.hero-v3')) return; // the home hero has its own entrance
    splitWords(el);
    const words = el.querySelectorAll('.wi');
    g.set(words, { yPercent: 110 });
    ST.create({
      trigger: el, start: 'top 88%', once: true,
      onEnter: () => g.to(words, { yPercent: 0, duration: 1.05, ease: 'power4.out', stagger: 0.045 })
    });
  });
}

/* ---------- content blocks: rise in batches as they enter ---------- */
const BLOCKS = [
  '.reveal', '.p-card', '.chooser', '.route > li', '.jwp-facts > div', '.countdown', '.event', '.speaker-card',
  '.edition', '.glance-box', '.category-tile', '.contact-row', '.contact-main', '.naf-way', '.naf-steps > li',
  '.naf-story', '.faq details', '.verse', '.timeline > li', '.session', '.package', '.facts > div', '.letter > p',
  '.notice', '.form-card', '.soon', '.arches > .arch', '.product-card', '.footer-grid > div', '.portrait-arch',
  '.poster-frame', '.naf-poster', '.lead', '.eyebrow', '.btn-row'
].join(',');

function animateBlocks(root = document) {
  // Skip blocks inside another animated block (the parent carries them) and anything in the hero or header.
  const els = [...root.querySelectorAll(BLOCKS)].filter((el) =>
    !el.dataset.mv && !el.closest('.hero-v3 .hero-stage, .site-header') && !el.parentElement.closest(BLOCKS));
  if (!els.length) return 0;
  els.forEach((el) => {
    el.dataset.mv = '1';
    el.classList.remove('reveal', 'pending'); // GSAP owns these now
    // Elements already on screen when the page opens are left alone, so nothing flashes.
    if (el.getBoundingClientRect().top < innerHeight * 0.92) return;
    el.dataset.mv = 'wait';
    g.set(el, { opacity: 0, y: 34 }); // opacity only (not visibility), so links and buttons stay clickable
  });
  const waiting = els.filter((el) => el.dataset.mv === 'wait');
  if (!waiting.length) return els.length;
  ST.batch(waiting, {
    start: 'top 94%',
    once: true,
    onEnter: (batch) => g.to(batch, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out', stagger: 0.08, overwrite: true, clearProps: 'transform' })
  });
  return els.length;
}

/* ---------- images drift inside their frames (parallax) ---------- */
function animateImages() {
  document.querySelectorAll('.p-card .media img, .portrait-arch img, .poster-frame img, .naf-poster img, .hero-programmes .arch img').forEach((img) => {
    if (img.dataset.px) return;
    img.dataset.px = '1';
    g.fromTo(img, { yPercent: -5, scale: 1.1 }, {
      yPercent: 5, scale: 1.1, ease: 'none',
      scrollTrigger: { trigger: img.parentElement, start: 'top bottom', end: 'bottom top', scrub: true }
    });
  });
}

/* ---------- desktop micro-interactions: magnetic buttons, tilting cards ---------- */
function microInteractions() {
  if (!finePointer) return;
  document.querySelectorAll('main .btn:not([data-mag]), .wa-float').forEach((b) => {
    if (b.closest('form')) return;
    b.dataset.mag = '1';
    const x = g.quickTo(b, 'x', { duration: 0.5, ease: 'power3.out' }), y = g.quickTo(b, 'y', { duration: 0.5, ease: 'power3.out' });
    b.addEventListener('pointermove', (e) => { const r = b.getBoundingClientRect(); x((e.clientX - r.left - r.width / 2) * 0.25); y((e.clientY - r.top - r.height / 2) * 0.35); });
    b.addEventListener('pointerleave', () => { x(0); y(0); });
  });
  document.querySelectorAll('.p-card:not([data-tilt]), .naf-way:not([data-tilt])').forEach((c) => {
    c.dataset.tilt = '1';
    g.set(c, { transformPerspective: 900 });
    const rx = g.quickTo(c, 'rotationX', { duration: 0.6, ease: 'power3.out' }), ry = g.quickTo(c, 'rotationY', { duration: 0.6, ease: 'power3.out' });
    c.addEventListener('pointermove', (e) => { const r = c.getBoundingClientRect(); ry(((e.clientX - r.left) / r.width - 0.5) * 6); rx(-((e.clientY - r.top) / r.height - 0.5) * 6); });
    c.addEventListener('pointerleave', () => { rx(0); ry(0); });
  });
}

/* ---------- marquee band whose speed and direction follow the scroll ---------- */
function marquees() {
  document.querySelectorAll('.marquee .mq-track').forEach((track) => {
    const tween = g.to(track, { xPercent: -50, duration: 38, ease: 'none', repeat: -1 });
    let dir = 1;
    ST.create({
      trigger: track.closest('.marquee'), start: 'top bottom', end: 'bottom top',
      onUpdate: (self) => {
        if (self.direction !== dir) dir = self.direction;
        const boost = Math.min(5, 1 + Math.abs(self.getVelocity()) / 400);
        g.to(tween, { timeScale: dir * boost, duration: 0.25, overwrite: true });
        g.to(tween, { timeScale: dir, duration: 1.2, delay: 0.25, ease: 'power2.out' });
      }
    });
  });
}

/** Runs once on load, then again (cheaply) whenever page scripts add cards or lists. */
let refreshTimer = 0;
export function refreshMotion(root) {
  if (!motionOn) return;
  // Text updates (countdowns, form messages) also trigger this: only do work when new blocks appeared.
  if (!animateBlocks(root)) return;
  animateImages();
  microInteractions();
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => ST.refresh(), 120);
}

if (motionOn) {
  animateHeadings();
  animateBlocks();
  animateImages();
  microInteractions();
  marquees();
  // Fonts and images change heights after load: recalculate trigger positions once they settle.
  addEventListener('load', () => ST.refresh());
  document.fonts?.ready.then(() => ST.refresh());
}
