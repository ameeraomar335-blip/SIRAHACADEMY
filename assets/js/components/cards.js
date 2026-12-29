/** Reusable, data-driven UI components. Each returns an HTML string built from escaped data. */
import { esc, timeStatus, localParts, STATUS_LABEL } from '../lib/util.js';

const ICON = {
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0119 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>'
};

export function badge(status, label) {
  return `<span class="badge ${esc(status)}">${esc(label || STATUS_LABEL[status] || status)}</span>`;
}

/**
 * Programme card (home + catalogue): a plain-language answer to "what is this, is it for me,
 * when, where and how much?". Options: `recommended` adds a "Recommended for you" ribbon;
 * `next` = { label, status } shows the next date.
 */
export function programmeCard(p, { headingLevel = 3, recommended = false, next = null } = {}) {
  const h = 'h' + headingLevel;
  const glance = (p.glance || []).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
  return `<article class="p-card ${esc(p.cardClass || '')}${recommended ? ' is-recommended' : ''}" data-programme="${esc(p.id)}">
    <div class="media">
      <img src="${esc(p.image)}" alt="${esc(p.imageAlt)}" loading="lazy" decoding="async" width="640" height="800" style="object-position:${esc(p.imagePosition || '50% 20%')}">
      <span class="cat">${esc(p.category)}</span>
      ${recommended ? '<span class="for-you">✦ Recommended for you</span>' : ''}
    </div>
    <div class="body">
      <${h}>${esc(p.name)}</${h}>
      <p class="plain">${esc(p.plain || p.summary)}</p>
      ${next ? `<p class="next-date">${ICON.cal}<span>${esc(next.label)}</span></p>` : ''}
      <dl class="meta glance">${glance || `<div><dt>When</dt><dd>${esc(p.dateText)}</dd></div><div><dt>Where</dt><dd>${esc(p.location)}</dd></div>`}</dl>
      <div class="actions">
        <a class="btn sm" href="${esc(p.url)}">${esc(p.cta || 'Learn more')}<span class="visually-hidden">: ${esc(p.name)}</span> →</a>
      </div>
    </div>
  </article>`;
}

/** Row in an "upcoming events" list. `e` = { start, programme, title, where, time, url, linkLabel } */
export function eventRow(e) {
  const d = localParts(e.start);
  return `<li class="event">
    <div class="date" aria-hidden="true"><span>${esc(d.mon)}</span><b>${d.day}</b><small>${esc(d.dow)} · ${d.year}</small></div>
    <div>
      <div class="prog">${esc(e.programme)}</div>
      <h3>${esc(e.title)}</h3>
      <div class="where"><span class="visually-hidden">${esc(d.dow)} ${d.day} ${esc(d.mon)} ${d.year}. </span>${esc(e.where)}${e.time ? ' · ' + esc(e.time) : ''}</div>
    </div>
    <div class="go"><a class="text-link" href="${esc(e.url)}">${esc(e.linkLabel || 'Details')}<span class="visually-hidden">: ${esc(e.title)}</span></a></div>
  </li>`;
}

/** Edition status for Nisa' Al-Fajr: combines time status with registration mode. */
export function editionState(ed, t) {
  const ts = timeStatus(ed, t);
  if (ts === 'completed') return { key: 'completed', label: 'Completed', canRegister: false };
  if (ts === 'ongoing') return { key: 'closed', label: 'Registration closed', canRegister: false };
  if (ed.mode === 'register') return { key: 'open', label: 'Registration open', canRegister: true };
  return { key: 'interest', label: ed.placeholder ? 'Dates to be announced' : 'Details to be announced', canRegister: true };
}

const tbc = (v, fallback = 'To be announced') => v ? esc(v) : `<span class="tbc">${fallback}</span>`;

/** Nisa' Al-Fajr edition card. */
export function editionCard(ed, t) {
  const st = editionState(ed, t);
  const action = st.canRegister
    ? `<button type="button" class="btn ${st.key === 'open' ? '' : 'ghost'} sm" data-pick-edition="${esc(ed.id)}">${st.key === 'open' ? 'Join this night' : 'Register interest'}<span class="visually-hidden">: ${esc(ed.country)} ${esc(ed.label)}</span></button>`
    : '';
  const dateLine = ed.dateText ? esc(ed.dateText) + (ed.dateText && !ed.start && !ed.year ? ' <span class="tbc">(year to be confirmed)</span>' : '') : '<span class="tbc">To be announced</span>';
  return `<article class="edition ${st.key === 'completed' ? 'is-past' : ''}" aria-label="${esc(ed.country + ' ' + ed.label)}">
    <div class="ed-no">${esc(ed.country)} · ${esc(ed.label)}</div>
    <h3>${ed.dateText ? esc(ed.dateText) : 'Dates to be announced'}</h3>
    <dl>
      <dt>Date</dt><dd>${dateLine}</dd>
      <dt>Venue</dt><dd>${tbc(ed.venue)}${ed.venue && ed.mapsUrl ? ` · <a href="${esc(ed.mapsUrl)}" target="_blank" rel="noopener">Google Maps</a>` : ''}</dd>
      <dt>Time</dt><dd>${tbc(ed.timeText)}</dd>
    </dl>
    ${badge(st.key, st.label)}
    <div class="actions">${action}</div>
  </article>`;
}

/** Future shop product card. Not used until real products are supplied. */
export function productCard(p) {
  const v = p.variants || {};
  const variants = [v.colours && v.colours.length ? v.colours.join(' · ') : '', v.sizes && v.sizes.length ? 'Sizes ' + v.sizes.join(' / ') : ''].filter(Boolean).join(' — ');
  const avail = { 'in-stock': 'In stock', low: 'Low stock', 'sold-out': 'Sold out', preorder: 'Pre-order' }[p.availability] || '';
  return `<article class="product-card">
    <div class="media">${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.imageAlt || p.name)}" loading="lazy">` : ''}</div>
    <div class="body">
      <h3>${esc(p.name)}</h3>
      ${p.description ? `<p class="muted small">${esc(p.description)}</p>` : ''}
      ${Number.isFinite(p.price) ? `<div class="price">RM${esc(p.price.toFixed(2))}</div>` : ''}
      ${variants ? `<div class="variants">${esc(variants)}</div>` : ''}
      ${avail ? badge(p.availability === 'sold-out' ? 'closed' : 'open', avail) : ''}
    </div>
  </article>`;
}
