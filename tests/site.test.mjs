// Static checks for the website files (no browser needed). Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { loadBackend } from './lib/gas-mock.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SKIP_DIRS = new Set(['.git', 'node_modules', 'tests', 'tools', 'dist']);
const walk = dir => readdirSync(dir).flatMap(n => {
  const p = join(dir, n);
  if (statSync(p).isDirectory()) return SKIP_DIRS.has(n) ? [] : walk(p);
  return [p];
});
const files = walk(ROOT);
const htmlFiles = files.filter(f => f.endsWith('.html'));
const rel = f => relative(ROOT, f).split(sep).join('/');
const read = f => readFileSync(f, 'utf8');

/** Resolves a root-relative URL path to a file in the repo, the way a static host would. */
function resolvePath(urlPath) {
  const clean = decodeURIComponent(urlPath.split(/[?#]/)[0]);
  const p = join(ROOT, clean);
  if (clean.endsWith('/')) return existsSync(join(p, 'index.html')) ? join(p, 'index.html') : null;
  if (existsSync(p) && statSync(p).isFile()) return p;
  return null;
}

test('S1 every root-relative link, image, script and stylesheet resolves to a file', () => {
  const broken = [];
  for (const f of htmlFiles) {
    const html = read(f);
    for (const m of html.matchAll(/\s(?:href|src|srcset|content)="([^"]+)"/g)) {
      for (const part of m[1].split(',').map(s => s.trim().split(/\s+/)[0])) {
        if (!part.startsWith('/') || part.startsWith('//')) continue;
        if (!resolvePath(part)) broken.push(`${rel(f)} → ${part}`);
      }
    }
  }
  // JS modules also reference images and pages.
  for (const f of files.filter(f => f.endsWith('.js'))) {
    for (const m of read(f).matchAll(/['"`](\/(?:assets|programmes|journeys|shop|about|contact)[^'"`$]*)['"`]/g)) {
      if (!resolvePath(m[1])) broken.push(`${rel(f)} → ${m[1]}`);
    }
  }
  assert.deepEqual(broken, []);
});

test('S2 relative (non-root) asset paths are not used in pages', () => {
  const bad = [];
  for (const f of htmlFiles) {
    for (const m of read(f).matchAll(/\s(?:href|src)="([^"#][^"]*)"/g)) {
      const u = m[1];
      if (/^(https?:|mailto:|tel:|\/|data:|javascript:)/.test(u) || /'\+|\$\{/.test(u)) continue; // skip JS-built strings
      bad.push(`${rel(f)} → ${u}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('S3 same-page anchors point at existing ids', () => {
  const bad = [];
  for (const f of htmlFiles) {
    const html = read(f);
    const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
    for (const m of html.matchAll(/\shref="#([^"]+)"/g)) if (!ids.has(m[1])) bad.push(`${rel(f)} → #${m[1]}`);
  }
  assert.deepEqual(bad, []);
});

test('S4 every page has lang, title, description, canonical, Open Graph image and exactly one h1', async () => {
  const { PAGES } = await import(pathToFileURL(join(ROOT, 'tools/site.config.mjs')).href);
  const pageFiles = PAGES.map(p => p.file).concat('journeys/journey-with-purpose/index.html');
  for (const file of pageFiles) {
    const html = read(join(ROOT, file));
    assert.match(html, /<html lang="[a-z]{2}/, file + ' lang');
    assert.match(html, /<title>[^<]{10,}<\/title>/, file + ' title');
    assert.match(html, /<meta name="description" content="[^"]{20,}"/, file + ' description');
    assert.match(html, /<meta name="viewport"/, file + ' viewport');
    assert.match(html, /<meta property="og:image" content="https?:\/\/[^"]+"/, file + ' og:image');
    if (file !== '404.html') assert.match(html, /<link rel="canonical" href="https?:\/\/[^"]+"/, file + ' canonical');
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, file + ' one h1');
  }
});

test('S5 images have alt text and new pages declare width/height', () => {
  const bad = [];
  for (const f of htmlFiles) {
    for (const m of read(f).matchAll(/<img\b[^>]*>/g)) {
      if (!/\salt="/.test(m[0])) bad.push(`${rel(f)} missing alt: ${m[0].slice(0, 80)}`);
      if (!rel(f).startsWith('journeys/journey-with-purpose') && !(/\swidth="\d+"/.test(m[0]) && /\sheight="\d+"/.test(m[0])))
        bad.push(`${rel(f)} missing size: ${m[0].slice(0, 80)}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('S6 shared partials are in sync with tools/site.config.mjs', () => {
  const out = execFileSync(process.execPath, [join(ROOT, 'tools/sync-partials.mjs'), '--check'], { cwd: ROOT, encoding: 'utf8' });
  assert.match(out, /in sync/);
});

test('S7 Nisa\' Al-Fajr editions match between the website and the Apps Script backend', async () => {
  const { NAF_EDITIONS, NAF_COUNTRIES, NAF_TRACKS, NAF_JOIN_MODES, NAF_OTHER_COUNTRY } = await import(pathToFileURL(join(ROOT, 'assets/js/data/programmes.js')).href);
  const be = loadBackend({ codePath: join(ROOT, 'apps-script/Code.gs') });
  const server = JSON.parse(be.run('JSON.stringify(EVENT_EDITIONS)'));
  const pick = e => ({ id: e.id, country: e.country, mode: e.mode, start: e.start || '' });
  assert.deepEqual(NAF_EDITIONS.map(pick), server.map(pick));
  const serverCountries = Object.keys(JSON.parse(be.run('JSON.stringify(EVENT_PROGRAMMES)'))['nisa-al-fajr'].countries);
  assert.deepEqual(NAF_COUNTRIES.map(c => c.name), serverCountries);
  assert.deepEqual(NAF_TRACKS, JSON.parse(be.run('JSON.stringify(EVENT_TRACKS)')));
  assert.deepEqual(NAF_JOIN_MODES, JSON.parse(be.run('JSON.stringify(EVENT_JOIN_MODES)')));
  assert.equal(NAF_OTHER_COUNTRY, be.run('EVENT_OTHER_COUNTRY'));
});

test('S8 no SPA fallback: a top-level 404.html exists and no _redirects catch-all', () => {
  assert.ok(existsSync(join(ROOT, '404.html')));
  assert.match(read(join(ROOT, '404.html')), /<meta name="robots" content="noindex/);
  if (existsSync(join(ROOT, '_redirects'))) assert.doesNotMatch(read(join(ROOT, '_redirects')), /^\/\*\s+\/index\.html/m);
  assert.ok(!existsSync(join(ROOT, 'package.json')), 'no root package.json (Cloudflare must not try to build)');
});

test('S9 travel form is not persisted in the browser and the honeypot is present', () => {
  const html = read(join(ROOT, 'journeys/journey-with-purpose/index.html')) + read(join(ROOT, 'assets/js/pages/journey.js'));
  assert.doesNotMatch(html, /saveDraft|loadDraft|store\.set\('ss27-draft'/);
  assert.match(html, /store\.del\('ss27-draft'\)/, 'legacy drafts are removed on load');
  assert.match(html, /submit the form in one session/);
  assert.match(html, /name="website"/);
  assert.doesNotMatch(html, /SS27-DEMO/, 'no fake success');
  assert.doesNotMatch(html, /src="data:image\/[a-z]+;base64,[A-Za-z0-9+/]{2000}/, 'large images are files, not inline base64');
  // Only the personalisation helper may write to localStorage, and only the visitor's choice + country.
  for (const f of files.filter(f => f.endsWith('.js') && !f.endsWith(join('lib', 'prefs.js')) && !f.endsWith(join('pages', 'journey.js')))) assert.doesNotMatch(read(f), /localStorage\.setItem/, rel(f));
  // The Journey page keeps only two harmless keys: the intro was seen, and the first name typed there.
  const keys = [...read(join(ROOT, 'assets/js/pages/journey.js')).matchAll(/store\.set\('([^']+)'/g)].map(m => m[1]).sort();
  assert.deepEqual(keys, ['ss27-gate-seen', 'ss27-name']);
  const prefs = read(join(ROOT, 'assets/js/lib/prefs.js'));
  assert.match(prefs, /JSON\.stringify\(\{ seeking: next\.seeking, country: next\.country \}\)/);
  assert.doesNotMatch(prefs, /email|phone|passport|icNo/i);
});

test('S10 no secrets or private keys in tracked text files', () => {
  const pat = /(AIza[0-9A-Za-z_-]{35}|-----BEGIN (?:RSA |EC )?PRIVATE KEY|ghp_[0-9A-Za-z]{36}|xox[bp]-[0-9A-Za-z-]+|sk_live_[0-9A-Za-z]{20,}|"private_key"\s*:)/;
  const hits = files.filter(f => /\.(html|js|mjs|gs|md|json|txt|css)$/.test(f) && pat.test(read(f))).map(rel);
  assert.deepEqual(hits, []);
});

test('S11 business facts on the Sembang Sirah page are exact', () => {
  const html = read(join(ROOT, 'programmes/sembang-sirah/index.html'));
  for (const s of ['RM159', 'RM129', 'RM89', 'RM69', 'Komunal Cafe', '8.00 PM', '10.00 PM', 'Ustazah Siti Nabihah Zakaria', 'wa.me/601149557037', 'id="sem-form"', '5127 8125 4559', 'KELASSIRAH'])
    assert.ok(html.includes(s), s);
  // Registration moved from the Google Form to the page itself.
  for (const f of ['programmes/sembang-sirah/index.html', 'contact/index.html', 'index.html']) assert.ok(!read(join(ROOT, f)).includes('forms.gle'), f + ' still links to the Google Form');
});

test('S12 the build publishes the website only: no backend code, tests, tools, docs or original artwork', () => {
  const out = join(tmpdir(), 'sirah-academy-build-check');
  execFileSync(process.execPath, [join(ROOT, 'tools', 'build.mjs'), out], { stdio: 'ignore' });
  const built = (function list(d) { return readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? list(p) : [relative(out, p).split(sep).join('/')]; }); })(out);
  for (const page of ['index.html', '404.html', '_headers', 'programmes/nisa-al-fajr/index.html', 'journeys/journey-with-purpose/index.html', 'assets/js/site.js', 'assets/images/programmes/covers/nisa-al-fajr.svg'])
    assert.ok(built.includes(page), 'published: ' + page);
  const leaked = built.filter(f => /^(apps-script|tests|tools|docs)\//.test(f) || /\/originals\//.test(f) || /\.(gs|mjs|md)$/.test(f) || f.split('/').some(p => p.startsWith('.')));
  assert.deepEqual(leaked, []);
  // every published HTML page's root-relative assets exist in the build
  const missing = built.filter(f => f.endsWith('.html')).flatMap(f => [...readFileSync(join(out, f), 'utf8').matchAll(/(?:src|href)="(\/[^"#?]*)"/g)]
    .map(m => decodeURIComponent(m[1])).filter(u => !u.startsWith('//'))
    .filter(u => { const p = join(out, u); return !(existsSync(p) && (statSync(p).isFile() || existsSync(join(p, 'index.html')))); }).map(u => f + ' -> ' + u));
  assert.deepEqual(missing, []);
});

test('S13 the Türkiye and Egypt venue addresses stay private: only the venue names are on the website or in the repo', () => {
  // Not on the website, and not anywhere in the repository (it may be public): Script Properties only.
  const site = files.filter(f => /\.(html|js|mjs|css|json|gs|md)$/.test(f));
  for (const f of site) {
    const s = readFileSync(f, 'utf8');
    assert.doesNotMatch(s, /Daire|Caddesi|Mahallesi/, rel(f) + ' must not contain the Türkiye address');
    assert.doesNotMatch(s, /Zaker|Hussien|Building 40|Apartment 6/i, rel(f) + ' must not contain the Egypt address');
  }
  const data = readFileSync(join(ROOT, 'assets/js/data/programmes.js'), 'utf8');
  assert.match(data, /Triplet Malezya Home \(Halkalı\)/);
  assert.match(data, /905521632941/);
  assert.match(data, /venue: 'MYDC Cairo'/);
  assert.match(data, /201508349075/);
});

test('S14 after registering, each programme points to its own Telegram group (NAF also shows a scannable QR)', () => {
  const naf = read(join(ROOT, 'programmes/nisa-al-fajr/index.html'));
  const sem = read(join(ROOT, 'programmes/sembang-sirah/index.html'));
  const box = (html, id) => html.slice(html.indexOf('id="' + id + '"'), html.indexOf('</section>', html.indexOf('id="' + id + '"')));
  assert.match(box(naf, 'naf-success'), /href="https:\/\/t\.me\/\+uPviDwvFvvwyMTY1"/);
  assert.match(box(naf, 'naf-success'), /nisa-al-fajr-telegram-qr\.png/);
  assert.match(box(sem, 'sem-success'), /href="https:\/\/t\.me\/\+tO7zLKkDs_hjMjM9"/);
  assert.doesNotMatch(naf, /tO7zLKkDs_hjMjM9/, 'NAF page must not link the Sembang group');
  assert.doesNotMatch(sem, /uPviDwvFvvwyMTY1/, 'Sembang page must not link the NAF group');
  assert.ok(existsSync(join(ROOT, 'assets/images/programmes/nisa-al-fajr-telegram-qr.png')));
});

test('S15 Content-Security-Policy: no inline script runs unless its hash is allowed, and no inline event handlers', () => {
  const headers = read(join(ROOT, '_headers')).replace(/\r\n/g, '\n');
  const csp = (headers.match(/^\s+Content-Security-Policy: (.+)$/m) || [])[1];
  assert.ok(csp, '_headers sets a Content-Security-Policy');
  const scriptSrc = (csp.match(/(?:^|;\s*)script-src ([^;]+)/) || [])[1] || '';
  assert.doesNotMatch(scriptSrc, /unsafe-inline|unsafe-eval|\*/, 'script-src stays strict');
  for (const d of ['https://script.google.com', 'https://script.googleusercontent.com']) assert.ok(csp.includes(d), 'connect-src allows ' + d);
  const problems = [];
  for (const f of htmlFiles) {
    // Cloudflare builds from git, where files have LF line endings.
    const html = read(f).replace(/\r\n/g, '\n');
    for (const m of html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g)) {
      const attrs = m[1] || '';
      if (/\ssrc=/.test(attrs) || /type="application\/(ld\+)?json"/.test(attrs)) continue;
      const hash = "'sha256-" + createHash('sha256').update(m[2]).digest('base64') + "'";
      if (!scriptSrc.includes(hash)) problems.push(rel(f) + ': inline script not allowed by CSP, add ' + hash + ' or move it to a file');
    }
    if (/<[a-z][^>]*\son[a-z]+=/i.test(html)) problems.push(rel(f) + ': inline on…= event handler (blocked by CSP)');
    if (/href="javascript:/i.test(html)) problems.push(rel(f) + ': javascript: link (blocked by CSP)');
  }
  assert.deepEqual(problems, []);
  assert.match(headers, /^\s+Strict-Transport-Security: max-age=\d{7,}/m, 'HSTS is set');
});
