/**
 * Nisa' Al-Fajr page: two programmes (Tilawah Together, Qiyam), offline qiyam nights
 * by country (accessible tabs), night-flow timeline and one registration form.
 * Nights come from assets/js/data/programmes.js; the backend validates everything again.
 */
import { $, $$, esc, now } from '../lib/util.js';
import { NAF_COUNTRIES, NAF_EDITIONS, NAF_NIGHT_FLOW, NAF_TRACKS, NAF_JOIN_MODES, NAF_OTHER_COUNTRY, CONTACTS } from '../data/programmes.js';
import { editionCard, editionState } from '../components/cards.js';
import { registerEvent, newSubmissionId } from '../api.js';
import { getPref, setPref } from '../lib/prefs.js';

const t = now();
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const tabs = $('#country-tabs'), panel = $('#country-panel');
const editionsFor = (country) => NAF_EDITIONS.filter((e) => e.country === country);
const registrable = (e) => editionState(e, t).canRegister;
const TRACK_NAME = { Tilawah: 'Tilawah Together', Qiyam: 'Qiyam', Both: 'Tilawah Together and Qiyam' };

/* ---------- night flow ---------- */
$('#night-flow').innerHTML = NAF_NIGHT_FLOW.map((step, i) =>
  `<li${/Subuh/.test(step) ? ' class="key"' : ''}><span class="dot" aria-hidden="true">${i + 1}</span><h3>${esc(step)}</h3></li>`).join('');

/* ---------- country tabs (offline qiyam nights) ---------- */
tabs.innerHTML = NAF_COUNTRIES.map((c) => {
  const n = editionsFor(c.name).filter((e) => !e.placeholder).length;
  return `<button type="button" role="tab" id="tab-${c.slug}" aria-controls="country-panel" aria-selected="false" tabindex="-1" data-country="${esc(c.name)}">${esc(c.name)}<span class="count" aria-label="${n} nights">${n || 'TBA'}</span></button>`;
}).join('');
const tabEls = $$('[role="tab"]', tabs);

/** "Questions in Türkiye? WhatsApp Sister Iman" for countries with a local contact. */
function contactLine(country) {
  const c = (NAF_COUNTRIES.find((x) => x.name === country) || {}).contact;
  return c ? `<p class="muted small edition-contact">Questions about ${esc(country)}? WhatsApp ${esc(c.name)} at <a href="https://wa.me/${esc(c.wa)}" target="_blank" rel="noopener">${esc(c.phone)}</a>.</p>` : '';
}

/** Countries whose venue address is private: say it is sent after registering. */
function addressNote(country) {
  const c = NAF_COUNTRIES.find((x) => x.name === country) || {};
  return c.venue ? `<p class="center muted small" style="margin-top:14px">The full address of ${esc(c.venue)} is sent to you after you register.</p>` : '';
}

function renderPanel(country) {
  const list = editionsFor(country);
  const real = list.filter((e) => !e.placeholder);
  if (!real.length) {
    const ph = list.find((e) => e.placeholder);
    panel.innerHTML = `<div class="edition-empty">
      <p class="eyebrow center">${esc(country)}</p>
      <h3>Upcoming ${esc(country)} Editions – Dates to Be Announced</h3>
      <p class="muted">${ph && ph.venue ? `Dates for ${esc(country)} have not been announced yet.` : `Dates and venues for ${esc(country)} have not been announced yet.`}${ph ? ' Register your interest and we will let you know first. You can still join online now.' : ''}</p>
      ${ph && ph.venue ? `<p class="edition-venue"><b>Venue:</b> ${esc(ph.venue)}<br><span class="muted small">The full address is sent to you after you register.</span></p>` : ''}
      ${ph ? `<button type="button" class="btn" data-pick-edition="${esc(ph.id)}">Register interest for ${esc(country)}</button>` : ''}
      ${contactLine(country)}
    </div>`;
    return;
  }
  const incomplete = real.some((e) => !e.start || !e.venue || !e.timeText);
  panel.innerHTML = `<div class="edition-grid">${real.map((e) => editionCard(e, t)).join('')}</div>` +
    (incomplete ? `<p class="center muted small" style="margin-top:18px">Dates are shown as announced. Remaining details (such as ${real.some((e) => !e.venue) ? 'time and venue' : 'time'}) will be announced.</p>` : '') +
    addressNote(country) +
    contactLine(country).replace('class="muted small', 'class="center muted small');
}

function selectCountry(country, { focus = false, updateUrl = true, syncForm = true } = {}) {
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
  if (syncForm && formCountry.value !== country) { formCountry.value = country; refreshForm(); }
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
const otherBox = $('#g-country-other'), editionBox = $('#g-edition'), submitBtn = $('#naf-submit');
formCountry.innerHTML = '<option value="">Choose a country</option>' +
  NAF_COUNTRIES.map((c) => `<option>${esc(c.name)}</option>`).join('') +
  `<option value="${NAF_OTHER_COUNTRY}">Other country</option>`;

const radio = (name) => form.elements[name].value;
const setRadio = (name, v) => { const el = form.querySelector(`input[name="${name}"][value="${v}"]`); if (el) el.checked = true; };
const wantsOfflineQiyam = () => /^(Qiyam|Both)$/.test(radio('track')) && /^(Offline|Either)$/.test(radio('joinMode'));

function editionOptionLabel(e) {
  const st = editionState(e, t);
  const when = e.dateText ? e.dateText + (e.start || e.year ? '' : ' (year TBC)') : 'Dates to be announced';
  const where = e.venue ? ' · ' + e.venue : '';
  return `${e.placeholder ? e.label : when + where}${st.key === 'interest' ? ' · interest only' : ''}`;
}

/** Shows the "Other country" box and the offline-night picker only when they apply. */
function refreshForm(selectedId) {
  const country = formCountry.value;
  otherBox.hidden = country !== NAF_OTHER_COUNTRY;
  const list = editionsFor(country).filter(registrable);
  const show = wantsOfflineQiyam() && list.length > 0;
  const keep = selectedId !== undefined ? selectedId : formEdition.value;
  editionBox.hidden = !show;
  formEdition.innerHTML = '<option value="">No specific night yet, keep me updated</option>' +
    list.map((e) => `<option value="${esc(e.id)}">${esc(editionOptionLabel(e))}</option>`).join('');
  formEdition.value = show && list.some((e) => e.id === keep) ? keep : '';
  updateSummary();
}

function updateSummary() {
  const e = !editionBox.hidden && NAF_EDITIONS.find((x) => x.id === formEdition.value);
  if (!e) {
    summary.hidden = true;
    submitBtn.textContent = "Join Nisa' Al-Fajr";
    return;
  }
  const st = editionState(e, t);
  const bits = [e.dateText || 'Dates to be announced', e.venue, e.timeText].filter(Boolean).map(esc).join(' · ');
  summary.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.5"/></svg><p><b>Qiyam night · ${esc(e.country)} · ${esc(e.label)}</b><br>${bits}<br>${st.key === 'open'
    ? 'You are registering for this night. Our team will contact you to confirm your place.'
    : 'Details are not final yet, so this registers your <b>interest</b> in this night. It is not a confirmed place.'}</p>`;
  summary.hidden = false;
  submitBtn.textContent = st.key === 'open' ? 'Join & register for this night' : 'Join & register interest';
}

formCountry.addEventListener('change', () => {
  refreshForm();
  if (NAF_COUNTRIES.some((c) => c.name === formCountry.value)) selectCountry(formCountry.value, { syncForm: false });
});
formEdition.addEventListener('change', updateSummary);
form.addEventListener('change', (e) => { if (e.target.name === 'track' || e.target.name === 'joinMode') refreshForm(); });

function goToForm(focusSel) {
  $('#register').scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
  setTimeout(() => $(focusSel).focus({ preventScroll: true }), 450);
}

document.addEventListener('click', (e) => {
  /* "Join Tilawah Together" / "Join Qiyam" / "I want both" */
  const tb = e.target.closest('[data-pick-track]');
  if (tb) {
    setRadio('track', tb.dataset.pickTrack);
    refreshForm();
    goToForm(form.elements.joinMode.value ? '#f-country' : 'input[name="joinMode"]');
    return;
  }
  /* "Join this night" / "Register interest" on a qiyam night card pre-fills the form */
  const b = e.target.closest('[data-pick-edition]'); if (!b) return;
  const ed = NAF_EDITIONS.find((x) => x.id === b.dataset.pickEdition); if (!ed) return;
  const tr = radio('track');
  setRadio('track', tr === 'Tilawah' ? 'Both' : tr || 'Qiyam');
  if (!wantsOfflineQiyam()) setRadio('joinMode', 'Offline');
  formCountry.value = ed.country;
  refreshForm(ed.id);
  goToForm('#f-city');
});

/* validation (mirrors the server rules; the server is authoritative) */
const RULES = [
  ['track', () => NAF_TRACKS.includes(radio('track')), $('#g-track')],
  ['joinMode', () => NAF_JOIN_MODES.includes(radio('joinMode')), $('#g-mode')],
  ['country', (v) => v === NAF_OTHER_COUNTRY || NAF_COUNTRIES.some((c) => c.name === v)],
  ['countryOther', (v) => formCountry.value !== NAF_OTHER_COUNTRY || (v.trim().length >= 2 && v.trim().length <= 60)],
  ['city', (v) => v.trim().length >= 2 && v.trim().length <= 80],
  ['editionId', (v) => !v || (wantsOfflineQiyam() && NAF_EDITIONS.some((e) => e.id === v && e.country === formCountry.value && registrable(e)))],
  ['fullName', (v) => v.trim().length >= 2 && v.trim().length <= 100],
  ['email', (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) && v.length <= 120],
  ['phone', (v) => { const d = v.replace(/\D/g, ''); return d.length >= 8 && d.length <= 15 && /^[+\d][\d\s()-]*$/.test(v.trim()); }],
  ['consent', (v, el) => el.checked]
];
function validate() {
  let first = null;
  RULES.forEach(([name, ok, group]) => {
    const els = group ? $$('input', group) : [form.elements[name]];
    const f = group || els[0].closest('.field');
    const good = ok(group ? '' : els[0].value, els[0]);
    f.classList.toggle('invalid', !good);
    const err = $('.error', f); if (err) err.id ||= 'err-' + name;
    els.forEach((el) => {
      el.setAttribute('aria-invalid', String(!good));
      good ? el.removeAttribute('aria-errormessage') : el.setAttribute('aria-errormessage', err.id);
    });
    if (!good && !first) first = els[0];
  });
  if (first) first.focus();
  return !first;
}
const clearInvalid = (e) => {
  const f = e.target.closest('.field');
  if (f && f.classList.contains('invalid')) { f.classList.remove('invalid'); $$('[aria-invalid]', f).forEach((el) => el.removeAttribute('aria-invalid')); }
};
form.addEventListener('input', clearInvalid);
form.addEventListener('change', clearInvalid);

let submissionId = newSubmissionId(), busy = false;
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (busy) return;
  const errBox = $('#form-error'); errBox.hidden = true;
  if (!validate()) return;
  busy = true;
  const label = submitBtn.textContent;
  submitBtn.disabled = true; submitBtn.innerHTML = '<span class="spinner" aria-hidden="true"></span> Sending…';
  const other = formCountry.value === NAF_OTHER_COUNTRY;
  const fields = {
    track: radio('track'),
    joinMode: radio('joinMode'),
    country: formCountry.value,
    countryOther: other ? form.elements.countryOther.value.trim() : '',
    city: form.elements.city.value.trim(),
    editionId: editionBox.hidden ? '' : formEdition.value,
    fullName: form.elements.fullName.value.trim(),
    email: form.elements.email.value.trim(),
    phone: form.elements.phone.value.trim(),
    consent: form.elements.consent.checked,
    website: form.elements.website.value
  };
  try {
    const r = await registerEvent(fields, submissionId);
    const ed = NAF_EDITIONS.find((x) => x.id === fields.editionId);
    const what = TRACK_NAME[fields.track];
    const type = r.type || (ed ? (editionState(ed, t).key === 'open' ? 'Registration' : 'Interest') : 'Sign-up');
    $('#success-title').textContent = r.duplicate ? 'You have already joined' : "You're in, alhamdulillah";
    $('#success-text').textContent = r.duplicate
      ? 'We already have your details for this choice, so we have not created a second one.'
      : type === 'Registration'
        ? `Thank you, ${fields.fullName}. We will contact you on WhatsApp to confirm your place at the qiyam night, and add you to your ${what} group.`
        : type === 'Interest'
          ? `Thank you, ${fields.fullName}. We will add you to your ${what} group on WhatsApp, and let you know when that qiyam night is confirmed. Your place at the night is not confirmed yet.`
          : `Thank you, ${fields.fullName}. We will message you on WhatsApp and add you to a ${what} group (${fields.joinMode.toLowerCase()}).`;
    $('#success-ref').textContent = 'Reference: ' + r.ref;
    $('.form-success .fine').hidden = !r.emailed;
    const where = other ? fields.countryOther : fields.country;
    const msg = `Assalamualaikum Ameera, I've just joined Nisa' Al-Fajr (${what}, ${fields.joinMode}, ${fields.city}, ${where}). My reference is ${r.ref}.`;
    $('#success-wa').href = 'https://wa.me/' + CONTACTS.general.wa + '?text=' + encodeURIComponent(msg);
    form.hidden = true;
    const ok = $('#naf-success'); ok.hidden = false; ok.focus();
  } catch (err) {
    // Backup: if the form cannot be saved, the visitor sends the same details on WhatsApp in one tap.
    const ed = NAF_EDITIONS.find((x) => x.id === fields.editionId);
    const backup = [
      "Assalamualaikum Ameera, the Nisa' Al-Fajr form did not go through, so here are my details:",
      'Name: ' + fields.fullName,
      'Email: ' + fields.email,
      'WhatsApp: ' + fields.phone,
      'Programme: ' + TRACK_NAME[fields.track] + ' (' + fields.joinMode + ')',
      'Location: ' + fields.city + ', ' + (other ? fields.countryOther : fields.country),
      ed ? 'Qiyam night: ' + ed.country + ' ' + ed.label + ' · ' + (ed.dateText || 'dates to be announced') : ''
    ].filter(Boolean).join('\n');
    errBox.innerHTML = `<p>${esc(err.message || 'Something went wrong.')} Your details are still here, so you can try again.</p>
      <p>Or send the same details to Ameera on WhatsApp in one tap, and we will register you:</p>
      <a class="btn sm wa-backup" href="https://wa.me/${CONTACTS.general.wa}?text=${encodeURIComponent(backup)}" target="_blank" rel="noopener">Send my details on WhatsApp</a>`;
    errBox.hidden = false;
    errBox.focus?.();
  } finally {
    busy = false; submitBtn.disabled = false; submitBtn.textContent = label;
  }
});

/* ---------- initial state (deep links: ?country=egypt, ?track=qiyam) ---------- */
const params = new URLSearchParams(location.search);
const q = (params.get('country') || '').toLowerCase();
const saved = getPref().country; // the country picked on an earlier visit (this device only)
const initial = NAF_COUNTRIES.find((c) => c.slug === q || c.name.toLowerCase() === q)
  || NAF_COUNTRIES.find((c) => c.name === saved) || NAF_COUNTRIES[0];
const qt = NAF_TRACKS.find((x) => x.toLowerCase() === (params.get('track') || '').toLowerCase());
if (qt) setRadio('track', qt);
formCountry.value = initial.name;
refreshForm();
selectCountry(initial.name, { updateUrl: false, syncForm: false });
