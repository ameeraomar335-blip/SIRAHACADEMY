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
  name: 'Ustazah Siti Nabihah Zakaria',
  line: 'Stories that touch the heart and stir reflection.',
  handle: '@nabihahzakaria11',
  handleNetworks: 'TikTok · Instagram · Threads',
  // Built from the handle on the posters (@nabihahzakaria11), the same on all three networks.
  links: [
    ['TikTok', 'https://www.tiktok.com/@nabihahzakaria11'],
    ['Instagram', 'https://www.instagram.com/nabihahzakaria11/'],
    ['Threads', 'https://www.threads.net/@nabihahzakaria11']
  ]
};

export const PROGRAMMES = [
  {
    id: 'sembang-sirah',
    name: 'Sembang Sirah',
    title: 'Sirah Academy: A Journey Back to Allah',
    category: 'Learning circle',
    kind: 'programme',
    url: '/programmes/sembang-sirah/',
    image: '/assets/images/programmes/covers/sembang-sirah.svg',
    imageAlt: 'Illustration of a night sirah circle: lanterns, an arched window with a crescent moon, an open book and a glass of tea',
    imagePosition: '50% 50%',
    tagline: 'Reclaim your heart · Prepare your soul · Live your Ramadan',
    summary: 'A three-part night series with Ustazah Siti Nabihah Zakaria: stories of the Prophet ﷺ and the sahabah to prepare the heart for Ramadan.',
    location: 'Komunal Cafe, Bukit Rimau, Shah Alam',
    dateText: 'Dec 2026 – Feb 2027 · 3 nights',
    contact: 'sembang',
    // Plain-language "at a glance" facts (only facts already confirmed on the site).
    plain: 'A night sirah class at a café in Shah Alam: two hours of stories from the life of the Prophet ﷺ to prepare your heart for Ramadan.',
    glance: [
      ['Format', '3 night classes, 8–10 PM'],
      ['Where', 'Komunal Cafe, Bukit Rimau, Shah Alam'],
      ['Group', '30 spots each night'],
      ['Cost', 'RM89 per class · RM159 for Sessions 2 & 3']
    ],
    cta: 'Register for a class',
    seeking: ['learn']
  },
  {
    id: 'nisa-al-fajr',
    name: "Nisa' Al-Fajr",
    title: "Nisa' Al-Fajr · Campus Edition",
    category: 'Quran & qiyam together',
    kind: 'programme',
    url: '/programmes/nisa-al-fajr/',
    image: '/assets/images/programmes/covers/nisa-al-fajr.svg',
    imageAlt: 'Illustration of a night sky turning to dawn over a mosque, with stars and a crescent moon',
    imagePosition: '50% 50%',
    tagline: 'Quran & qiyam with other sisters, Rejab to Ramadan',
    summary: 'Two free ways for Muslimah to get ready for Ramadan together: Tilawah Together (read one juz a day with a group) and Qiyam (overnight qiyam nights, or a wake-up call to pray at home). Online or near you.',
    location: 'Malaysia · Egypt · Türkiye',
    dateText: 'Editions in Malaysia, Egypt and Türkiye',
    contact: 'general',
    cardClass: 'theme-naf-card',
    plain: 'Free, for Muslimah. Pick one or both: read one juz of the Quran a day with a group, or wake up for qiyam with other sisters. Join online from anywhere, or offline near you. Rejab to Ramadan.',
    glance: [
      ['Choose', 'Tilawah Together · Qiyam · or both'],
      ['Who', 'Muslimah · young and young at heart'],
      ['Where', 'Online, or offline near you'],
      ['Cost', 'Free']
    ],
    cta: 'See the two ways to join',
    seeking: ['worship']
  },
  {
    id: 'journey-with-purpose',
    name: 'Journey with Purpose',
    title: 'Journey with Purpose: Egypt, Madinah & Makkah',
    category: 'Umrah & journeys',
    kind: 'journey',
    url: '/journeys/journey-with-purpose/',
    image: '/assets/images/programmes/covers/journey-with-purpose.svg',
    imageAlt: "Illustrated route from the Pyramids of Egypt to the Prophet's Mosque in Madinah and the Kaaba in Makkah",
    imagePosition: '50% 50%',
    tagline: 'An exclusive rehlah with Ustazah Nabihah',
    summary: 'Ten days from Cairo to Madinah and Makkah: a Gift for Gaza mission, sirah on the ground and the first days of Ramadan in the Holy Land.',
    location: 'Cairo · Madinah · Makkah',
    dateText: '1 – 10 February 2027 · 10 days, 9 nights',
    contact: 'journey',
    cardClass: 'theme-journey-card',
    plain: 'A 10-day group umrah that starts in Egypt: Cairo and a Gift for Gaza mission, then Madinah, then Makkah for two umrahs as Ramadan begins.',
    glance: [
      ['Format', 'Group umrah via Egypt · 10 days, 9 nights'],
      ['When', '1 – 10 February 2027'],
      ['Group', 'Only 10 travellers'],
      ['Cost', 'RM14,499 · RM5,000 deposit to book']
    ],
    cta: 'See the journey',
    seeking: ['travel']
  }
];

/* ---------------- Sembang Sirah ---------------- */

export const SEMBANG = {
  venue: 'Komunal Cafe, Bukit Rimau, Shah Alam, Selangor',
  timeText: '8.00 PM – 10.00 PM',
  capacity: 30,
  // Registration is the form on the Sembang Sirah page (backend action 'register_sembang').
  registerUrl: 'https://sirahacademy.com/programmes/sembang-sirah/#register',
  // Pricing after Session 1 (approved by the owner, 27 Dec 2026). The original
  // Package A (RM250 for 3 classes) is retired for new registrations; existing
  // Package A holders keep it. The bundle is hidden automatically once Session 2 starts.
  // Online prices approved by the owner on 28 Dec 2026. Keep in step with SEMBANG_PRICES in apps-script/Code.gs.
  prices: { Physical: { bundle: 159, single: 89 }, Online: { bundle: 129, single: 69 } },
  packages: [
    { id: 'BUNDLE-2', label: '2-session bundle', amount: 'RM159', per: 'Sessions 2 & 3', sessions: ['SS-2', 'SS-3'], until: '2027-01-15T20:00:00+08:00' },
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
  { code: 'EG', name: 'Egypt', slug: 'egypt',
    // Full address (an apartment in Nasr City) is sent by e-mail after registering, never shown on the site.
    venue: 'MYDC Cairo',
    contact: { name: 'Sister Aishah', phone: '+20 150 834 9075', wa: '201508349075' } },
  { code: 'TR', name: 'Türkiye', slug: 'turkiye',
    // Full address is sent by e-mail after registering, never shown on the site.
    venue: 'Triplet Malezya Home (Halkalı)',
    contact: { name: 'Sister Iman', phone: '+90 552 163 29 41', wa: '905521632941' } }
];

export const NAF_EDITIONS = [
  // Malaysia: Edition 1 from the supplied Campus Edition poster.
  { id: 'NAF-MY-1', country: 'Malaysia', label: 'Edition 1', mode: 'register',
    dateText: '31 December 2026 – 1 January 2027',
    start: '2026-12-31T18:00:00+08:00', end: '2027-01-01T10:00:00+08:00',
    venue: 'Masjid Syakirin, KLCC, Kuala Lumpur', timeText: '6.00 PM – 10.00 AM (1 January)' },
  // Year not supplied: set `year`, `start` and `end` once confirmed.
  { id: 'NAF-MY-2', country: 'Malaysia', label: 'Edition 2', mode: 'interest',
    dateText: '13–14 February 2027', year: 2027, start: null, end: null,
    venue: 'MyFundAction Youth Development Centre (MYDC), Menara Hidayah, Level 4, Wangsa Maju, 53300 Kuala Lumpur', mapsUrl: 'https://maps.app.goo.gl/BuSoC48Ka4FUTFg77', timeText: null },
  { id: 'NAF-MY-3', country: 'Malaysia', label: 'Edition 3', mode: 'interest',
    dateText: '20–21 March 2027', year: 2027, start: null, end: null,
    venue: 'MyFundAction Youth Development Centre (MYDC), Menara Hidayah, Level 4, Wangsa Maju, 53300 Kuala Lumpur', mapsUrl: 'https://maps.app.goo.gl/BuSoC48Ka4FUTFg77', timeText: null },
  // Egypt: dates as supplied; time not confirmed. Venue known (full address sent after registering).
  { id: 'NAF-EG-1', country: 'Egypt', label: 'Edition 1', mode: 'interest',
    dateText: '31 December 2026 & 1 January 2027', year: 2026, start: null, end: null, venue: 'MYDC Cairo', timeText: null },
  { id: 'NAF-EG-2', country: 'Egypt', label: 'Edition 2', mode: 'interest',
    dateText: '8 & 9 January 2027', year: 2027, start: null, end: null, venue: 'MYDC Cairo', timeText: null },
  { id: 'NAF-EG-3', country: 'Egypt', label: 'Edition 3', mode: 'interest',
    dateText: '5 & 6 March 2027', year: 2027, start: null, end: null, venue: 'MYDC Cairo', timeText: null },
  // Türkiye: same dates as Egypt; time not confirmed. Venue known (full address sent after registering).
  { id: 'NAF-TR-1', country: 'Türkiye', label: 'Edition 1', mode: 'interest',
    dateText: '31 December 2026 & 1 January 2027', year: 2026, start: null, end: null, venue: 'Triplet Malezya Home (Halkalı)', timeText: null },
  { id: 'NAF-TR-2', country: 'Türkiye', label: 'Edition 2', mode: 'interest',
    dateText: '8 & 9 January 2027', year: 2027, start: null, end: null, venue: 'Triplet Malezya Home (Halkalı)', timeText: null },
  { id: 'NAF-TR-3', country: 'Türkiye', label: 'Edition 3', mode: 'interest',
    dateText: '5 & 6 March 2027', year: 2027, start: null, end: null, venue: 'Triplet Malezya Home (Halkalı)', timeText: null }
];

/** Programmes inside Nisa' Al-Fajr (must match EVENT_TRACKS in apps-script/Code.gs). */
export const NAF_TRACKS = ['Tilawah', 'Qiyam', 'Both'];
export const NAF_JOIN_MODES = ['Online', 'Offline', 'Either'];
/** Country value for anyone outside the listed countries (online, or offline later). */
export const NAF_OTHER_COUNTRY = 'Other';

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
  where: 'Cairo · Madinah · Makkah (departing KLIA)',
  price: 'RM14,499', deposit: 'RM5,000', balanceDue: '10 January 2027', seats: 10,
  route: [
    { place: 'Cairo', days: 'Days 1–4', text: 'Arrive in Egypt, Giza and the Nile, a Gift for Gaza humanitarian day, and Islamic Cairo in the footsteps of Salahuddin and Imam Shafi\'i.' },
    { place: 'Madinah', days: 'Days 5–6', text: 'Salam to the Prophet ﷺ at Masjid an-Nabawi, then Uhud and Quba.' },
    { place: 'Makkah', days: 'Days 7–10', text: 'Your first umrah, the first days of Ramadan in the Holy Land, a second umrah in Ramadan, and the farewell tawaf.' }
  ]
};

/* ---------------- Ramadan ---------------- */

// 1 Ramadan 1448H as stated on the Journey with Purpose page ("expected on 8 Feb 2027,
// subject to moon sighting"). Used only for a friendly countdown, always shown as expected.
export const RAMADAN = { year: '1448H', expected: '2027-02-08T00:00:00+08:00', label: 'around 8 February 2027' };

/* ---------------- Personalisation ("Find your path") ---------------- */

// Answers map to programme `seeking` keys. Stored only on the visitor's device.
export const PATH_OPTIONS = [
  { key: 'learn', label: 'A night class to learn the sirah', hint: 'Shah Alam · 2 hours' },
  { key: 'worship', label: 'Read Quran & pray qiyam with other sisters', hint: 'Online or offline · free' },
  { key: 'travel', label: 'An umrah journey with meaning', hint: 'Egypt, Madinah & Makkah' }
];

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
