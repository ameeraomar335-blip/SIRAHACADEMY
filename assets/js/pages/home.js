import { $, now, timeStatus } from '../lib/util.js';
import { PROGRAMMES, SEMBANG, NAF_EDITIONS, JOURNEY } from '../data/programmes.js';
import { programmeCard, eventRow } from '../components/cards.js';
import { observeReveals } from '../site.js';

/* Links shared before the move (e.g. …vercel.app/#register) pointed at sections of the
   old single-page travel site. Forward those anchors to the Journey page. */
const LEGACY_ANCHORS = ['register', 'journey', 'package', 'mentor', 'why', 'letter'];
const hash = location.hash.slice(1);
if (LEGACY_ANCHORS.includes(hash)) location.replace('/journeys/journey-with-purpose/#' + hash);

/* featured programmes */
$('#featured-programmes').innerHTML = PROGRAMMES.map((p) => programmeCard(p)).join('');

/* upcoming events: only dated items whose end has not passed */
const t = now();
const events = [
  ...SEMBANG.sessions.map((s) => ({ ...s, programme: 'Sembang Sirah', title: `Session ${s.no}: ${s.title}`, where: 'Komunal Cafe, Bukit Rimau, Shah Alam', time: SEMBANG.timeText, url: '/programmes/sembang-sirah/', linkLabel: 'Details' })),
  ...NAF_EDITIONS.filter((e) => e.start).map((e) => ({ ...e, programme: "Nisa' Al-Fajr", title: `${e.country} · ${e.label}`, where: e.venue, time: e.timeText, url: '/programmes/nisa-al-fajr/?country=' + e.country.toLowerCase(), linkLabel: 'Details' })),
  { start: JOURNEY.start, end: JOURNEY.end, programme: 'Journey with Purpose', title: 'Egypt, Madinah & Makkah (10 days)', where: JOURNEY.where, url: '/journeys/journey-with-purpose/', linkLabel: 'View journey' }
].filter((e) => ['upcoming', 'ongoing'].includes(timeStatus(e, t)))
  .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));

$('#upcoming-events').innerHTML = events.length
  ? events.map(eventRow).join('')
  : '<li class="event"><div></div><div><h3>New dates coming soon</h3><div class="where">Follow our programme pages for announcements.</div></div></li>';

observeReveals();
