#!/usr/bin/env node
/**
 * Stamps the shared <head>, header and footer into every page listed in
 * tools/site.config.mjs, between marker comments:
 *   <!-- @head:start --> … <!-- @head:end -->
 *   <!-- @header:start --> … <!-- @header:end -->
 *   <!-- @footer:start --> … <!-- @footer:end -->
 *
 * Usage:  node tools/sync-partials.mjs          (rewrite files)
 *         node tools/sync-partials.mjs --check  (exit 1 if any file is out of date)
 * No dependencies. Not run by Cloudflare: the output is committed.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ORIGIN, SITE_NAME, DEFAULT_OG, NAV, PAGES } from './site.config.mjs';
import { CONTACTS, SPEAKER, SEMBANG, NAF_EDITIONS } from '../assets/js/data/programmes.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--check');

// Content hashes for cache-busting: browsers and Cloudflare's edge can keep an old copy of
// site.css, so its link carries ?v=<hash of the file> and changes whenever the file does.
// (Not site.js: page modules import ../site.js, and a query string would load it twice.)
const CSS_V = createHash('sha256')
  .update(readFileSync(join(ROOT, 'assets/css/site.css'), 'utf8').replace(/\r\n/g, '\n'))
  .digest('hex').slice(0, 10);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const FONTS = {
  base: 'https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600&family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500;1,600&family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600&family=Outfit:wght@500;600;700;800&display=swap',
  naf: 'https://fonts.googleapis.com/css2?family=Amiri+Quran&family=Amiri&display=swap'
};

function head(p) {
  const url = ORIGIN + p.path;
  const og = ORIGIN + (p.og || DEFAULT_OG);
  return [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${esc(p.title)}</title>`,
    `<meta name="description" content="${esc(p.description)}">`,
    p.noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${esc(url)}">`,
    '<meta name="theme-color" content="#7B1832">',
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:title" content="${esc(p.title)}">`,
    `<meta property="og:description" content="${esc(p.description)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${esc(og)}">`,
    '<meta property="og:locale" content="en_MY">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">',
    '<link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">',
    '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
    '<link rel="preconnect" href="https://fonts.googleapis.com">',
    '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
    `<link rel="stylesheet" href="${FONTS.base}">`,
    p.fonts === 'naf' ? `<link rel="stylesheet" href="${FONTS.naf}">` : '',
    // Set before the first paint so motion-ready styles apply without a flash (motion.js does the rest).
    '<script>if(!matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.classList.add("has-motion")</script>',
    `<link rel="stylesheet" href="/assets/css/site.css?v=${CSS_V}">`,
    // Motion libraries (vendored, no CDN): GSAP + ScrollTrigger for scroll animation, Lenis for smooth scrolling.
    // Classic deferred scripts run before the deferred site.js module, in document order.
    '<script defer src="/assets/vendor/gsap.min.js"></script>',
    '<script defer src="/assets/vendor/ScrollTrigger.min.js"></script>',
    '<script defer src="/assets/vendor/lenis.min.js"></script>',
    '<script type="module" src="/assets/js/site.js"></script>'
  ].filter(Boolean).join('\n');
}

function header(p) {
  const links = NAV.map((n) => {
    const exact = p.path === n.href;
    const section = !exact && p.path.startsWith(n.href);
    const attr = exact ? ' aria-current="page"' : section ? ' aria-current="true" class="is-section"' : '';
    const soon = n.soon ? ' <span class="soon-tag">Soon</span>' : '';
    return `      <li><a href="${n.href}"${attr}>${n.label}${soon}</a></li>`;
  }).join('\n');
  return `<a class="skip-link" href="#main">Skip to content</a>
<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="/"${p.path === '/' ? ' aria-current="page"' : ''}><img src="/assets/images/branding/sirah-academy-mark.webp" alt="" width="192" height="123"><span>${SITE_NAME}</span></a>
    <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav"><span class="bars" aria-hidden="true"><i></i></span>Menu</button>
    <nav id="site-nav" class="site-nav" aria-label="Main">
      <ul>
${links}
      </ul>
    </nav>
  </div>
</header>`;
}

function footer() {
  const c = CONTACTS;
  return `<footer class="site-footer">
  <div class="wrap">
    <div class="footer-grid">
      <div class="footer-brand">
        <a class="footer-logo" href="/"><img src="/assets/images/branding/sirah-academy-logo.webp" alt="${SITE_NAME}" width="480" height="423" loading="lazy"></a>
        <p>Spaces to learn the sirah, reflect on the Quran, grow in sisterhood and travel with purpose.</p>
        <div class="pillars">LEARN · REFLECT · EXPERIENCE · TRANSFORM</div>
      </div>
      <div>
        <h2>Explore</h2>
        <ul>
          <li><a href="/programmes/">Programmes</a></li>
          <li><a href="/programmes/sembang-sirah/">Sembang Sirah</a></li>
          <li><a href="/programmes/nisa-al-fajr/">Nisa' Al-Fajr</a></li>
          <li><a href="/journeys/">Journeys</a></li>
          <li><a href="/journeys/journey-with-purpose/">Journey with Purpose</a></li>
          <li><a href="/shop/">Shop <span class="soon-tag">Coming soon</span></a></li>
        </ul>
      </div>
      <div>
        <h2>Sirah Academy</h2>
        <ul>
          <li><a href="/about/">About</a></li>
          <li><a href="/contact/">Contact</a></li>
        </ul>
        <h2 style="margin-top:26px">Follow</h2>
        <ul><li><span>${esc(SPEAKER.name)} · ${esc(SPEAKER.handle)}</span></li>
          ${SPEAKER.links.map(([n, u]) => `<li><a href="${u}" target="_blank" rel="noopener">${n}<span class="visually-hidden"> (new tab)</span></a></li>`).join('\n          ')}</ul>
      </div>
      <div>
        <h2>Enquiries</h2>
        <ul>
          <li class="contact-item"><small>Official WhatsApp · ${esc(c.official.name)}</small><a href="https://wa.me/${c.official.wa}" target="_blank" rel="noopener">WhatsApp ${esc(c.official.display)}</a></li>
          <li><small style="color:#BFA295">Sembang Sirah, Nisa' Al-Fajr, Journey with Purpose and general enquiries</small></li>
        </ul>
      </div>
    </div>
    <div class="footer-base">
      <span>© <span data-year>2026</span> ${SITE_NAME}, operated by Serene Global Solutions (202403290867 (JR0169926-V)). All rights reserved.</span>
      <span>Journey with Purpose is operated by Egypt Malaya Tours.</span>
    </div>
  </div>
</footer>
<a class="wa-float" id="wa-float" href="https://wa.me/${c.official.wa}" target="_blank" rel="noopener" aria-label="WhatsApp Ameera (opens in a new tab)"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2a8.2 8.2 0 01-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 00-.7.3 3 3 0 00-.9 2.2 5.2 5.2 0 001.1 2.7 11.8 11.8 0 004.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 001.8-1.2 2.2 2.2 0 00.1-1.3c0-.1-.2-.2-.5-.3z"/></svg><span>WhatsApp</span></a>`;
}

/** schema.org Event data, so search engines can show dates. Only confirmed details are used. */
function jsonld(p) {
  const org = { '@type': 'Organization', name: SITE_NAME, url: ORIGIN + '/' };
  const performer = { '@type': 'Person', name: SPEAKER.name };
  let events = [];
  if (p.path === '/programmes/sembang-sirah/') {
    events = SEMBANG.sessions.map((s) => ({
      '@type': 'Event', name: `Sembang Sirah · Session ${s.no}: ${s.title}`, description: `${s.title}: ${s.theme}. A night sirah class with ${SPEAKER.name}.`,
      startDate: s.start, endDate: s.end, eventStatus: 'https://schema.org/EventScheduled',
      eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
      location: { '@type': 'Place', name: 'Komunal Cafe', address: SEMBANG.venue },
      organizer: org, performer,
      offers: { '@type': 'Offer', price: '89', priceCurrency: 'MYR', url: SEMBANG.registerUrl }
    }));
  } else if (p.path === '/programmes/nisa-al-fajr/') {
    events = NAF_EDITIONS.filter((e) => e.start && e.end && e.venue).map((e) => ({
      '@type': 'Event', name: `Nisa' Al-Fajr · Qiyam night · ${e.country}`, description: 'A free overnight qiyam for Muslimah: iftar, Quran, sirah circles and tahajjud until Subuh.',
      startDate: e.start, endDate: e.end, eventStatus: 'https://schema.org/EventScheduled',
      eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
      location: { '@type': 'Place', name: e.venue.split(',')[0], address: e.venue },
      organizer: org, performer, isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'MYR', url: ORIGIN + p.path + '#register' }
    }));
  }
  return `<script type="application/ld+json">${JSON.stringify(events.length === 1 ? { '@context': 'https://schema.org', ...events[0] } : { '@context': 'https://schema.org', '@graph': events })}</script>`;
}

function replaceBlock(html, name, content, file) {
  const re = new RegExp(`(<!-- @${name}:start -->)[\\s\\S]*?(<!-- @${name}:end -->)`);
  if (!re.test(html)) throw new Error(`${file}: missing <!-- @${name}:start --> / <!-- @${name}:end --> markers`);
  return html.replace(re, `$1\n${content}\n$2`);
}

let stale = 0;
for (const p of PAGES) {
  const path = join(ROOT, p.file);
  // Compare with LF line endings: Git on Windows may check files out with CRLF. Writes keep the file's own style.
  const raw = readFileSync(path, 'utf8');
  const crlf = raw.includes('\r\n');
  const before = raw.replace(/\r\n/g, '\n');
  let html = replaceBlock(before, 'head', head(p), p.file);
  html = replaceBlock(html, 'header', header(p), p.file);
  html = replaceBlock(html, 'footer', footer(p), p.file);
  if (html.includes('<!-- @jsonld:start -->')) html = replaceBlock(html, 'jsonld', jsonld(p), p.file);
  html = html.replace(/<body([^>]*)>/, (m, attrs) => {
    const cleaned = attrs.replace(/\s*class="[^"]*"/, '');
    return `<body${cleaned}${p.theme ? ` class="${p.theme}"` : ''}>`;
  });
  if (html !== before) {
    stale++;
    if (check) console.error('out of date: ' + p.file);
    else { writeFileSync(path, crlf ? html.replace(/\n/g, '\r\n') : html); console.log('updated ' + p.file); }
  }
}
if (check && stale) { console.error(`${stale} file(s) need: node tools/sync-partials.mjs`); process.exit(1); }
if (check) console.log('partials in sync');
