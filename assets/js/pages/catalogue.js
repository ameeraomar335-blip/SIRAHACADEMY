/** Renders programme cards into #catalogue, filtered by data-kinds (e.g. "programme,journey" or "journey"). */
import { $ } from '../lib/util.js';
import { PROGRAMMES } from '../data/programmes.js';
import { programmeCard } from '../components/cards.js';

const box = $('#catalogue');
const kinds = (box.dataset.kinds || 'programme,journey').split(',');
const list = PROGRAMMES.filter((p) => kinds.includes(p.kind));
box.innerHTML = list.map((p) => programmeCard(p, { headingLevel: 2 })).join('');
