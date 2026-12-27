/**
 * Sirah Academy · programme catalogue (single source of truth for the website)
 * ---------------------------------------------------------------------------
 * Add or change programmes, sessions and event editions HERE. Every page
 * (home, catalogue, programme pages) renders from this file.
 *
 * Rules
 *  - Never invent dates, years, venues, times, prices or capacity. Unknown
 *    values stay `null` and the UI shows "to be announced".
 *  - `start` / `end` are full ISO date-times with the local UTC offset and are
 *    only filled in when the date AND year are confirmed. Status (upcoming /
 *    completed) is computed from them automatically.
 *  - Nisa' Al-Fajr editions are ALSO validated by the backend
 *    (apps-script/Code.gs → EVENT_EDITIONS). Keep the `id`, `country` and
 *    `mode` values identical in both files. `node tests/check-site.mjs` fails if
 *    they drift apart.
 */

// One official Sirah Academy WhatsApp number for every programme (confirmed by the owner).
const OFFICIAL = { name: 'Ameera', display: '+60 11-4955 7037', wa: '601149557037' };
export const CONTACTS = { official: OFFICIAL, sembang: OFFICIAL, journey: OFFICIAL, general: OFFICIAL };

export const SPEAKER = {
  name: 'Ustazah Nabihah Zakaria',
  line: 'Stories that touch the heart and stir reflection.',
  handle: '@nabihahzakaria11',
  handleNetworks: 'TikTok · Instagram · Threads'
};

export const PROGRAMMES = [
  {
    id: 'sembang-sirah',
    name: 'Sembang Sirah',
    title: 'Sirah Academy: A Journey Back to Allah',
    category: 'Learning circle',
    kind: 'programme',
    url: '/programmes/sembang-sirah/',
    image: '/assets/images/programmes/sembang-sirah-sessions-640.webp',
    imageAlt: 'Sembang Sirah poster: Reclaim Your Heart, Prepare Your Soul, Live Your Ramadan, with Ustazah Nabihah Zakaria',
    imagePosition: '50% 22%',
    tagline: 'Reclaim your heart · Prepare your soul · Live your Ramadan',
    summary: 'A three-part evening series with Ustazah Nabihah Zakaria: stories of the Prophet ﷺ and the sahabah to prepare the heart for Ramadan.',
    location: 'Komunal Cafe, Bukit Rimau, Shah Alam',
    dateText: 'Dec 2026 – Feb 2027 · 3 evenings',
    contact: 'sembang'
  },
  {
    id: 'nisa-al-fajr',
    name: "Nisa' Al-Fajr",
    title: "Nisa' Al-Fajr · Campus Edition",
    category: 'Overnight programme',
    kind: 'programme',
    url: '/programmes/nisa-al-fajr/',
    image: '/assets/images/programmes/nisa-al-fajr-poster-640.webp',
    imageAlt: "Nisa' Al-Fajr Campus Edition poster: overnight qiyam and sirah programme for Muslimah, featuring Ustazah Nabihah Zakaria",
    imagePosition: '50% 24%',
    tagline: 'A night of worship, reflection & sisterhood',
    summary: 'An overnight qiyam & sirah programme for Muslimah: iftar, tilawah, sirah circles and tahajjud together until Subuh.',
    location: 'Malaysia · Egypt · Türkiye',
    dateText: 'Editions in Malaysia and Egypt; Türkiye to be announced',
    contact: 'general',
    cardClass: 'theme-naf-card'
  },
  {
    id: 'journey-with-purpose',
    name: 'Journey with Purpose',
    title: 'Journey with Purpose: Egypt, Madinah & Makkah',
    category: 'Umrah & journeys',
    kind: 'journey',
    url: '/journeys/journey-with-purpose/',
    image: '/assets/images/journey/hero-panorama.webp',
    imageAlt: "Panorama of Egypt, the Prophet's Mosque and the Kaaba",
    imagePosition: '50% 70%',
    tagline: 'An exclusive rehlah with Ustazah Nabihah',
    summary: 'Ten days from Cairo to Madinah and Makkah: a Gift for Gaza mission, sirah on the ground and the first days of Ramadan in the Holy Land.',
    location: 'Cairo · Madinah · Makkah',
    dateText: '1 – 10 February 2027 · 10 days, 9 nights',
    contact: 'journey',
    cardClass: 'theme-journey-card'
  }
];

/* ---------------- Sembang Sirah ---------------- */

export const SEMBANG = {
  venue: 'Komunal Cafe, Bukit Rimau, Shah Alam, Selangor',
  timeText: '8.00 PM – 10.00 PM',
  capacity: 30,
  registerUrl: 'https://forms.gle/XuXbqG1nJVrQUdcG6',
  // Pricing after Session 1 (approved by the owner, 27 Dec 2026). The original
  // Package A (RM250 for 3 classes) is retired for new registrations; existing
  // Package A holders keep it. The bundle is hidden automatically once Session 2 starts.
  packages: [
    { id: 'BUNDLE-2', label: '2-session bundle', amount: 'RM159', per: 'Sessions 2 & 3', until: '2027-01-15T20:00:00+08:00' },
    { id: 'SINGLE', label: 'Single class', amount: 'RM89', per: 'Per class' }
  ],
  sessions: [
    { id: 'SS-1', no: 1, dateText: '4 December 2026', weekday: 'Friday', title: 'Reclaim Your Heart', theme: 'Before You Return',
      start: '2026-12-04T20:00:00+08:00', end: '2026-12-04T22:00:00+08:00', status: 'completed' },
    { id: 'SS-2', no: 2, dateText: '15 January 2027', weekday: 'Friday', title: 'Prepare Your Soul', theme: 'The Ramadan Reset',
      start: '2027-01-15T20:00:00+08:00', end: '2027-01-15T22:00:00+08:00' },
    { id: 'SS-3', no: 3, dateText: '13 February 2027', weekday: 'Saturday', title: 'Live Your Ramadan', theme: 'Beyond Yourself',
      start: '2027-02-13T20:00:00+08:00', end: '2027-02-13T22:00:00+08:00' }
  ]
};

/* ---------------- Nisa' Al-Fajr ---------------- */

/**
 * mode:
 *   'register' → date, year, venue and time confirmed; visitors register
 *                (not a confirmed booking: no pricing or payment has been set yet).
 *   'interest' → details incomplete; visitors register interest only.
 */
export const NAF_COUNTRIES = [
  { code: 'MY', name: 'Malaysia', slug: 'malaysia' },
  { code: 'EG', name: 'Egypt', slug: 'egypt' },
  { code: 'TR', name: 'Türkiye', slug: 'turkiye' }
];

export const NAF_EDITIONS = [
  // Malaysia: Edition 1 from the supplied Campus Edition poster.
  { id: 'NAF-MY-1', country: 'Malaysia', label: 'Edition 1', mode: 'register',
    dateText: '31 December 2026 – 1 January 2027',
    start: '2026-12-31T18:00:00+08:00', end: '2027-01-01T10:00:00+08:00',
    venue: 'Masjid Syakirin, KLCC, Kuala Lumpur', timeText: '6.00 PM – 10.00 AM (1 January)' },
  // Year not supplied: set `year`, `start` and `end` once confirmed.
  { id: 'NAF-MY-2', country: 'Malaysia', label: 'Edition 2', mode: 'interest',
    dateText: '13–14 February', year: null, start: null, end: null,
    venue: 'MyDC, Wangsa Maju', timeText: null },
  { id: 'NAF-MY-3', country: 'Malaysia', label: 'Edition 3', mode: 'interest',
    dateText: '20–21 March', year: null, start: null, end: null,
    venue: 'MyDC, Wangsa Maju', timeText: null },
  // Egypt: dates as supplied; year, venue and time not confirmed.
  { id: 'NAF-EG-1', country: 'Egypt', label: 'Edition 1', mode: 'interest',
    dateText: '31 December & 1 January', year: null, start: null, end: null, venue: null, timeText: null },
  { id: 'NAF-EG-2', country: 'Egypt', label: 'Edition 2', mode: 'interest',
    dateText: '8 January & 9 January', year: null, start: null, end: null, venue: null, timeText: null },
  { id: 'NAF-EG-3', country: 'Egypt', label: 'Edition 3', mode: 'interest',
    dateText: '5 March & 6 March', year: null, start: null, end: null, venue: null, timeText: null },
  // Türkiye: no dates or venues supplied. Interest list only.
  { id: 'NAF-TR-TBA', country: 'Türkiye', label: 'Upcoming Türkiye editions', mode: 'interest', placeholder: true,
    dateText: null, year: null, start: null, end: null, venue: null, timeText: null }
];

export const NAF_NIGHT_FLOW = [
  'Iftar Together',
  'Maghrib Prayer',
  'Tilawah Quran Session',
  'Isha Prayer',
  'Sirah Circle 1.0',
  'Tahajjud Together',
  'Subuh Prayer & Al-Mathurat',
  'Sirah Circle 2.0'
];

/* ---------------- Journey with Purpose ---------------- */

export const JOURNEY = {
  start: '2027-02-01T00:00:00+08:00',
  end: '2027-02-10T23:59:00+08:00',
  regClose: '2027-01-09T23:59:59+08:00',
  dateText: '1 – 10 February 2027',
  where: 'Cairo · Madinah · Makkah (departing KLIA)'
};

/* ---------------- Merchandise (scaffold only) ---------------- */

// Planned categories only. No products, prices, stock or images have been
// supplied, so PRODUCTS stays empty and the shop shows "Coming Soon".
export const MERCH_CATEGORIES = ['Palestine Collection', 'Hoodies', 'Apparel', 'Learning Materials', 'Accessories'];

/**
 * Product shape for the future store (see assets/js/components/cards.js → productCard):
 * { id, name, category, description, image, imageAlt, price (number, MYR),
 *   variants: { colours: [], sizes: [] }, availability: 'in-stock'|'low'|'sold-out'|'preorder', details: [] }
 */
export const PRODUCTS = [];
