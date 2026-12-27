/** Renders programme cards into #catalogue, filtered by data-kinds (e.g. "programme,journey" or "journey"). */
import { $, now } from '../lib/util.js';
import { PROGRAMMES } from '../data/programmes.js';
import { programmeCard } from '../components/cards.js';
import { nextFor } from '../lib/schedule.js';
import { getPref } from '../lib/prefs.js';

const t = now();
const box = $('#catalogue');
const kinds = (box.dataset.kinds || 'programme,journey').split(',');
const pref = getPref();
const list = PROGRAMMES.filter((p) => kinds.includes(p.kind));
box.innerHTML = list.map((p) => programmeCard(p, {
  headingLevel: 2,
  recommended: !!pref.seeking && (p.seeking || []).includes(pref.seeking),
  next: nextFor(p.id, t)
})).join('');
