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

// The head script adds has-motion before paint; take it back if the libraries did not load.
if (!motionOn) document.documentElement.classList.remove('has-motion');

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
function splitWords(el, mode) {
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
          if (mode === 'hl') { const w = document.createElement('span'); w.className = 'hl'; w.textContent = part; frag.appendChild(w); return; }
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
    g.set(words, { yPercent: 115, rotation: 5, transformOrigin: '0% 100%' });
    ST.create({
      trigger: el, start: 'top 88%', once: true,
      onEnter: () => g.to(words, { yPercent: 0, rotation: 0, duration: 1.2, ease: 'expo.out', stagger: 0.05 })
    });
  });
}

/* ---------- content: each kind of block has its own entrance ----------
 *  cards  rise and swing up from a slight 3D tilt;
 *  media  (posters, portraits, arches) wipe open from the bottom;
 *  text   rises softly, and eyebrow rules draw themselves in.
 */
const CARDS = [
  '.p-card', '.naf-way', '.session', '.package', '.edition', '.product-card', '.category-tile', '.contact-row',
  '.contact-main', '.event', '.verse', '.naf-steps > li', '.route > li', '.jwp-facts > div', '.speaker-card',
  '.glance-box', '.form-card', '.faq details', '.chooser', '.soon', '.notice', '.countdown', '.naf-story'
].join(',');
const MEDIA = '.portrait-arch, .poster-frame, .naf-poster, .arches > .arch';
const TEXT = '.reveal, .lead, .eyebrow, .btn-row, .facts > div, .timeline > li, .footer-grid > div';
const BLOCKS = [CARDS, MEDIA, TEXT].join(',');

const FROM = {
  card: { opacity: 0, y: 80, rotationX: -16, transformPerspective: 1000, transformOrigin: '50% 0%' },
  media: { clipPath: 'inset(100% 0% 0% 0%)', y: 40, scale: 1.06 },
  text: { opacity: 0, y: 26, '--ln': 0 }
};
const TO = {
  card: { opacity: 1, y: 0, rotationX: 0, duration: 1.25, ease: 'expo.out', stagger: 0.11 },
  media: { clipPath: 'inset(0% 0% 0% 0%)', y: 0, scale: 1, duration: 1.4, ease: 'expo.inOut', stagger: 0.12, clearProps: 'clipPath,transform' },
  text: { opacity: 1, y: 0, '--ln': 1, duration: 1, ease: 'power3.out', stagger: 0.07, clearProps: 'transform' }
};
const kindOf = (el) => (el.matches(MEDIA) ? 'media' : el.matches(CARDS) ? 'card' : 'text');

function animateBlocks(root = document) {
  // Skip blocks inside another animated block (the parent carries them) and anything in the hero or header.
  const els = [...root.querySelectorAll(BLOCKS)].filter((el) =>
    !el.dataset.mv && !el.closest('.hero-v3 .hero-stage, .site-header, [data-intro]') && !el.parentElement.closest(BLOCKS));
  if (!els.length) return 0;
  const groups = { card: [], media: [], text: [] };
  els.forEach((el) => {
    el.dataset.mv = '1';
    el.classList.remove('reveal', 'pending'); // GSAP owns these now
    // Elements already on screen when the page opens are left alone, so nothing flashes.
    if (el.getBoundingClientRect().top < innerHeight * 0.92) return;
    const k = kindOf(el);
    groups[k].push(el);
    g.set(el, FROM[k]); // opacity only (not visibility), so links and buttons stay clickable
  });
  Object.entries(groups).forEach(([k, list]) => {
    if (!list.length) return;
    ST.batch(list, { start: 'top 92%', once: true, onEnter: (batch) => g.to(batch, { ...TO[k], overwrite: true }) });
  });
  return els.length;
}

/* ---------- the first screen of inner pages plays a short entrance; the hero then drifts away as you scroll ---------- */
function pageIntro() {
  const first = document.querySelector('main > section:first-of-type');
  if (!first || first.classList.contains('hero-v3')) return;
  first.dataset.intro = '1';
  const pick = [...first.querySelectorAll('.crumbs, .eyebrow, .lead, .btn-row, .naf-intro, .naf-hero ul, .naf-hero .tag, .naf-hero .ar, .poster-frame, .naf-poster, .hero-sub, p')]
    .filter((el, _, all) => !el.closest('h1') && !all.some((o) => o !== el && o.contains(el)));
  const media = pick.filter((el) => el.matches(MEDIA));
  const text = pick.filter((el) => !el.matches(MEDIA));
  const tl = g.timeline({ delay: 0.15 });
  if (text.length) tl.fromTo(text, { opacity: 0, y: 24, '--ln': 0 }, { opacity: 1, y: 0, '--ln': 1, duration: 1, ease: 'power3.out', stagger: 0.07, clearProps: 'transform' }, 0.25);
  if (media.length) tl.fromTo(media, FROM.media, { ...TO.media, stagger: 0 }, 0.1);
  const inner = first.querySelector(':scope > .wrap') || first;
  g.to(inner, { y: -60, opacity: 0.35, ease: 'none', scrollTrigger: { trigger: first, start: 'top top', end: 'bottom top', scrub: true } });
}

/* ---------- statement paragraphs light up word by word as you read down ---------- */
function highlightText() {
  document.querySelectorAll('[data-highlight] p:not(.eyebrow), p[data-highlight]').forEach((p) => {
    if (p.dataset.hl) return;
    p.dataset.hl = '1';
    splitWords(p, 'hl');
    g.fromTo(p.querySelectorAll('.hl'), { opacity: 0.16 }, {
      opacity: 1, ease: 'none', stagger: 0.1,
      scrollTrigger: { trigger: p, start: 'top 82%', end: 'bottom 58%', scrub: 0.6 }
    });
  });
}

/* ---------- timelines draw their line as you scroll, and each step lights up when reached ---------- */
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

/* ---------- the giant wordmark at the foot of every page rises letter by letter ---------- */
function footerWordmark() {
  const el = document.querySelector('.footer-giant');
  if (!el || el.dataset.split) return;
  el.dataset.split = '1';
  el.innerHTML = [...el.textContent].map((c) => (c === ' ' ? ' ' : '<span class="fg-c">' + c + '</span>')).join('');
  const chars = el.querySelectorAll('.fg-c');
  g.fromTo(chars, { yPercent: 105 }, { yPercent: 0, ease: 'none', stagger: 0.04, scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom 98%', scrub: 0.6 } });
}

/* ---------- images drift inside their frames (parallax) ---------- */
function animateImages() {
  document.querySelectorAll('.p-card .media img, .portrait-arch img, .hero-programmes .arch img').forEach((img) => {
    if (img.dataset.px) return;
    img.dataset.px = '1';
    g.fromTo(img, { yPercent: -5, scale: 1.1 }, {
      yPercent: 5, scale: 1.1, ease: 'none',
      scrollTrigger: { trigger: img.parentElement, start: 'top bottom', end: 'bottom top', scrub: true }
    });
  });
}

const SPOT = '.p-card, .naf-way, .session, .package, .edition, .contact-row, .event, .verse, .naf-steps > li, .category-tile, .route > li, .product-card';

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
  // Button labels roll up to a second copy on hover (the copy is CSS content, so the text is read once).
  document.querySelectorAll('.btn:not([data-roll])').forEach((b) => {
    b.dataset.roll = '1';
    if (b.children.length || !b.textContent.trim()) return;
    const label = b.textContent.trim();
    const roll = document.createElement('span'); roll.className = 'roll';
    const inner = document.createElement('span'); inner.className = 'roll-i'; inner.dataset.label = label; inner.textContent = label;
    roll.appendChild(inner); b.replaceChildren(roll);
  });
  // A soft light follows the pointer across cards.
  document.querySelectorAll(SPOT).forEach((c) => {
    if (c.dataset.spot) return;
    c.dataset.spot = '1';
    c.classList.add('has-spot');
    const l = document.createElement('span'); l.className = 'spot'; l.setAttribute('aria-hidden', 'true'); c.appendChild(l);
    c.addEventListener('pointermove', (e) => { const r = c.getBoundingClientRect(); c.style.setProperty('--mx', (e.clientX - r.left) + 'px'); c.style.setProperty('--my', (e.clientY - r.top) + 'px'); });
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
  timelines();
  highlightText();
  animateImages();
  microInteractions();
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => ST.refresh(), 120);
}

if (motionOn) {
  pageIntro();
  animateHeadings();
  animateBlocks();
  highlightText();
  timelines();
  footerWordmark();
  animateImages();
  microInteractions();
  marquees();
  // Fonts and images change heights after load: recalculate trigger positions once they settle.
  addEventListener('load', () => ST.refresh());
  document.fonts?.ready.then(() => ST.refresh());
}
