/**
 * Site-wide metadata used by tools/sync-partials.mjs to stamp the shared
 * <head>, header and footer into every page. No build step runs on
 * Cloudflare: run `node tools/sync-partials.mjs` locally after editing this
 * file or the partials, and commit the regenerated HTML.
 */

// Public origin used for canonical and Open Graph URLs.
// Change this if the production domain differs, then re-run the sync tool.
export const ORIGIN = 'https://sirahacademy.com';

export const SITE_NAME = 'Sirah Academy';
export const DEFAULT_OG = '/assets/images/branding/og-sirah-academy.jpg';

export const NAV = [
  { href: '/programmes/', label: 'Programmes' },
  { href: '/journeys/', label: 'Journeys' },
  { href: '/shop/', label: 'Shop', soon: true },
  { href: '/about/', label: 'About' },
  { href: '/contact/', label: 'Contact' }
];

// file → metadata. `path` is the public URL.
export const PAGES = [
  { file: 'index.html', path: '/', title: 'Sirah Academy · Learn, Reflect, Experience, Transform',
    description: 'Sirah Academy offers meaningful gatherings, sirah and Quran reflection, sisterhood programmes and purposeful journeys with Ustazah Nabihah Zakaria.' },
  { file: 'programmes/index.html', path: '/programmes/', title: 'Programmes · Sirah Academy',
    description: "Explore Sirah Academy programmes: Sembang Sirah evening circles, Nisa' Al-Fajr free overnight qiyam for young Muslimah, and Journey with Purpose." },
  { file: 'programmes/sembang-sirah/index.html', path: '/programmes/sembang-sirah/', theme: 'theme-sembang',
    title: 'Sembang Sirah · A Journey Back to Allah · Sirah Academy',
    description: 'Three evenings with Ustazah Nabihah Zakaria at Komunal Cafe, Bukit Rimau, Shah Alam: Reclaim Your Heart, Prepare Your Soul, Live Your Ramadan.',
    og: '/assets/images/branding/og-sembang-sirah-2027.jpg' },
  { file: 'programmes/nisa-al-fajr/index.html', path: '/programmes/nisa-al-fajr/', theme: 'theme-naf', fonts: 'naf',
    title: "Nisa' Al-Fajr · Overnight Qiyam & Sirah for Muslimah · Sirah Academy",
    description: "A free night of qiyam, Quran & sisterhood for young Muslimah and university students, with Ustazah Nabihah Zakaria. Nisa' Al-Fajr Campus Edition editions in Malaysia, Egypt and Türkiye.",
    og: '/assets/images/branding/og-nisa-al-fajr.jpg' },
  { file: 'journeys/index.html', path: '/journeys/', title: 'Journeys · Sirah Academy',
    description: 'Umrah and international journeys with Sirah Academy: travel that reconnects the heart with Allah, starting with Journey with Purpose to Egypt, Madinah and Makkah.',
    og: '/assets/images/branding/og-journey-with-purpose.jpg' },
  { file: 'shop/index.html', path: '/shop/', title: 'Shop · New Collection Coming Soon · Sirah Academy',
    description: 'The Sirah Academy collection is coming soon.' },
  { file: 'about/index.html', path: '/about/', title: 'About · Sirah Academy',
    description: 'Sirah Academy creates spaces to learn, reflect, experience and transform: Islamic learning, sirah and Quran reflection, sisterhood and meaningful travel.' },
  { file: 'contact/index.html', path: '/contact/', title: 'Contact · Sirah Academy',
    description: 'Get in touch with Sirah Academy on WhatsApp about Sembang Sirah, Nisa\' Al-Fajr or Journey with Purpose.' },
  { file: '404.html', path: '/404.html', title: 'Page not found · Sirah Academy', description: 'This page could not be found.', noindex: true }
];
