// Browser tests (20) for the static site, using puppeteer-core with an installed Chrome/Edge.
// The site is served from the repo by a tiny local static server that behaves like Cloudflare
// Pages (directory index, 404.html with status 404). Every call to Google Apps Script is
// intercepted and answered by a mock: no request ever reaches the production backend.
//
// Setup (once, outside the repo so Cloudflare never sees a package.json):
//   mkdir %TEMP%\sa-e2e && cd %TEMP%\sa-e2e && npm i puppeteer-core@23
// Run (from that folder, so puppeteer-core resolves):
//   node C:\path\to\SIRAHACADEMY\tests\e2e\browser.e2e.mjs
// Options: CHROME_PATH=... to choose the browser, SCREENSHOTS=dir to save page screenshots.
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

// Test exactly what the host publishes: build the public site into a temporary folder and serve that.
const REPO = fileURLToPath(new URL('../..', import.meta.url));
const ROOT = join(tmpdir(), 'sirah-academy-e2e-site');
execFileSync(process.execPath, [join(REPO, 'tools', 'build.mjs'), ROOT], { stdio: 'ignore' });
const require = createRequire(join(process.cwd(), 'noop.js'));
const puppeteer = require('puppeteer-core');

const CHROME = process.env.CHROME_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
  .find(p => existsSync(p));
const SHOTS = process.env.SCREENSHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

/* ---------- static server (Cloudflare Pages-like) ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json' };
// Response headers from _headers, applied like Cloudflare does (rules in order; "! Name" removes an earlier one),
// so the Content-Security-Policy and other headers are tested with the real pages.
const HEADER_RULES = [];
for (const line of readFileSync(join(ROOT, '_headers'), 'utf8').split(/\r?\n/)) {
  if (!line.trim() || line.trim().startsWith('#')) continue;
  if (!/^\s/.test(line)) { HEADER_RULES.push({ re: new RegExp('^' + line.trim().split('*').map(x => x.replace(/[.+?^(){}|[\]\\$]/g, '\\$&')).join('.*') + '$'), ops: [] }); continue; }
  const d = line.trim().match(/^!\s*(.+)$/), m = line.trim().match(/^([^:]+):\s*(.*)$/);
  HEADER_RULES.at(-1).ops.push(d ? [d[1].trim().toLowerCase(), null] : [m[1].trim().toLowerCase(), m[2]]);
}
function hostHeaders(pathname) {
  const h = {};
  for (const r of HEADER_RULES) if (r.re.test(pathname)) for (const [k, v] of r.ops) { if (v === null) delete h[k]; else h[k] = v; }
  delete h['strict-transport-security']; // HTTPS only; the test server is plain HTTP
  return h;
}
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let p = join(ROOT, decodeURIComponent(url.pathname));
  if (/^\/(tests|tools|apps-script|\.git)\//.test(url.pathname)) p = '';
  if (p && existsSync(p) && statSync(p).isDirectory()) {
    if (!url.pathname.endsWith('/')) { res.writeHead(308, { Location: url.pathname + '/' + url.search }); return res.end(); }
    p = join(p, 'index.html');
  }
  if (p && existsSync(p) && statSync(p).isFile()) {
    res.writeHead(200, { ...hostHeaders(url.pathname), 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' });
    return res.end(readFileSync(p));
  }
  res.writeHead(404, { ...hostHeaders(url.pathname), 'Content-Type': TYPES['.html'] });
  res.end(readFileSync(join(ROOT, '404.html')));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;

/* ---------- browser + mock backend ---------- */
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--lang=en-MY'] });
let mock = { reply: () => ({ ok: true, ref: 'NAF-MY-0001', type: 'Registration', status: 'New', emailed: true }), calls: [] };

async function open(path, { width = 1280, height = 900, reducedMotion = false, before } = {}) {
  const page = await browser.newPage();
  await page.setViewport({ width, height });
  if (reducedMotion) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  const errors = [], external = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.g/.test(m.location()?.url || '')) errors.push('console: ' + m.text()); });
  await page.setRequestInterception(true);
  page.on('request', req => {
    const u = req.url();
    if (u.startsWith(BASE) || u.startsWith('data:')) return req.continue();
    if (/script\.google(usercontent)?\.com/.test(u)) {
      const body = req.postData() ? JSON.parse(req.postData()) : null;
      mock.calls.push({ url: u, method: req.method(), body });
      const data = req.method() === 'GET' ? { seatsTaken: 3, total: 20, qr: '' } : mock.reply(body);
      return req.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(data) });
    }
    if (/fonts\.(googleapis|gstatic)\.com/.test(u)) return req.continue();
    external.push(u);
    req.abort();
  });
  // Anything the Content-Security-Policy blocks counts as an error on the page.
  await page.exposeFunction('__cspViolation', (v) => errors.push('CSP blocked: ' + v));
  await page.evaluateOnNewDocument(() => document.addEventListener('securitypolicyviolation', (e) => window.__cspViolation(e.violatedDirective + ' ' + (e.blockedURI || 'inline') + ' at ' + e.sourceFile + ':' + e.lineNumber)));
  if (before) await page.evaluateOnNewDocument(before);
  const resp = await page.goto(BASE + path, { waitUntil: 'networkidle0' });
  page._errors = errors; page._external = external; page._status = resp.status();
  return page;
}
const text = (page, sel) => page.$eval(sel, el => el.textContent.replace(/\s+/g, ' ').trim());
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, name + '.png'), fullPage: true }); };

/* ---------- tiny runner ---------- */
const results = [];
async function t(name, fn) {
  try { await fn(); results.push([name, true]); console.log('PASS', name); }
  catch (e) { results.push([name, false, e.message]); console.log('FAIL', name, '\n     ', e.message); }
}
function ok(cond, msg) { if (!cond) throw new Error(msg); }
function eq(a, b, msg) { if (a !== b) throw new Error(`${msg}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }

const PAGES = ['/', '/programmes/', '/programmes/sembang-sirah/', '/programmes/nisa-al-fajr/', '/journeys/', '/journeys/journey-with-purpose/', '/shop/', '/about/', '/contact/'];
const T_DEC27 = encodeURIComponent('2026-12-27T12:00:00+08:00');

await t('W1 all pages load (200) with no JS errors, no broken images, no unexpected external requests', async () => {
  for (const path of PAGES) {
    const p = await open(path);
    eq(p._status, 200, path + ' status');
    await p.evaluate(async () => { for (const img of document.images) { img.loading = 'eager'; } window.scrollTo(0, document.body.scrollHeight); await new Promise(r => setTimeout(r, 600)); });
    const broken = await p.evaluate(() => [...document.images].filter(i => i.complete && i.naturalWidth === 0 && i.getAttribute('src')).map(i => i.getAttribute('src')));
    ok(broken.length === 0, `${path} broken images: ${broken.join(', ')}`);
    ok(p._errors.length === 0, `${path} errors: ${p._errors.join(' | ')}`);
    ok(p._external.length === 0, `${path} unexpected external requests: ${p._external.join(', ')}`);
    await shot(p, 'desktop' + (path.replace(/\//g, '_') || '_home'));
    await p.close();
  }
});

await t('W2 homepage hero: brand, headline and both CTAs', async () => {
  const p = await open('/');
  const h = await text(p, '.hero');
  ok(/SIRAH ACADEMY/i.test(await text(p, '.brand')) && !/SIRAH ACADEMY/i.test(h.replace(/About Sirah Academy/i, '')), 'brand in the navbar, not repeated in the hero');
  ok(h.includes('Every journey begins with a heart that seeks.'), 'headline');
  const ctas = await p.$$eval('.hero a.btn', as => as.map(a => [a.textContent.trim(), a.getAttribute('href')]));
  ok(ctas.some(([l, h]) => /Explore Programmes/i.test(l) && h === '/programmes/'), 'Explore Programmes CTA ' + JSON.stringify(ctas));
  ok(ctas.some(([l, h]) => /Discover Our Journeys/i.test(l) && h === '/journeys/'), 'Discover Our Journeys CTA');
  await p.close();
});

await t('W3 positioning line LEARN · REFLECT · EXPERIENCE · TRANSFORM', async () => {
  const p = await open('/');
  const body = await p.evaluate(() => document.body.innerText.toUpperCase().replace(/\s+/g, ' '));
  for (const w of ['LEARN', 'REFLECT', 'EXPERIENCE', 'TRANSFORM']) ok(body.includes(w), w);
  await p.close();
});

await t('W4 three featured programme cards with image, title, category, dates and a working Learn more link', async () => {
  const p = await open('/');
  const cards = await p.$$eval('#featured-programmes .p-card', cs => cs.map(c => ({
    img: !!c.querySelector('img[alt]'), title: c.querySelector('h3')?.textContent.trim(), cat: c.querySelector('.cat')?.textContent.trim(),
    meta: c.querySelector('.meta')?.textContent.trim(), href: c.querySelector('.actions a')?.getAttribute('href') })));
  eq(cards.length, 3, 'card count');
  for (const c of cards) { ok(c.img && c.title && c.cat && c.meta, 'card fields ' + JSON.stringify(c)); }
  eq(JSON.stringify(cards.map(c => c.href)), JSON.stringify(['/programmes/sembang-sirah/', '/programmes/nisa-al-fajr/', '/journeys/journey-with-purpose/']), 'links');
  for (const c of cards) { const r = await fetch(BASE + c.href); eq(r.status, 200, c.href); }
  await p.close();
});

await t('W5 upcoming events never list completed sessions (date-driven)', async () => {
  let p = await open('/?now=' + T_DEC27);
  let list = await text(p, '#upcoming-events');
  ok(!/Reclaim Your Heart/i.test(list), 'Session 1 (4 Dec 2026) must not be upcoming');
  ok(/Prepare Your Soul/i.test(list), 'Session 2 upcoming');
  ok(/Nisa/i.test(list), "Nisa' Al-Fajr Edition 1 upcoming");
  await p.close();
  p = await open('/?now=' + encodeURIComponent('2027-01-16T12:00:00+08:00'));
  list = await text(p, '#upcoming-events');
  ok(!/Prepare Your Soul/i.test(list), 'Session 2 gone after 15 Jan 2027');
  ok(/Live Your Ramadan/i.test(list), 'Session 3 still upcoming');
  await p.close();
});

await t('W6 Sembang Sirah: session statuses, exact prices, registration on the page', async () => {
  const p = await open('/programmes/sembang-sirah/?now=' + T_DEC27);
  const sessions = await p.$$eval('#session-list > *', els => els.map(e => e.innerText.replace(/\s+/g, ' ')));
  eq(sessions.length, 3, 'three sessions');
  ok(/Completed/i.test(sessions[0]) && /Reclaim Your Heart/i.test(sessions[0]), 'S1 completed: ' + sessions[0]);
  ok(/Upcoming/i.test(sessions[1]) && /Upcoming/i.test(sessions[2]), 'S2/S3 upcoming');
  const body = await p.evaluate(() => document.body.innerText);
  ok(body.includes('RM159') && body.includes('RM89'), 'prices');
  ok(!/RM250/.test(await text(p, '#packages')), 'retired 3-class package not offered');
  const later = await open('/programmes/sembang-sirah/?now=' + encodeURIComponent('2027-01-16T12:00:00+08:00'));
  const pk = await text(later, '#packages');
  ok(!pk.includes('RM159') && pk.includes('RM89'), 'bundle hidden after Session 2 starts');
  ok(/One session left: Live Your Ramadan/.test(pk), 'notice updated for last session');
  await later.close();
  ok(body.includes('A JOURNEY BACK TO ALLAH') || /a journey back to allah/i.test(body), 'title');
  ok(body.includes('RM129') && body.includes('RM69'), 'online prices');
  const regs = await p.$$eval('a[href="#register"]', as => as.map(a => a.textContent));
  ok(regs.some(l => /REGISTER NOW/i.test(l)), 'REGISTER NOW goes to the form ' + JSON.stringify(regs));
  ok(await p.$('#sem-form'), 'registration form on the page');
  eq(await p.$$eval('a[href*="forms.gle"]', as => as.length), 0, 'no Google Form links left');
  await p.close();
});

await t("W7 Nisa' Al-Fajr country selector: Malaysia, Egypt, Türkiye panels", async () => {
  const p = await open('/programmes/nisa-al-fajr/?now=' + T_DEC27);
  const tabs = await p.$$eval('[role="tab"]', ts => ts.map(t => t.dataset.country));
  eq(JSON.stringify(tabs), JSON.stringify(['Malaysia', 'Egypt', 'Türkiye']), 'tabs');
  eq(await p.$$eval('#country-panel .edition', e => e.length), 3, 'Malaysia editions');
  ok(/Masjid Syakirin/.test(await text(p, '#country-panel')), 'Malaysia E1 venue');
  ok(/13–14 February 2027/.test(await text(p, '#country-panel')) && !/year to be confirmed/i.test(await text(p, '#country-panel')), 'Malaysia dates carry their years');
  await p.click('#tab-egypt');
  eq(await p.$$eval('#country-panel .edition', e => e.length), 3, 'Egypt editions');
  ok(/To be announced/i.test(await text(p, '#country-panel')), 'Egypt venue TBA');
  ok(/8 & 9 January 2027/.test(await text(p, '#country-panel')), 'Egypt dates carry their years');
  await p.click('#tab-turkiye');
  ok(/Triplet Malezya Home/.test(await text(p, '#country-panel')), 'Türkiye venue');
  eq(await p.$$eval('#country-panel .edition', els => els.length), 3, 'Türkiye: three nights');
  ok(/Sister Iman/.test(await text(p, '#country-panel')), 'Türkiye contact');
  ok(p.url().includes('country=turkiye'), 'URL updated');
  await p.close();
});

await t('W8 country tabs are keyboard accessible and deep-linkable', async () => {
  const p = await open('/programmes/nisa-al-fajr/?country=egypt&now=' + T_DEC27);
  eq(await p.$eval('#tab-egypt', b => b.getAttribute('aria-selected')), 'true', 'deep link selects Egypt');
  eq(await p.$eval('#f-country', s => s.value), 'Egypt', 'form country follows');
  await p.focus('#tab-egypt');
  await p.keyboard.press('ArrowRight');
  eq(await p.evaluate(() => document.activeElement.id), 'tab-turkiye', 'ArrowRight moves focus');
  eq(await p.$eval('#tab-turkiye', b => b.getAttribute('aria-selected')), 'true', 'selection follows');
  await p.keyboard.press('Home');
  eq(await p.evaluate(() => document.activeElement.id), 'tab-malaysia', 'Home key');
  eq(await p.$$eval('[role="tab"][tabindex="0"]', b => b.length), 1, 'roving tabindex');
  await p.close();
});

await t('W9 night-flow timeline shows the 8 steps in order', async () => {
  const p = await open('/programmes/nisa-al-fajr/');
  const steps = await p.$$eval('#night-flow h3', hs => hs.map(h => h.textContent.trim()));
  eq(JSON.stringify(steps), JSON.stringify(['Iftar Together', 'Maghrib Prayer', 'Tilawah Quran Session', 'Isha Prayer', 'Sirah Circle 1.0', 'Tahajjud Together', "Subuh Prayer & Al-Mathurat", 'Sirah Circle 2.0']), 'steps');
  await p.close();
});

await t('W10 Quran verse cards: Al-Isra 17:78 and 17:79 in Arabic (RTL) with English', async () => {
  const p = await open('/programmes/nisa-al-fajr/');
  for (const id of ['v78', 'v79']) {
    const v = await p.$eval('#' + id, h => { const el = h.closest('article'); return { rtl: el.querySelector('[dir="rtl"][lang="ar"]')?.textContent.trim(), txt: el.innerText }; });
    ok(v.rtl && /[\u0600-\u06FF]/.test(v.rtl), id + ' arabic rtl');
    ok(/17:7[89]/.test(v.txt), id + ' reference');
  }
  ok((await p.$eval('#v78', h => h.closest('article').innerText)).includes('the dawn prayer is witnessed by angels'), '17:78 English');
  ok((await p.$eval('#v79', h => h.closest('article').innerText)).includes('a praised station'), '17:79 English');
  await p.close();
});

await t('W11 form: programme + mode reveal the qiyam-night picker; country filters nights; cards pre-fill', async () => {
  const p = await open('/programmes/nisa-al-fajr/?now=' + T_DEC27);
  ok(await p.$eval('#g-edition', e => e.hidden), 'night picker hidden until Qiyam + offline');
  const ways = await text(p, '#ways');
  for (const w of ['Tilawah Together', 'One Day One Juz', 'Kejut Qiyam', 'Locations to be announced']) ok(ways.includes(w), 'ways has ' + w);
  ok(/Rijal Al-Fajr/.test(await text(p, '.naf-story')), 'Rijal Al-Fajr story');
  // "Join Tilawah Together" picks the programme in the form.
  await p.click('[data-pick-track="Tilawah"]');
  eq(await p.$eval('input[name="track"]:checked', e => e.value), 'Tilawah', 'track picked from card');
  await p.click('input[name="joinMode"][value="Offline"]');
  ok(await p.$eval('#g-edition', e => e.hidden), 'Tilawah only: no qiyam night');
  await p.click('input[name="track"][value="Qiyam"]');
  ok(!(await p.$eval('#g-edition', e => e.hidden)), 'Qiyam + offline: night picker shown');
  await p.select('#f-country', 'Egypt');
  const eg = await p.$$eval('#f-edition option', os => os.map(o => o.value).filter(Boolean));
  eq(JSON.stringify(eg), JSON.stringify(['NAF-EG-1', 'NAF-EG-2', 'NAF-EG-3']), 'Egypt nights in form');
  await p.select('#f-edition', 'NAF-EG-1');
  eq((await text(p, '#naf-submit')), 'Join & register interest', 'interest label for incomplete night');
  await p.click('input[name="joinMode"][value="Online"]');
  ok(await p.$eval('#g-edition', e => e.hidden), 'online: picker hidden again');
  eq((await text(p, '#naf-submit')), "Join Nisa' Al-Fajr", 'plain label without a night');
  // Other country: free-text box appears.
  await p.select('#f-country', 'Other');
  ok(!(await p.$eval('#g-country-other', e => e.hidden)), 'other-country box shown');
  await p.select('#f-country', 'Malaysia');
  // A night card pre-fills Qiyam + offline + country + night.
  await p.click('#tab-malaysia');
  await p.click('[data-pick-edition="NAF-MY-1"]');
  eq(await p.$eval('input[name="track"]:checked', e => e.value), 'Qiyam', 'track set');
  eq(await p.$eval('input[name="joinMode"]:checked', e => e.value), 'Offline', 'mode set to offline');
  eq(await p.$eval('#f-country', s => s.value), 'Malaysia', 'country prefilled');
  eq(await p.$eval('#f-edition', s => s.value), 'NAF-MY-1', 'night prefilled');
  ok(/Masjid Syakirin/.test(await text(p, '#edition-summary')), 'summary shows venue');
  eq((await text(p, '#naf-submit')), 'Join & register for this night', 'label for confirmed night');
  // No passport/medical/payment fields.
  const names = await p.$$eval('#naf-form [name]', els => els.map(e => e.name));
  ok(!names.some(n => /^(passport|medical|health|card|payment|icNo|ic)$|passport|medical|payment/i.test(n)), 'no sensitive fields: ' + names);
  await shot(p, 'naf-form');
  await p.close();
});

await t('W12 client validation blocks an incomplete form and sends nothing', async () => {
  mock.calls = [];
  const p = await open('/programmes/nisa-al-fajr/?now=' + T_DEC27);
  await p.click('#naf-submit');
  const invalid = await p.$$eval('#naf-form .field.invalid', els => els.map(e => e.id || e.querySelector('[name]').name));
  for (const n of ['g-track', 'g-mode', 'city', 'fullName', 'email', 'phone', 'consent']) ok(invalid.includes(n), 'invalid ' + n + ' in ' + invalid);
  eq(await p.evaluate(() => document.activeElement.name), 'track', 'focus moves to first error');
  eq(mock.calls.filter(c => c.method === 'POST').length, 0, 'no request sent');
  await p.close();
});

async function fillNaf(p, o = {}) {
  await p.click(`input[name="track"][value="${o.track || 'Both'}"]`);
  await p.click(`input[name="joinMode"][value="${o.mode || 'Offline'}"]`);
  await p.select('#f-country', o.country || 'Malaysia');
  if (o.edition !== '') await p.select('#f-edition', o.edition || 'NAF-MY-1');
  await p.type('#f-city', 'Shah Alam, Selangor');
  await p.type('#f-name', 'Test Muslimah');
  await p.type('#f-email', 'test@example.test');
  await p.type('#f-phone', '+60 12-345 6789');
  await p.click('#f-consent');
}

await t('W13 successful registration (mock backend) shows the server reference and sends only allowed fields', async () => {
  mock.calls = [];
  mock.reply = () => ({ ok: true, ref: 'NAF-MY-0001', type: 'Registration', status: 'New', emailed: true });
  const p = await open('/programmes/nisa-al-fajr/?now=' + T_DEC27);
  await fillNaf(p);
  await p.click('#naf-submit');
  await p.waitForSelector('#naf-success:not([hidden])', { timeout: 5000 });
  ok((await text(p, '#success-ref')).includes('NAF-MY-0001'), 'reference shown');
  ok(await p.$eval('#success-tg', (el) => el.href === 'https://t.me/+uPviDwvFvvwyMTY1' && el.offsetParent !== null), 'Telegram group button shown');
  await p.waitForFunction(() => { const el = document.querySelector('#naf-success .tg-qr'); return el && el.complete && el.naturalWidth > 0; }, { timeout: 5000 }).catch(() => {});
  ok(await p.$eval('#naf-success .tg-qr', (el) => el.complete && el.naturalWidth === 480 && el.offsetParent !== null), 'Telegram QR shown on desktop');
  ok(/You're in/.test(await text(p, '#success-title')), 'title');
  ok(/confirm your place at the qiyam night/.test(await text(p, '#success-text')), 'night wording');
  const post = mock.calls.find(c => c.method === 'POST');
  eq(post.body.action, 'register_event', 'action');
  eq(JSON.stringify(Object.keys(post.body.fields).sort()), JSON.stringify(['city', 'consent', 'country', 'countryOther', 'editionId', 'email', 'fullName', 'joinMode', 'phone', 'track', 'website']), 'fields');
  eq(post.body.fields.track + '/' + post.body.fields.joinMode + '/' + post.body.fields.editionId, 'Both/Offline/NAF-MY-1', 'choices sent');
  ok(/^[0-9a-f-]{32,36}$/.test(post.body.meta.submissionId), 'submissionId');
  ok(await p.$eval('#success-wa', a => a.href.startsWith('https://wa.me/601149557037')), 'WhatsApp follow-up');
  await shot(p, 'naf-success');
  await p.close();
  // Online Tilawah from another country: no night is sent.
  mock.calls = [];
  mock.reply = () => ({ ok: true, ref: 'NAF-INT-0001', type: 'Sign-up', status: 'New', emailed: true });
  const q = await open('/programmes/nisa-al-fajr/?now=' + T_DEC27);
  await fillNaf(q, { track: 'Tilawah', mode: 'Online', country: 'Other', edition: '' });
  await q.type('#f-country-other', 'Indonesia');
  await q.click('#naf-submit');
  await q.waitForSelector('#naf-success:not([hidden])', { timeout: 5000 });
  const f = mock.calls.find(c => c.method === 'POST').body.fields;
  eq(f.country + '/' + f.countryOther + '/' + f.editionId, 'Other/Indonesia/', 'other country, no night');
  ok(/Tilawah Together group \(online\)/.test(await text(q, '#success-text')), 'sign-up wording');
  await q.close();
  mock.reply = () => ({ ok: true, ref: 'NAF-MY-0001', type: 'Registration', status: 'New', emailed: true });
});

await t('W14 backend errors are shown; no fake confirmation', async () => {
  mock.reply = () => ({ ok: false, error: 'Please check these details: phone' });
  const p = await open('/programmes/nisa-al-fajr/?now=' + T_DEC27);
  await fillNaf(p);
  await p.click('#naf-submit');
  await p.waitForSelector('#form-error:not([hidden])', { timeout: 5000 });
  ok((await text(p, '#form-error')).includes('Please check these details: phone'), 'error text');
  eq(await p.$eval('#naf-success', e => e.hidden), true, 'success stays hidden');
  eq(await p.$eval('#naf-form', e => e.hidden), false, 'form still visible with details');
  eq(await p.$eval('#f-name', e => e.value), 'Test Muslimah', 'details kept');
  const waNaf = decodeURIComponent(await p.$eval('#form-error .wa-backup', a => a.href));
  ok(waNaf.startsWith('https://wa.me/601149557037?text=') && /Name: Test Muslimah/.test(waNaf) && /Qiyam night: Malaysia Edition 1/.test(waNaf), 'WhatsApp backup carries the details');
  await p.close();
  mock.reply = () => ({ ok: true, ref: 'NAF-MY-0001', type: 'Registration', status: 'New', emailed: true });
});

await t('W15 shop: coming soon, categories, no products, prices or checkout', async () => {
  const p = await open('/shop/');
  const body = await p.evaluate(() => document.body.innerText);
  ok(/New Collection Coming Soon/i.test(body), 'coming soon');
  eq(await p.$$eval('#shop-products .product-card', e => e.length), 0, 'no products');
  ok(!/RM\s?\d/.test(await text(p, 'main')), 'no prices');
  ok(!/add to cart|checkout|buy now/i.test(body), 'no checkout');
  ok(await p.$$eval('#shop-categories > *', e => e.length) >= 3, 'categories');
  await p.close();
});

await t('W16 Journey page: legacy draft deleted on load, nothing saved while typing, honeypot present', async () => {
  const p = await open('/journeys/journey-with-purpose/', { before: () => { if (location.pathname.startsWith('/journeys/journey-with-purpose')) localStorage.setItem('ss27-draft', '{"icNo":"OLD"}'); } });
  // evaluateOnNewDocument runs before page scripts, so the page itself must remove the draft.
  eq(await p.evaluate(() => localStorage.getItem('ss27-draft')), null, 'legacy draft removed');
  await p.evaluate(() => localStorage.removeItem('ss27-gate-seen'));
  await p.reload({ waitUntil: 'networkidle0' });
  ok(await p.$eval('#gate', g => !g.classList.contains('gone')), 'invitation shown on a first visit');
  await p.click('#gateSkip');
  await new Promise(r => setTimeout(r, 1200));
  await p.evaluate(() => { const el = document.querySelector('[name="fullName"]'); el.value = 'TEST PERSON'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await new Promise(r => setTimeout(r, 1000));
  const keys = await p.evaluate(() => Object.keys(localStorage));
  ok(!keys.includes('ss27-draft'), 'no draft saved: ' + keys);
  ok(await p.$('input[name="website"]'), 'honeypot');
  ok(/submit the form in one session/.test(await p.evaluate(() => document.body.innerText)), 'notice shown');
  ok(/Journey with/i.test(await text(p, 'h1')), 'hero intact');
  ok(await p.$('a[href="/"]'), 'link back to Sirah Academy');
  ok(/RM14,499/.test(await text(p, '#hero')) && /RM5,000 deposit/.test(await text(p, '#hero')), 'price in the hero');
  await p.close();
  // Second visit: no invitation screen. On a phone, the book bar appears after the hero and hides at the form.
  const m = await open('/journeys/journey-with-purpose/');
  await m.setViewport({ width: 390, height: 844 });
  ok(await m.$eval('#gate', g => g.classList.contains('gone')), 'invitation skipped for a returning visitor');
  ok(await m.$eval('body', b => !b.classList.contains('locked')), 'page scrollable');
  await m.evaluate(() => document.querySelector('#journey').scrollIntoView());
  await new Promise(r => setTimeout(r, 700));
  ok(await m.$eval('#bookBar', b => b.classList.contains('on') && getComputedStyle(b).display === 'flex'), 'book bar shown on mobile');
  await m.evaluate(() => document.querySelector('#register').scrollIntoView());
  await new Promise(r => setTimeout(r, 700));
  ok(await m.$eval('#bookBar', b => !b.classList.contains('on')), 'book bar hidden at the form');
  await m.close();
});

await t('W17 old links to the former homepage sections still reach the Journey page', async () => {
  const p = await open('/#register');
  await p.waitForFunction(() => location.pathname === '/journeys/journey-with-purpose/', { timeout: 5000 });
  eq(new URL(p.url()).hash, '#register', 'hash kept');
  await p.close();
  const r = await fetch(BASE + '/journeys/journey-with-purpose', { redirect: 'manual' });
  ok([301, 308].includes(r.status), 'directory without slash redirects');
});

await t('W18 unknown URLs return the 404 page (status 404, no SPA fallback)', async () => {
  const p = await open('/does-not-exist/');
  eq(p._status, 404, 'status');
  ok(/not (be )?found/i.test(await text(p, 'h1')), '404 heading');
  ok(await p.$('main a[href="/"]'), 'link home');
  eq(await p.$eval('meta[name="robots"]', m => m.content.includes('noindex')), true, 'noindex');
  await p.close();
});

await t('W19 mobile (390px): menu toggle works and no page overflows horizontally', async () => {
  for (const path of PAGES) {
    const p = await open(path, { width: 390, height: 844 });
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    ok(overflow <= 1, `${path} horizontal overflow ${overflow}px`);
    if (path !== '/journeys/journey-with-purpose/') {
      eq(await p.$eval('.nav-toggle', b => getComputedStyle(b).display !== 'none'), true, path + ' toggle visible');
      await p.click('.nav-toggle');
      eq(await p.$eval('.nav-toggle', b => b.getAttribute('aria-expanded')), 'true', path + ' expanded');
      ok(await p.$eval('#site-nav', n => n.getBoundingClientRect().height > 100 && getComputedStyle(n).visibility !== 'hidden'), path + ' menu visible');
      await p.keyboard.press('Escape');
      eq(await p.$eval('.nav-toggle', b => b.getAttribute('aria-expanded')), 'false', path + ' Escape closes');
    }
    await shot(p, 'mobile' + (path.replace(/\//g, '_') || '_home'));
    await p.close();
  }
});

await t('W19b every page fits small phones to large screens; header and "Coming up next" stay aligned', async () => {
  for (const [w, h] of [[320, 640], [1024, 768], [2560, 1440]]) {
    for (const path of PAGES) {
      const p = await open(path, { width: w, height: h });
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      ok(overflow <= 1, `${path} @${w}px horizontal overflow ${overflow}px`);
      if (w === 320 && path !== '/journeys/journey-with-purpose/') {
        const gap = await p.evaluate(() => document.querySelector('.nav-toggle').getBoundingClientRect().left - document.querySelector('.brand span').getBoundingClientRect().right);
        ok(gap >= 4, `${path} @320px: Menu button overlaps the name (${Math.round(gap)}px)`);
      }
      await p.close();
    }
  }
  for (const w of [390, 768, 1366]) {
    const p = await open('/', { width: w, height: 900 });
    await p.waitForSelector('#next-up:not([hidden])');
    const [row, card] = await p.evaluate(() => [document.querySelector('.hero-actions .btn-row'), document.querySelector('#next-up')].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }));
    ok(Math.abs(row[0] - card[0]) <= 1 && Math.abs(row[1] - card[1]) <= 1, `@${w}px: "Coming up next" ${card} not aligned with buttons ${row}`);
    await p.close();
  }
});

await t('W20 accessibility basics: skip link, landmarks, current page, labelled controls, reduced motion', async () => {
  for (const path of PAGES.filter(x => !x.startsWith('/journeys/journey'))) {
    const p = await open(path, { reducedMotion: true });
    const a = await p.evaluate(() => ({
      skip: document.querySelector('a[href="#main"]')?.textContent.trim(),
      main: !!document.querySelector('main#main'),
      h1: document.querySelectorAll('h1').length,
      unlabelled: [...document.querySelectorAll('input:not([type=hidden]):not([tabindex="-1"]), select, textarea')]
        .filter(el => !(el.labels && el.labels.length) && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby')).map(el => el.name || el.id),
      hiddenReveal: [...document.querySelectorAll('.reveal')].filter(el => getComputedStyle(el).opacity === '0').length,
      current: !!document.querySelector('[aria-current="page"]'),
      imgsNoAlt: [...document.images].filter(i => !i.hasAttribute('alt')).length
    }));
    ok(a.skip && a.main, path + ' skip link + main');
    eq(a.h1, 1, path + ' h1 count');
    eq(a.unlabelled.length, 0, path + ' unlabelled: ' + a.unlabelled);
    eq(a.hiddenReveal, 0, path + ' content hidden under reduced motion');
    eq(a.imgsNoAlt, 0, path + ' images without alt');
    if (path !== '/') ok(a.current, path + ' aria-current');
    await p.close();
  }
});

await t('W21 "Find your path" recommends a programme, remembers it on this device only, and personalises other pages', async () => {
  const p = await open('/?now=' + T_DEC27);
  await p.evaluate(() => localStorage.removeItem('sa-pref')); // earlier tests may have picked a country
  await p.reload({ waitUntil: 'networkidle0' });
  ok(await p.$eval('#path-result', e => e.hidden), 'no result before choosing');
  await p.click('.choice[data-seeking="worship"]');
  ok((await text(p, '#path-result')).includes("Nisa' Al-Fajr"), 'worship → Nisa\' Al-Fajr');
  eq(await p.$eval('#featured-programmes .p-card', c => c.dataset.programme), 'nisa-al-fajr', 'recommended card first');
  ok(await p.$('#featured-programmes .p-card.is-recommended .for-you'), 'recommended ribbon');
  // On narrow cards (small phones) the ribbon must not cover the category label.
  for (const w of [320, 390, 1366]) {
    const q = await open('/programmes/', { width: w, before: () => localStorage.setItem('sa-pref', JSON.stringify({ seeking: 'worship' })) });
    const bad = await q.$eval('.p-card.is-recommended', c => { const a = c.querySelector('.cat').getBoundingClientRect(), f = c.querySelector('.for-you').getBoundingClientRect(), m = c.querySelector('.media').getBoundingClientRect();
      return !(a.right <= f.left || f.right <= a.left || a.bottom <= f.top || f.bottom <= a.top) || f.left < m.left || f.right > m.right; });
    eq(bad, false, w + 'px: ribbon overlaps the category label or leaves the image');
    await q.close();
  }
  ok(/Next for you/.test(await text(p, '#next-up')), 'hero next-up personalised');
  eq(await p.evaluate(() => localStorage.getItem('sa-pref')), '{"seeking":"worship"}', 'only the choice is stored');
  ok(!(await p.$('.choice[data-seeking="abroad"]')), 'no separate abroad option');
  await p.goto(BASE + '/programmes/nisa-al-fajr/?now=' + T_DEC27, { waitUntil: 'networkidle0' });
  await p.click('#tab-egypt');
  eq(await p.evaluate(() => localStorage.getItem('sa-pref')), '{"seeking":"worship","country":"Egypt"}', 'picked country remembered');
  await p.goto(BASE + '/programmes/nisa-al-fajr/?now=' + T_DEC27, { waitUntil: 'networkidle0' });
  eq(await p.$eval('#tab-egypt', b => b.getAttribute('aria-selected')), 'true', 'NAF page opens on the saved country');
  await p.goto(BASE + '/?now=' + T_DEC27, { waitUntil: 'networkidle0' });
  eq(await p.$eval('.choice[data-seeking="worship"]', b => b.getAttribute('aria-pressed')), 'true', 'choice remembered after reload');
  ok(await p.$eval('#path-result a.btn', a => a.getAttribute('href').includes('country=egypt')), 'suggestion links to the saved country');
  await p.click('#path-reset');
  eq(await p.evaluate(() => localStorage.getItem('sa-pref')), null, 'clear removes it');
  eq(await p.$$eval('.p-card.is-recommended', e => e.length), 0, 'no recommendation after clearing');
  await p.close();
  // A first name shared on the Journey welcome screen becomes a greeting (escaped, first name only).
  const g = await open('/', { before: () => localStorage.setItem('ss27-name', 'Aisyah Binti Test') });
  eq(await text(g, '#greeting'), 'Assalamualaikum, Aisyah. Welcome back.', 'greeting');
  await g.close();
  const x = await open('/', { before: () => localStorage.setItem('ss27-name', '<img src=x onerror=alert(1)>') });
  eq(await x.$eval('#greeting', e => e.hidden), true, 'unsafe name ignored');
  await x.close();
});

await t('W22 Journey with Purpose is explained in plain words; programme cards show cost and next date; Ramadan countdown', async () => {
  const p = await open('/?now=' + T_DEC27);
  eq(await p.$$eval('#jwp-route li', l => l.length), 3, 'route steps');
  const jwp = await text(p, '.journey-explained');
  for (const s of ['umrah', 'Egypt', 'Cairo', 'Madinah', 'Makkah', 'RM14,499', 'RM5,000', 'Only 10 travellers', 'Egypt Malaya Tours']) ok(jwp.includes(s), 'explainer has ' + s);
  const cards = await p.$$eval('#featured-programmes .p-card', cs => cs.map(c => c.innerText));
  ok(/Cost[\s\S]*RM89/i.test(cards[0]) && /young at heart/.test(cards[1]) && /Cost[\s\S]*Free/i.test(cards[1]) && /RM14,499/.test(cards[2]), 'plain facts on cards');
  ok(/Next: Thu 31 Dec 2026 · in 4 days/.test(cards[1]), 'NAF next date: ' + cards[1].match(/Next:[^\n]*/));
  await p.$eval('#ramadan-countdown', e => e.scrollIntoView({ block: 'center' })); await new Promise(r => setTimeout(r, 1800)); // let the count-up finish
  const cd = await text(p, '#ramadan-countdown');
  ok(/^43\s*days until Ramadan 1448H/.test(cd) && /subject to moon sighting/.test(cd), 'countdown: ' + cd);
  await p.close();
  const j = await open('/journeys/');
  ok(/In short:.*umrah/.test(await text(j, 'main')), 'journeys page explains in short');
  await j.close();
});

await t('W23 Sembang Sirah form: live total, validation, upload and allowed fields only (mock backend)', async () => {
  const slipPath = join(tmpdir(), 'sirah-e2e-slip.png');
  writeFileSync(slipPath, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  mock.calls = [];
  const p = await open('/programmes/sembang-sirah/?now=' + T_DEC27);
  // Nothing filled in: errors, focus on the first one, nothing sent.
  await p.click('#sem-submit');
  const invalid = await p.$$eval('#sem-form .field.invalid', els => els.map(e => e.id || e.querySelector('[name]').name));
  for (const n of ['g-sem-mode', 'g-sem-package', 'fullName', 'phone', 'email', 'g-sem-slip', 'consent']) ok(invalid.includes(n), 'invalid ' + n + ' in ' + invalid);
  eq(mock.calls.filter(c => c.method === 'POST').length, 0, 'no request sent');
  // Totals follow the choices.
  await p.click('input[name="joinMode"][value="Physical"]');
  await p.click('input[name="package"][value="BUNDLE-2"]');
  eq(await text(p, '#sem-total'), 'RM159', 'physical bundle');
  await p.click('input[name="joinMode"][value="Online"]');
  eq(await text(p, '#sem-total'), 'RM129', 'online bundle (package kept)');
  await p.click('input[name="package"][value="SINGLE"]');
  eq(await p.$eval('#g-sem-sessions', e => e.hidden), false, 'sessions shown for single');
  const offered = await p.$$eval('input[name="session"]', els => els.map(e => e.value));
  eq(JSON.stringify(offered), JSON.stringify(['SS-2', 'SS-3']), 'only upcoming sessions offered');
  await p.click('input[name="session"][value="SS-2"]');
  await p.click('input[name="session"][value="SS-3"]');
  eq(await text(p, '#sem-total'), 'RM138', 'online 2 single classes');
  await p.click('input[name="session"][value="SS-2"]');
  eq(await text(p, '#sem-total'), 'RM69', 'online 1 class');
  // Fill and send.
  mock.calls = [];
  mock.reply = () => ({ ok: true, ref: 'SEM-0026', amount: 69, status: 'Pending check', emailed: true });
  await p.type('#s-name', 'Test Sembang');
  await p.type('#s-phone', '+60 12-345 6789');
  await p.type('#s-email', 'sembang@example.test');
  await p.select('#s-heard', 'TikTok');
  const input = await p.$('#s-slip');
  await input.uploadFile(slipPath);
  await p.click('#s-consent');
  await p.click('#sem-submit');
  await p.waitForSelector('#sem-success:not([hidden])', { timeout: 5000 });
  ok((await text(p, '#sem-success-ref')).includes('SEM-0026'), 'reference shown');
  ok(await p.$eval('#sem-success-tg', (el) => el.href === 'https://t.me/+tO7zLKkDs_hjMjM9' && el.offsetParent !== null), 'Telegram group button shown');
  ok(/RM69/.test(await text(p, '#sem-success-text')), 'amount in confirmation');
  const post = mock.calls.find(c => c.method === 'POST');
  eq(post.body.action, 'register_sembang', 'action');
  eq(JSON.stringify(Object.keys(post.body.fields).sort()), JSON.stringify(['consent', 'email', 'fullName', 'heardFrom', 'hopes', 'joinMode', 'occupation', 'package', 'phone', 'sessions', 'website']), 'fields');
  eq(post.body.fields.joinMode + '/' + post.body.fields.package + '/' + post.body.fields.sessions, 'Online/SINGLE/SS-3', 'choices');
  eq(JSON.stringify(Object.keys(post.body.files)), JSON.stringify(['receipt']), 'only the slip is sent');
  eq(post.body.files.receipt.type, 'image/png', 'slip type');
  ok(post.body.files.receipt.data.length > 20, 'slip data');
  ok(!('amount' in post.body.fields), 'price is never sent by the browser');
  await shot(p, 'sembang-success');
  await p.close();
  // Backend error is shown, no fake confirmation.
  mock.reply = () => ({ ok: false, error: 'Registration for Session 2 (Prepare Your Soul) has closed.' });
  const q = await open('/programmes/sembang-sirah/?now=' + T_DEC27);
  await q.click('input[name="joinMode"][value="Physical"]');
  await q.click('input[name="package"][value="BUNDLE-2"]');
  await q.type('#s-name', 'Test Sembang');
  await q.type('#s-phone', '+60 12-345 6789');
  await q.type('#s-email', 'sembang@example.test');
  await (await q.$('#s-slip')).uploadFile(slipPath);
  await q.click('#s-consent');
  await q.click('#sem-submit');
  await q.waitForSelector('#sem-error:not([hidden])', { timeout: 5000 });
  ok(/has closed/.test(await text(q, '#sem-error')), 'error text');
  const waSem = decodeURIComponent(await q.$eval('#sem-error .wa-backup', a => a.href));
  ok(/Name: Test Sembang/.test(waSem) && /Package: 2-session bundle/.test(waSem) && /payment slip/.test(waSem), 'Sembang WhatsApp backup carries the details');
  eq(await q.$eval('#sem-success', e => e.hidden), true, 'success stays hidden');
  await q.close();
  // After Session 2 starts: no bundle, only Session 3; after the series: form closed.
  const later = await open('/programmes/sembang-sirah/?now=' + encodeURIComponent('2027-01-16T12:00:00+08:00'));
  eq(JSON.stringify(await later.$$eval('input[name="package"]', els => els.map(e => e.value))), JSON.stringify(['SINGLE']), 'bundle gone');
  eq(JSON.stringify(await later.$$eval('input[name="session"]', els => els.map(e => e.value))), JSON.stringify(['SS-3']), 'only session 3');
  await later.close();
  const ended = await open('/programmes/sembang-sirah/?now=' + encodeURIComponent('2027-02-14T12:00:00+08:00'));
  ok(/Registration has closed/.test(await text(ended, '#sem-form-card')), 'closed after the series');
  await ended.close();
  mock.reply = () => ({ ok: true, ref: 'NAF-MY-0001', type: 'Registration', status: 'New', emailed: true });
});

await t('W25 security headers are sent and the Content-Security-Policy really blocks injected scripts', async () => {
  const res = await fetch(BASE + '/');
  const csp = res.headers.get('content-security-policy') || '';
  ok(/script-src 'self'/.test(csp), 'CSP header is sent');
  eq(res.headers.get('x-content-type-options'), 'nosniff', 'nosniff');
  eq(res.headers.get('cross-origin-opener-policy'), 'same-origin', 'COOP');
  const p = await open('/journeys/journey-with-purpose/');
  eq(p._errors.length, 0, 'Journey page runs under the CSP: ' + p._errors.join(' | '));
  ok(await p.$('#reg'), 'Journey form rendered');
  const ran = await p.evaluate(async () => {
    window.__evil = false;
    const sc = document.createElement('script'); sc.textContent = 'window.__evil = true'; document.body.appendChild(sc);
    const img = document.createElement('img'); img.setAttribute('onerror', 'window.__evil = true'); img.src = '/nope.png'; document.body.appendChild(img);
    await new Promise(r => setTimeout(r, 400));
    return window.__evil;
  });
  eq(ran, false, 'injected inline script must not run');
  ok(p._errors.some(e => /CSP blocked/.test(e)), 'the blocked script is reported');
  await p.close();
});

await t('W26 text is readable: every text on a plain background meets WCAG AA contrast (4.5:1, large text 3:1), phone and desktop', async () => {
  const bad = [];
  for (const [w, h] of [[390, 844], [1280, 900]]) for (const path of [...PAGES, '/programmes/nisa-al-fajr/?country=egypt']) {
    const p = await open(path, { width: w, height: h, reducedMotion: true });
    const found = await p.evaluate(() => {
      // Show everything a visitor can reach: closed FAQ answers, later form steps, animated-in content.
      document.querySelectorAll('details').forEach(d => { d.open = true; });
      document.querySelectorAll('.pane').forEach(x => { x.style.display = 'block'; });
      const g = document.getElementById('gate'); if (g) g.remove();
      document.querySelectorAll('*').forEach(e => { if (getComputedStyle(e).opacity !== '1') e.style.opacity = 1; });
      const rgba = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [v[0], v[1], v[2], v[3] === undefined ? 1 : v[3]]; };
      const mix = (t, b) => [0, 1, 2].map(i => t[i] * t[3] + b[i] * (1 - t[3])).concat(1);
      const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
      const out = [], seen = new Set();
      const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (tw.nextNode()) {
        const el = tw.currentNode.parentElement;
        if (!el || seen.has(el) || tw.currentNode.textContent.trim().length < 2) continue;
        seen.add(el);
        if (el.closest('[aria-hidden="true"],svg,noscript,.visually-hidden,option')) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || !el.getClientRects().length) continue;
        // Background: solid colours only. Text over a picture or gradient is checked by eye, not here.
        const layers = []; let image = false;
        for (let e = el; e; e = e.parentElement) {
          const s = getComputedStyle(e);
          if (s.backgroundImage !== 'none') { image = true; break; }
          const c = rgba(s.backgroundColor);
          if (c && c[3] > 0) { layers.push(c); if (c[3] === 1) break; }
        }
        if (image) continue;
        let bg = [255, 255, 255, 1];
        for (let i = layers.length - 1; i >= 0; i--) bg = mix(layers[i], bg);
        let fg = rgba(cs.color); if (!fg) continue;
        if (fg[3] < 1) fg = mix(fg, bg);
        const a = lum(fg), b = lum(bg), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        const size = parseFloat(cs.fontSize), large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
        if (ratio < (large ? 3 : 4.5) - 0.02) out.push(ratio.toFixed(2) + ' "' + el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40) + '" (' + el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/)[0] : '') + ', ' + cs.color + ')');
      }
      return out;
    });
    for (const x of found) bad.push(w + 'px ' + path + ': ' + x);
    await p.close();
  }
  eq(bad.length, 0, 'low-contrast text:\n      ' + bad.slice(0, 25).join('\n      '));
});

await browser.close();
server.close();
const failed = results.filter(r => !r[1]);
console.log(`\n${results.length - failed.length}/${results.length} browser tests passed` + (CHROME ? ` (${CHROME.split(/[\\/]/).pop()})` : ''));
process.exit(failed.length ? 1 : 0);
