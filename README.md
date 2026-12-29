# Sirah Academy website

The static website for Sirah Academy: programmes, journeys, a shop placeholder, and registration forms that save to Google Sheets through Google Apps Script.

- **No framework and no build step.** Plain HTML, CSS and JavaScript modules. Any static host can serve the repository root as it is (Cloudflare Pages, Vercel).
- **Backend:** one Google Apps Script web app ([apps-script/Code.gs](apps-script/Code.gs)) writes to Google Sheets and Google Drive.
- **Programmes:** Sembang Sirah (registration on Google Forms), Nisa' Al-Fajr (native form), and Journey with Purpose (the original travel registration page, unchanged in function).

## Contents

1. [Site structure](#site-structure)
2. [Editing content](#editing-content)
3. [Backend (Apps Script)](#backend-apps-script)
4. [Google Sheets structure](#google-sheets-structure)
5. [Testing](#testing)
6. [Deploying to Cloudflare Pages](#deploying-to-cloudflare-pages)
7. [Security](#security)
8. [Open questions for the business](#open-questions-for-the-business)
9. [Known limitations](#known-limitations)

## Site structure

| URL | File | What it is |
|---|---|---|
| `/` | `index.html` | Homepage: hero, introduction, featured programmes, upcoming events, merchandise teaser, about |
| `/programmes/` | `programmes/index.html` | All programmes |
| `/programmes/sembang-sirah/` | `programmes/sembang-sirah/index.html` | Sembang Sirah: three sessions, packages, Google Form registration |
| `/programmes/nisa-al-fajr/` | `programmes/nisa-al-fajr/index.html` | Nisa' Al-Fajr: two programmes (Tilawah Bersama, Qiyam), how it works, offline qiyam nights by country, night flow, verses, one join form, FAQ |
| `/journeys/` | `journeys/index.html` | All journeys |
| `/journeys/journey-with-purpose/` | `journeys/journey-with-purpose/index.html` | The original Journey with Purpose page (itinerary, documents, payment, registration) |
| `/shop/` | `shop/index.html` | "New collection coming soon" (no products, no checkout) |
| `/about/`, `/contact/` | `about/index.html`, `contact/index.html` | About and contact |
| any unknown URL | `404.html` | Not-found page (also stops Cloudflare's single-page-app fallback) |

```
assets/
  css/site.css                 design system: tokens, layout, components, Sembang and NAF themes
  js/site.js                   every page: mobile menu, reveal-on-scroll, footer year
  js/api.js                    the only file that talks to the backend
  js/lib/util.js               helpers: escaping, dates, status from dates
  js/data/programmes.js        programme, session, edition, contact and product data
  js/components/cards.js       reusable cards: programme, event row, edition, product, badge
  js/pages/*.js                one module per page
  images/programmes/           posters (WebP for the site, originals kept in originals/)
  images/branding/             Open Graph share images (1200×630)
  images/journey/              images extracted from the Journey with Purpose page
apps-script/Code.gs            Google Apps Script backend (deploy manually, see below)
tools/                         local tools (not used by the host)
tests/                         backend, site and browser tests
_headers                       Cloudflare Pages security headers (ignored by Vercel)
```

All links and asset paths are root-relative (`/assets/...`), so pages work at any depth.

### Shared header, footer and `<head>`

**Logo:** the original green-and-gold file is `assets/images/branding/originals/sirah-academy-logo.png`. On the website it is recoloured to the site palette (green → burgundy `#7B1832`, gold → `#A9823F`). The header uses the emblem (`sirah-academy-mark.webp`) next to the name; the footer shows the full logo (`sirah-academy-logo.webp`) on a cream card. Browser icons are `favicon-32.png`, `icon-192.png` and `apple-touch-icon.png` at the root. The default share image `og-sirah-academy.jpg` uses the same logo.

Pages contain marker comments such as `<!-- @header:start -->` … `<!-- @header:end -->`. The content between the markers is generated from [tools/site.config.mjs](tools/site.config.mjs) (navigation, page titles, descriptions, Open Graph images) by:

```sh
node tools/sync-partials.mjs          # rewrite the shared parts in every page
node tools/sync-partials.mjs --check  # fail if any page is out of date (used by the tests)
```

Run it after changing navigation, footer contacts or page metadata, and commit the regenerated HTML. The host never runs it. Requires Node 20 or later.

The Journey with Purpose page keeps its own design and markup and is not managed by this tool.

## Editing content

Most content lives in [assets/js/data/programmes.js](assets/js/data/programmes.js):

- **Sembang Sirah sessions** (`SEMBANG.sessions`): each has an ISO start and end with the `+08:00` offset. A session's status (upcoming, completed) is worked out from the date, so a finished session moves to "Completed" and leaves "Upcoming events" automatically.
- **Nisa' Al-Fajr editions** (`NAF_EDITIONS`):
  - `mode: 'register'` means the details are confirmed, and the form records a registration.
  - `mode: 'interest'` means the details are not final, and the form records interest only.
  - Leave `start` empty until both the date and the year are confirmed. Registration closes automatically at `start`.
  - **The same editions must be listed in `EVENT_EDITIONS` in `apps-script/Code.gs`**, because the backend validates them again. `tests/site.test.mjs` fails if the two lists differ.
- **Contacts** (`CONTACTS`): the official WhatsApp number shown on pages and in the footer.
- **Coming soon:** the Shop is marked "Soon" in the navigation and footer (`soon: true` in `tools/site.config.mjs`). Use the `.soon-tag` class for anything else that is planned but not available yet.
- **Products** (`PRODUCTS`): empty on purpose. Add products only when they are confirmed. The shop renders them with the existing `productCard` component.
- **Programme cards:** each programme has `plain` (one sentence saying what it is, in everyday words), `glance` (the `[label, value]` facts on the card: format, who, where, cost), `cta` (button text) and `seeking` (which "Find your path" answers recommend it). Keep `glance` to facts that are confirmed.
- **Journey with Purpose facts** (`JOURNEY`): `price`, `deposit`, `balanceDue`, `seats` and the three-step `route` (Cairo, Madinah, Makkah) feed the home page explainer and the Journeys page.
- **Ramadan countdown** (`RAMADAN`): the expected start date. It depends on moon sighting, and the page says so. Update it once the date is announced.

### Programme covers and motion

- **Covers:** each programme card (and the home page arches) uses an illustrated, gently animated SVG in `assets/images/programmes/covers/`. They contain no faces or event details, so they never go out of date. The official posters stay on each programme's own page. To use a photo instead, change `image` and `imageAlt` in `programmes.js`.
- **Design system** (`site.css`, "PROGRAMME TEMPLATE" and "DESIGN SYSTEM v6"): every page shares one look based on the Nisa' Al-Fajr page: Outfit headings, DM Sans body, Cinzel labels, cards with a coloured top bar, a pill tag, quick-fact list, steps, speaker card and FAQ. Programme pages use the same `prog-*` components; each programme keeps its colours through the `--p-*` variables (burgundy and gold by default, plum and sunrise on `.theme-naf`). Every inner page has a **Back** button (`a[data-back]`): it returns to the previous page on this site, or opens the parent page.
- **Motion** ([assets/js/motion.js](assets/js/motion.js), hero in `assets/js/pages/home.js`): deliberately calm. Lenis smooth scrolling, content that fades softly into place, a header that steps aside while reading down, and a night-flow timeline that draws as you read. The home sky warms towards dawn as the hero scrolls away; nothing holds the page in place. GSAP 3 + ScrollTrigger (free standard licence) and Lenis (MIT) are vendored in `assets/vendor/`. With reduced motion, or if a library fails to load, the site falls back to simple CSS fades.

### Personalisation

The home page asks "What are you looking for?" (`PATH_OPTIONS`) and recommends a programme. The answer is remembered **on that device only**, in `localStorage` under `sa-pref`, as `{ seeking, country }` and nothing else. It is never sent anywhere. With it:

- the recommended programme is listed first and marked "Recommended for you" on the home and Programmes pages;
- the hero card shows the next date for that programme;
- the Nisa' Al-Fajr page opens on the chosen country they picked last time.

Visitors can clear their choice with "Clear my choice". If someone entered their first name on the Journey with Purpose invitation (`ss27-name`), the home page greets them by it; only a plain first name passes validation. All of this lives in `assets/js/lib/prefs.js`, the only file allowed to write to `localStorage` (checked by `tests/site.test.mjs`). Dates and "in N days" counts come from `assets/js/lib/schedule.js`.

To test date-dependent content, add `?now=2027-01-16T12:00:00%2B08:00` to a page URL. This only affects what that page shows; the server always uses its own clock.

## Backend (Apps Script)

`apps-script/Code.gs` is a single web app with three entry points:

- **`doPost`** routes on `action`:
  - **no `action`** (or `register_journey`): the Journey with Purpose registration. The request format is unchanged, so the Journey page works as before.
  - **`register_event`**: Nisa' Al-Fajr sign-up (programme, online/offline, location), with an optional offline qiyam night (registration or interest).
  - **anything else**: `{ ok: false, error: 'Unknown request.' }`.
- **`doGet?action=info`**: seat count and payment QR for the Journey page (unchanged).
- **Sheet menu "✦ Sirah Academy"**: verify payment and send receipt, quick confirm, invoice on request, resend receipt, open WhatsApp (all preserved), plus:
  - *Nisa' Al-Fajr / acara*: a summary by edition and status, and a filter by country or edition.
  - *Keselamatan*: create the admin tabs and add warning-only protection to system columns; check the sharing on Drive folders.

Responses are JSON: `{ ok: true, ref, ... }` or `{ ok: false, error }`. Error messages are safe to show to visitors; technical details go to the Apps Script execution log only.

### Deploying a new backend version (manual)

The code in this repository is **not deployed automatically**, and nothing in this project has been deployed. Two pieces are deployed separately:

- **The website.** Pushing to a branch only changes the host when that host is connected to the repository.
- **The backend.** Pasting `Code.gs` into Apps Script and creating a new version is a separate, manual step.

To update the backend without changing the URL the website uses:

1. **Test on a copy first.**
   1. Make a copy of the production spreadsheet (File → Make a copy). This copies the bound script too.
   2. In the copy's script, set `CONFIG.ADMIN_EMAILS`, `COPY_TO`, `FROM_ALIAS` and `REPLY_TO` to a test inbox.
   3. Paste the new `Code.gs`, run `setup()` once, and deploy it as a separate test web app.
   4. Point a local copy of the site at the test URL (`API_CONFIG.SCRIPT_URL` in `assets/js/api.js`, and `CONFIG.SCRIPT_URL` in the Journey page), then submit test registrations.
2. **Update production.**
   1. In the production script: Extensions → Apps Script.
   2. Paste the new `Code.gs`.
   3. Deploy → Manage deployments → edit the existing deployment → Version: *New version* → Deploy.

   Editing the existing deployment keeps the same `/exec` URL, so the website does not need to change. Creating a *new* deployment would produce a new URL.
3. **Run `setup()` once** from the editor. It creates the "Event Registrations" tab and logs a Drive sharing report.
4. **Optionally, run menu → Keselamatan → *Sediakan tab & lindungi lajur dalaman*.** This adds warning-only protection to system columns and creates `ADMIN_LOG`.
5. **Reload the spreadsheet** so the new menu items appear.

The web app URL is public by design (it is in the page source). It is not a secret.

## Google Sheets structure

**In use now:**

| Tab | Logical name | Written by | Notes |
|---|---|---|---|
| `Pendaftaran` | REGISTRATIONS + PAYMENTS (Journey) | Journey form; payment verification menu | Existing tab, columns unchanged. Columns whose key starts with `_` (status, verified amount, balance, payment history, receipt and invoice numbers and PDFs, file links, notes) are written only by the script. |
| `Event Registrations` | EVENT_REGISTRATIONS | Nisa' Al-Fajr form | Created automatically. Columns: Record ID (UUID), Reference (`NAF-MY-0001`, `NAF-EG-0001`, `NAF-TR-0001`, `NAF-INT-0001` for other countries), Submitted at, Programme, Track (Tilawah Bersama / Qiyam / both), Join mode (Online / Offline / Either), Country, State / city, Edition ID, Edition, Edition dates, Venue (the last four only when an offline qiyam night was chosen), Type (Sign-up, Registration or Interest), Status, Full name, Email, WhatsApp, Consent, Consent version, Source page, Admin notes, Updated at. |
| `ADMIN_LOG` | ADMIN_LOG | Script | Payment verifications, invoices, resent receipts, setup actions. |

**Event statuses:** New, Interest registered, Contacted, Confirmed, Waitlisted, Cancelled. Visitors can never set a status. A Cancelled row does not block the same person from registering again.

**References** use a per-prefix counter stored in Script Properties, combined with the highest number already in the sheet. They are created under a script lock, so concurrent submissions cannot get the same number, and deleting a row never causes a number to be reused. Rows are never identified by row number.

The future tables (PROGRAMMES, PROGRAMME_SESSIONS, EVENT_EDITIONS, PACKAGES, PARTICIPANTS, PAYMENTS as a separate ledger, PRODUCTS, INVENTORY, ORDERS) are described in [docs/DATA_MODEL.md](docs/DATA_MODEL.md). They are not created yet, because nothing needs them.

## Testing

**Node tests** (Node 20+; no installation):

```sh
node --test tests/*.test.mjs
```

- **`tests/backend.test.mjs`**: runs `Code.gs` against in-memory mocks of SpreadsheetApp, DriveApp, MailApp, CacheService and the other services it uses. It uses dummy data only and never contacts Google. It covers:
  - Nisa' Al-Fajr registration and interest; invalid country or edition; closed editions; missing fields; duplicates; per-country references
  - formula injection; rejection of internal `_` fields; honeypot
  - the legacy Journey payload, including file type sniffing and private Drive files
  - payment verification with receipt and admin log
  - routing errors that never leak details
  - the admin utilities
- **`tests/site.test.mjs`**: static checks:
  - every root-relative link and asset resolves
  - SEO tags and one `<h1>` per page; image alt text and sizes
  - partials in sync
  - website and backend editions match
  - no SPA fallback
  - the travel form is not stored in the browser; only `lib/prefs.js` writes to `localStorage`, and only `{ seeking, country }`
  - no secrets in the code
  - Sembang Sirah facts are exact

**Browser tests** (22 scenarios, including the path finder and personalisation, using an installed Chrome or Edge):

```sh
# once, outside the repository (so Cloudflare never sees a package.json)
mkdir %TEMP%\sa-e2e && cd %TEMP%\sa-e2e && npm i puppeteer-core@23
# from that folder
node C:\path\to\SIRAHACADEMY\tests\e2e\browser.e2e.mjs
```

The script serves the repository with a local server that behaves like Cloudflare Pages (directory index, `404.html` with status 404). It answers every Apps Script request with a mock, so no test ever reaches the production backend. Set `SCREENSHOTS=folder` to save desktop and mobile screenshots of each page.

## Deploying to Cloudflare Pages

The site is ready for Cloudflare Pages as a static site:
- a one-line build, `node tools/build.mjs`, with no dependencies, that copies only the public website into `dist/` (backend code, tests, tools, docs and original artwork are never published)
- no `package.json` at the root
- no `functions/` folder
- a top-level `404.html`

**Workers instead of Pages.** Cloudflare's dashboard may create a *Worker* rather than a Pages project. That works too: `wrangler.jsonc` uploads `dist/` as static assets (404 page, trailing slashes, `_headers` supported). In the Worker's Settings → Build, set **Build command** `node tools/build.mjs` and keep **Deploy command** `npx wrangler deploy`.

**Nothing below has been done yet.** Each step needs the owner's approval and account access. Keep the Vercel site running until Cloudflare has been tested.

1. Cloudflare dashboard → Workers & Pages → Create → Pages → **Connect to Git**, and choose the `SIRAHACADEMY` repository.
2. **Production branch:** `main`.
3. **Framework preset:** None. **Build command:** `node tools/build.mjs`. **Build output directory:** `dist`.
4. Save and deploy. The site appears at `https://<project>.pages.dev`.
5. **Preview deployments:** every other branch, such as `feature/sirah-academy-platform`, gets its own preview URL (`https://<branch>.<project>.pages.dev`). Settings → Builds → Branch control lets you choose all branches, none, or a custom list.
6. **Test on the `pages.dev` URL first:**
   - every page and the 404 page
   - the Nisa' Al-Fajr form, against a *test* Apps Script deployment
   - the Journey page's info endpoint
7. **Custom domain** (Pages project → Custom domains → Set up a domain). Add the domain in the Pages project *before* changing DNS; otherwise visitors get error 522.
   - **Apex domain** (`sirahacademy.com`) requires the domain to be a Cloudflare zone. That means changing the nameservers at the registrar to Cloudflare's.
   - **Subdomain** (`www.sirahacademy.com`) can stay on the current DNS provider with a CNAME to `<project>.pages.dev`.
8. **After DNS works:**
   - update `ORIGIN` in `tools/site.config.mjs` if the final domain differs from `https://sirahacademy.com`, run `node tools/sync-partials.mjs`, and commit
   - update `CONFIG.SITE_URL` in `Code.gs` (used in the doGet fallback link)
9. **Keep the Vercel project as a fallback** until the Cloudflare site has run without problems.

**Free plan limits** (as documented by Cloudflare at the time of writing):
- 500 builds a month, one build at a time
- 20,000 files per site, 25 MiB per file
- 100 custom domains per project
- preview deployments kept for 30 days

**Terms:**
- The self-serve agreement contains no general ban on commercial use.
- Cloudflare may limit or suspend service, and free services come without guarantees.
- The CDN terms allow Cloudflare to limit sites that mainly serve video or large files. This site does neither.
- Re-check the current terms before relying on the free plan for business-critical use.

**Vercel note.** `vercel.json` makes Vercel use the same build (`node tools/build.mjs` → `dist`), so it publishes only the website too. When this branch is merged into `main`, a Vercel project connected to `main` will deploy the new homepage at its root. The Journey page will then live at `/journeys/journey-with-purpose/`. Old links such as `/#register` are forwarded to the Journey page by `assets/js/pages/home.js`. Pushing the feature branch may also create a Vercel preview deployment.

## Security

What was changed:

- **Visitors can no longer write internal columns.** The original backend copied any `_`-prefixed field sent by the browser into the sheet: verified amount, payments, receipt and invoice numbers, PDFs and more. Requests are now checked against a strict per-field allowlist, and unknown fields are rejected. Status and balance are always set by the script, and the balance starts from the *verified* amount, not the visitor's claim.
- **Inputs are validated on the server:**
  - required fields, lengths, formats (email, phone, dates, amounts), allowed values, and editions that match their country
  - a honeypot field
  - rate limits per form and per email
  - duplicate protection (submission id, same person within 15 minutes, and same email for the same event edition)
  - a script lock around reference numbers and writes
- **File uploads are checked on the server:**
  - an allowlist of declared types (JPG, PNG, WebP, PDF) and a 10 MB size limit
  - the file's real signature must match its declared type
  - nothing is written until every file passes
- **Drive files are private.** Uploaded documents, receipts and invoices are set to *private* (no link sharing). The *Semak perkongsian folder Drive* menu item reports any folder or file that is shared by link. It changes nothing.
- **Formula injection.** Values starting with `=`, `+`, `-` or `@` are stored as text.
- **Errors.** Visitors get generic messages, and stack traces stay in the execution log. Log messages no longer include participants' email addresses.
- **The travel form is no longer saved in the browser.** The full form, including IC, passport and health details, used to be stored in `localStorage` (`ss27-draft`). Drafts left by earlier visits are deleted when the page loads. The page tells visitors to submit in one session and warns before leaving with unsaved changes.
- **Secrets.** The current files and the full git history were scanned for API keys, tokens and private keys, and none were found. The Apps Script `/exec` URL and the bank account shown on the Journey page are public by design.
- **Security headers** (`_headers`, tested by S15 and W25):
  - a strict Content-Security-Policy: scripts only from this site (plus the one-line motion check, allowed by its hash), forms only to Google Apps Script, fonts only from Google Fonts
  - HSTS (6 months), nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy, Cross-Origin-Opener-Policy
  - The Journey page's script now lives in `assets/js/pages/journey.js`, so no page needs inline scripts. A new inline script must either move to a file or have its hash added to `_headers` (S15 prints the hash).
- **Admin protection is limited.** The admin area is the Google Sheet itself; there is no public admin page. System columns can be given *warning-only* protection from the menu. Full protection is not possible while the script, running as the owner, still needs to write those columns.

Next steps (not done):

- If the domain ever sends email (for example Google Workspace or Cloudflare Email Routing), update the SPF record first: it is `v=spf1 -all` now (no sender allowed), with DMARC `p=reject`, both added on 29 Dec 2026. Minimum TLS is 1.2.
- Turn on 2-step verification for the Google, GitHub, Cloudflare and Exabytes accounts; keep domain lock and auto-renew on at Exabytes.
- Review who has edit access to the spreadsheet and the Drive folder.

## Open questions for the business

Confirm these before launch. The site shows them as "to be announced" or uses the defaults below.

1. ~~Sembang Sirah Package A~~ **Resolved:** new registrations choose a 2-session bundle (Sessions 2 & 3, RM159) or a single class (RM89). The RM250 3-class package is retired for new sign-ups; existing holders keep it. The bundle hides itself when Session 2 starts (15 Jan 2027, 8 PM). **Update the Google Form's package options to match.** The site shows a cropped poster (title, speaker and session dates only), so the outdated RM250 price and old phone number on the original poster are not displayed; the full original stays in `assets/images/programmes/originals/`.
2. ~~Contact numbers~~ **Resolved:** one official WhatsApp number, +60 11-4955 7037 (Ameera), is used for every programme (`CONTACTS` in `programmes.js`, `WHATSAPP` and `EVENT_WHATSAPP` in `Code.gs`). The original Sembang Sirah poster shows the old number, so the site uses a cropped version without it. When an updated poster is available, replace `sembang-sirah-sessions*.webp` and `og-sembang-sirah-2027.jpg`.
3. **Nisa' Al-Fajr Malaysia Editions 2 and 3** (13–14 February, 20–21 March at MyDC Wangsa Maju): which year? What time? These are interest-only until confirmed.
4. **Nisa' Al-Fajr Egypt** (31 Dec & 1 Jan; 8 & 9 Jan; 5 & 6 Mar): years, venues and times.
5. **Nisa' Al-Fajr Türkiye:** dates and venues.
6. **Nisa' Al-Fajr groups:** the session time for online Tilawah Bersama, the Kejut Qiyam wake-up time, and the offline Tilawah venues are "to be announced" on the site. Add them to the page when decided.
7. ~~Nisa' Al-Fajr fees~~ **Resolved:** the programme is free, for Muslimah "young and young at heart" (Campus Edition). One registration covers every country and venue; it starts this Rejab. The site, the confirmation email and the programme card say so.
8. **Capacity for Nisa' Al-Fajr editions:** none is shown.
9. **Quran verses (Al-Isra 17:78–79).** The Arabic and English were transcribed from the poster. Please proofread them against a muṣḥaf.
10. ~~Production domain~~ **Resolved:** `sirahacademy.com` (registered at Exabytes, DNS on Cloudflare since 28 Dec 2026) serves the site from the Cloudflare Worker `sirahacademy`, together with `www.sirahacademy.com`. The Vercel project stays as a fallback.
11. **Social media links.** Only the handle @nabihahzakaria11 is shown; please supply the exact profile URLs.
12. **Merchandise:** products, sizes, prices, stock and fulfilment, for when the shop launches.

## Known limitations

- Rate limits and duplicate checks use Apps Script's cache. They hold for hours, not permanently, and are a deterrent rather than a guarantee. The per-edition email check in the sheet is permanent.
- The Journey page is still one large HTML file with its own inline CSS. Inline styles are allowed by the Content-Security-Policy (`style-src 'unsafe-inline'`); scripts are not.
- Google Fonts are loaded from Google's servers.
- The `?now=` URL parameter is a testing aid. It changes what a page shows, never what the server accepts.
