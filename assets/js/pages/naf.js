/**
 * Nisa' Al-Fajr page: country selector (accessible tabs), edition cards,
 * night-flow timeline and the lightweight registration form.
 * All editions come from assets/js/data/programmes.js; the backend validates them again.
 */
import { $, $$, esc, now } from '../lib/util.js';
import { NAF_COUNTRIES, NAF_EDITIONS, NAF_NIGHT_FLOW, CONTACTS } from '../data/programmes.js';
import { editionCard, editionState } from '../components/cards.js';
import { registerEvent, newSubmissionId } from '../api.js';
import { getPref, setPref } from '../lib/prefs.js';

const t = now();
const tabs = $('#country-tabs'), panel = $('#country-panel');
const editionsFor = (country) => NAF_EDITIONS.filter((e) => e.country === country);
const registrable = (e) => editionState(e, t).canRegister;

/* ---------- night flow ---------- */
$('#night-flow').innerHTML = NAF_NIGHT_FLOW.map((step, i) =>
  `<li${/Subuh/.test(step) ? ' class="key"' : ''}><span class="dot" aria-hidden="true">${i + 1}</span><h3>${esc(step)}</h3></li>`).join('');

/* ---------- country tabs ---------- */
tabs.innerHTML = NAF_COUNTRIES.map((c) => {
  const n = editionsFor(c.name).filter((e) => !e.placeholder).length;
  return `<button type="button" role="tab" id="tab-${c.slug}" aria-controls="country-panel" aria-selected="false" tabindex="-1" data-country="${esc(c.name)}">${esc(c.name)}<span class="count" aria-label="${n} editions">${n || 'TBA'}</span></button>`;
}).join('');
const tabEls = $$('[role="tab"]', tabs);

function renderPanel(country) {
  const list = editionsFor(country);
  const real = list.filter((e) => !e.placeholder);
  if (!real.length) {
    const ph = list.find((e) => e.placeholder);
    panel.innerHTML = `<div class="edition-empty">
      <p class="eyebrow center">${esc(country)}</p>
      <h3>Upcoming ${esc(country)} Editions – Dates to Be Announced</h3>
      <p class="muted">Dates and venues for ${esc(country)} have not been announced yet.${ph ? ' Register your interest and we will let you know first.' : ''}</p>
      ${ph ? `<button type="button" class="btn" data-pick-edition="${esc(ph.id)}">Register interest for ${esc(country)}</button>` : ''}
    </div>`;
    return;
  }
  const incomplete = real.some((e) => !e.start || !e.venue || !e.timeText);
  panel.innerHTML = `<div class="edition-grid">${real.map((e) => editionCard(e, t)).join('')}</div>` +
    (incomplete ? `<p class="center muted small" style="margin-top:18px">Dates are shown as announced. Remaining details (year, venue and time) will be announced.</p>` : '');
}

function selectCountry(country, { focus = false, updateUrl = true } = {}) {
  tabEls.forEach((b) => {
    const on = b.dataset.country === country;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
    if (on) { panel.setAttribute('aria-labelledby', b.id); if (focus) b.focus(); }
  });
  renderPanel(country);
  if (updateUrl) {
    const c = NAF_COUNTRIES.find((x) => x.name === country);
    const u = new URL(location.href); u.searchParams.set('country', c.slug);
    history.replaceState(null, '', u.pathname + u.search + u.hash);
  }
  if (formCountry.value !== country) { formCountry.value = country; fillEditions(country); }
}

// A country the visitor picks is remembered on this device, so the page opens on it next time.
tabs.addEventListener('click', (e) => { const b = e.target.closest('[role="tab"]'); if (b) { selectCountry(b.dataset.country); setPref({ country: b.dataset.country }); } });
tabs.addEventListener('keydown', (e) => {
  const i = tabEls.indexOf(document.activeElement); if (i < 0) return;
  let j = null;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % tabEls.length;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + tabEls.length) % tabEls.length;
  if (e.key === 'Home') j = 0;
  if (e.key === 'End') j = tabEls.length - 1;
  if (j !== null) { e.preventDefault(); selectCountry(tabEls[j].dataset.country, { focus: true }); }
});

/* ---------- form ---------- */
const form = $('#naf-form'), formCountry = $('#f-country'), formEdition = $('#f-edition'), summary = $('#edition-summary');
formCountry.innerHTML = '<option value="">Choose a country</option>' + NAF_COUNTRIES.map((c) => `<option>${esc(c.name)}</option>`).join('');

function editionOptionLabel(e) {
  const st = editionState(e, t);
  const when = e.dateText ? e.dateText + (e.start ? '' : ' (year TBC)') : 'Dates to be announced';
  return `${e.placeholder ? e.label : e.label + ' · ' + when}${st.key === 'interest' ? ' · interest' : ''}`;
}
function fillEditions(country, selectedId) {
  const list = country ? editionsFor(country).filter(registrable) : [];
  formEdition.innerHTML = list.length
    ? (list.length > 1 ? '<option value="">Choose an edition</option>' : '') + list.map((e) => `<option value="${esc(e.id)}">${esc(editionOptionLabel(e))}</option>`).join('')
    : `<option value="">${country ? 'No editions open for registration' : 'Choose a country first'}</option>`;
  if (selectedId) formEdition.value = selectedId;
  updateSummary();
}
function updateSummary() {
  const e = NAF_EDITIONS.find((x) => x.id === formEdition.value);
  if (!e) { summary.hidden = true; return; }
  const st = editionState(e, t);
  const bits = [e.dateText || 'Dates to be announced', e.venue, e.timeText].filter(Boolean).map(esc).join(' · ');
  summary.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.5"/></svg><p><b>${esc(e.country)} · ${esc(e.label)}</b><br>${bits}<br>${st.key === 'open'
    ? 'Submitting registers you for this edition. Our team will contact you to confirm your place.'
    : 'Details are not final yet, so this registers your <b>interest</b>. It is not a confirmed booking.'}</p>`;
  summary.hidden = false;
  $('#naf-submit').textContent = st.key === 'open' ? 'Submit registration' : 'Register my interest';
}
formCountry.addEventListener('change', () => { fillEditions(formCountry.value); if (formCountry.value) selectCountry(formCountry.value); });
formEdition.addEventListener('change', updateSummary);

/* "Register for this edition" buttons on cards pre-fill the form */
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-pick-edition]'); if (!b) return;
  const ed = NAF_EDITIONS.find((x) => x.id === b.dataset.pickEdition); if (!ed) return;
  formCountry.value = ed.country; fillEditions(ed.country, ed.id);
  $('#register').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  setTimeout(() => $('#f-name').focus({ preventScroll: true }), 450);
});

/* validation (mirrors the server rules; the server is authoritative) */
const RULES = {
  country: (v) => NAF_COUNTRIES.some((c) => c.name === v),
  editionId: (v) => NAF_EDITIONS.some((e) => e.id === v && e.country === formCountry.value && registrable(e)),
  fullName: (v) => v.trim().length >= 2 && v.trim().length <= 100,
  email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) && v.length <= 120,
  phone: (v) => { const d = v.replace(/\D/g, ''); return d.length >= 8 && d.length <= 15 && /^[+\d][\d\s()-]*$/.test(v.trim()); },
  consent: (v, el) => el.checked
};
function validate() {
  let first = null;
  Object.entries(RULES).forEach(([name, ok]) => {
    const el = form.elements[name]; const f = el.closest('.field');
    const good = ok(el.value, el);
    f.classList.toggle('invalid', !good);
    el.setAttribute('aria-invalid', String(!good));
    const err = $('.error', f); if (err) { err.id ||= 'err-' + name; good ? el.removeAttribute('aria-errormessage') : el.setAttribute('aria-errormessage', err.id); }
    if (!good && !first) first = el;
  });
  if (first) first.focus();
  return !first;
}
form.addEventListener('input', (e) => { const f = e.target.closest('.field'); if (f && f.classList.contains('invalid')) { f.classList.remove('invalid'); e.target.removeAttribute('aria-invalid'); } });

let submissionId = newSubmissionId(), busy = false;
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (busy) return;
  const errBox = $('#form-error'); errBox.hidden = true;
  if (!validate()) return;
  busy = true;
  const btn = $('#naf-submit'), label = btn.textContent;
  btn.disabled = true; btn.innerHTML = '<span class="spinner" aria-hidden="true"></span> Sending…';
  const fields = {
    fullName: form.elements.fullName.value.trim(),
    email: form.elements.email.value.trim(),
    phone: form.elements.phone.value.trim(),
    country: formCountry.value,
    editionId: formEdition.value,
    participants: Number(form.elements.participants.value),
    consent: form.elements.consent.checked,
    website: form.elements.website.value
  };
  try {
    const r = await registerEvent(fields, submissionId);
    const ed = NAF_EDITIONS.find((x) => x.id === fields.editionId);
    const interest = r.type === 'Interest' || (ed && editionState(ed, t).key !== 'open');
    $('#success-title').textContent = r.duplicate ? 'You are already registered' : interest ? 'Interest registered' : 'Registration received';
    $('#success-text').textContent = r.duplicate
      ? 'We already have your registration for this edition, so we have not created a second one.'
      : interest
        ? `Thank you, ${fields.fullName}. We will contact you on WhatsApp when the ${fields.country} details are confirmed. This is not a confirmed booking.`
        : `Thank you, ${fields.fullName}. Our team will contact you on WhatsApp to confirm your place.`;
    $('#success-ref').textContent = 'Reference: ' + r.ref;
    $('.form-success .fine').hidden = !r.emailed;
    const msg = `Assalamualaikum Ameera, I've just registered for Nisa' Al-Fajr (${fields.country}, ${ed ? ed.label : fields.editionId}). My reference is ${r.ref}.`;
    $('#success-wa').href = 'https://wa.me/' + CONTACTS.general.wa + '?text=' + encodeURIComponent(msg);
    form.hidden = true;
    const ok = $('#naf-success'); ok.hidden = false; ok.focus();
  } catch (err) {
    errBox.innerHTML = `${esc(err.message || 'Something went wrong.')} Your details are still here. Please try again, or <a href="https://wa.me/${CONTACTS.general.wa}" target="_blank" rel="noopener">WhatsApp Ameera</a>.`;
    errBox.hidden = false;
    errBox.focus?.();
  } finally {
    busy = false; btn.disabled = false; btn.textContent = label;
  }
});

/* ---------- initial state (deep link: ?country=egypt) ---------- */
const q = (new URLSearchParams(location.search).get('country') || '').toLowerCase();
const saved = getPref().country; // the country picked on an earlier visit (this device only)
const initial = NAF_COUNTRIES.find((c) => c.slug === q || c.name.toLowerCase() === q)
  || NAF_COUNTRIES.find((c) => c.name === saved) || NAF_COUNTRIES[0];
formCountry.value = initial.name; fillEditions(initial.name);
selectCountry(initial.name, { updateUrl: false });
