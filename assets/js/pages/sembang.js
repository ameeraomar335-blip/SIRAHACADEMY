import { $, $$, esc, now, timeStatus } from '../lib/util.js';
import { SEMBANG, CONTACTS } from '../data/programmes.js';
import { registerSembang, newSubmissionId } from '../api.js';

/** Google Calendar "add event" link (no account data leaves this page until the visitor clicks). */
const gcal = (s) => {
  const z = (iso) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const q = new URLSearchParams({ action: 'TEMPLATE', text: `Sembang Sirah · Session ${s.no}: ${s.title}`,
    dates: z(s.start) + '/' + z(s.end), location: SEMBANG.venue,
    details: 'Sembang Sirah with Ustazah Siti Nabihah Zakaria. https://sirahacademy.com/programmes/sembang-sirah/' });
  return 'https://calendar.google.com/calendar/render?' + q.toString();
};
import { badge } from '../components/cards.js';

const t = now();
$('#session-list').innerHTML = SEMBANG.sessions.map((s) => {
  const st = timeStatus(s, t); // 'completed' | 'ongoing' | 'upcoming'
  const label = st === 'completed' ? 'Completed' : st === 'ongoing' ? 'Happening now' : 'Upcoming';
  return `<article class="session ${st === 'completed' ? 'is-completed' : ''}">
    <div class="no">Session ${s.no}</div>
    <div class="when">${esc(s.dateText)} · ${esc(s.weekday)}</div>
    <h3>${esc(s.title)}</h3>
    <div class="theme">${esc(s.theme)}</div>
    ${badge(st, label)}
    ${st === 'upcoming' ? `<a class="text-link small cal" href="${esc(gcal(s))}" target="_blank" rel="noopener">Add to Google Calendar<span class="visually-hidden">: Session ${s.no} (new tab)</span></a>` : ''}
  </article>`;
}).join('');

/* Anything with data-until (the 2-session bundle and its mention in the FAQ) disappears once that time has passed. */
document.querySelectorAll('[data-until]').forEach((el) => {
  if (t >= Date.parse(el.dataset.until)) el.remove();
});
const remaining = SEMBANG.sessions.filter((s) => timeStatus(s, t) !== 'completed');
if (remaining.length === 1) {
  const n = $('#session1-notice p');
  if (n) n.innerHTML = `<b>One session left: ${esc(remaining[0].title)}, ${esc(remaining[0].dateText)}.</b> Registration is per class (RM89 at the café, RM69 online).`;
}

/* Once every session has passed, say so instead of inviting registrations. */
if (SEMBANG.sessions.every((s) => timeStatus(s, t) === 'completed')) {
  const n = $('#session1-notice p');
  if (n) n.innerHTML = '<b>This series has ended.</b> Thank you to everyone who joined. Follow Sirah Academy for the next series.';
}

/* ---------- registration form ---------- */
const form = $('#sem-form');
const open = SEMBANG.sessions.filter((s) => timeStatus(s, t) === 'upcoming');
if (form && !open.length) {
  $('#sem-form-card').innerHTML = '<p class="notice">Registration has closed: every session in this series has started or ended.</p>';
} else if (form) {
  const bundle = SEMBANG.packages.find((p) => p.id === 'BUNDLE-2');
  const bundleOpen = bundle && t < Date.parse(bundle.until) && bundle.sessions.every((id) => open.some((s) => s.id === id));
  const rm = (n) => 'RM' + n;
  const mode = () => form.elements.joinMode.value;
  const pkg = () => (form.elements.package ? form.elements.package.value : '') || '';
  const picked = () => $$('input[name="session"]:checked', form).map((i) => i.value);
  const sessionsBox = $('#g-sem-sessions');

  function renderPackages() {
    const pr = SEMBANG.prices[mode()] || SEMBANG.prices.Physical;
    const keep = pkg();
    const cards = [];
    if (bundleOpen) cards.push(['BUNDLE-2', '2-session bundle', `Sessions 2 &amp; 3 · ${rm(pr.bundle)}`]);
    cards.push(['SINGLE', 'Single class', `Choose your sessions · ${rm(pr.single)} each`]);
    $('#sem-packages').innerHTML = cards.map(([v, b, sm]) =>
      `<label class="opt-card"><input type="radio" name="package" value="${v}"${keep === v || cards.length === 1 ? ' checked' : ''}><span><b>${b}</b><small>${sm}</small></span></label>`).join('');
  }
  $('#sem-sessions').innerHTML = open.map((s) =>
    `<label class="opt-card"><input type="checkbox" name="session" value="${esc(s.id)}"><span><b>Session ${s.no}: ${esc(s.title)}</b><small>${esc(s.weekday)}, ${esc(s.dateText)}</small></span></label>`).join('');

  function quote() {
    const pr = SEMBANG.prices[mode()];
    if (!pr || !pkg()) return null;
    if (pkg() === 'BUNDLE-2') return { amount: pr.bundle, ids: bundle.sessions };
    const ids = picked();
    return ids.length ? { amount: pr.single * ids.length, ids } : null;
  }
  function refresh() {
    sessionsBox.hidden = pkg() !== 'SINGLE';
    const q = quote();
    $('#sem-total').textContent = q ? rm(q.amount) : !mode() ? 'Choose how you join' : !pkg() ? 'Choose a package' : 'Choose your sessions';
    $('#sem-total').classList.toggle('is-empty', !q);
    $('#sem-total-note').textContent = q ? `${q.ids.length} ${q.ids.length === 1 ? 'class' : 'classes'} · ${mode() === 'Online' ? 'online' : 'at the café'}` : '';
  }
  form.addEventListener('change', (e) => {
    if (e.target.name === 'joinMode') renderPackages();
    refresh();
  });
  renderPackages(); refresh();

  /* validation (mirrors the server; the server is authoritative) */
  const MAX = 10 * 1024 * 1024;
  const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
  const RULES = [
    ['joinMode', () => !!mode(), $('#g-sem-mode')],
    ['package', () => !!pkg(), $('#g-sem-package')],
    ['session', () => pkg() !== 'SINGLE' || picked().length > 0, sessionsBox],
    ['fullName', (v) => v.trim().length >= 2 && v.trim().length <= 100],
    ['phone', (v) => { const d = v.replace(/\D/g, ''); return d.length >= 8 && d.length <= 15 && /^[+\d][\d\s().-]*$/.test(v.trim()); }],
    ['email', (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) && v.length <= 120],
    ['slip', (v, el) => { const f = el.files && el.files[0]; return !!f && f.size > 0 && f.size <= MAX && TYPES.includes(f.type); }],
    ['consent', (v, el) => el.checked]
  ];
  function validate() {
    let first = null;
    RULES.forEach(([name, ok, group]) => {
      if (group && group.hidden) return;
      const els = group ? $$('input', group) : [form.elements[name]];
      if (!els.length) return;
      const f = group || els[0].closest('.field');
      const good = ok(group ? '' : els[0].value, els[0]);
      f.classList.toggle('invalid', !good);
      const err = $('.error', f); if (err) err.id ||= 'err-s-' + name;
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

  /* Large phone photos are shrunk to a JPEG (max 1800px) before sending; PDFs are sent as they are. */
  const toBase64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
  async function readSlip(file) {
    if (file.type.startsWith('image/') && file.size > 1.5 * 1024 * 1024 && 'createImageBitmap' in window) {
      try {
        const img = await createImageBitmap(file);
        const k = Math.min(1, 1800 / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
        if (blob) return { name: file.name.replace(/\.[^.]+$/, '') + '.jpg', type: 'image/jpeg', data: await toBase64(blob) };
      } catch (e) { /* fall back to the original file */ }
    }
    return { name: file.name, type: file.type, data: await toBase64(file) };
  }

  // The visible label of a chosen option card, e.g. "2-session bundle" or "Session 2: Prepare Your Soul".
  const optLabel = (name, value) => {
    const input = [...form.querySelectorAll(`input[name="${name}"]`)].find((i) => i.value === value);
    const b = input && input.closest('label') && input.closest('label').querySelector('b');
    return b ? b.textContent.trim() : value;
  };
  const submitBtn = $('#sem-submit');
  const submissionId = newSubmissionId();
  let busy = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    const errBox = $('#sem-error'); errBox.hidden = true;
    if (!validate()) return;
    busy = true;
    const label = submitBtn.textContent;
    submitBtn.disabled = true; submitBtn.innerHTML = '<span class="spinner" aria-hidden="true"></span> Sending…';
    const q = quote();
    const fields = {
      joinMode: mode(),
      package: pkg(),
      sessions: pkg() === 'SINGLE' ? picked().join(',') : '',
      fullName: form.elements.fullName.value.trim(),
      email: form.elements.email.value.trim(),
      phone: form.elements.phone.value.trim(),
      occupation: form.elements.occupation.value.trim(),
      heardFrom: form.elements.heardFrom.value,
      hopes: form.elements.hopes.value.trim(),
      consent: form.elements.consent.checked,
      website: form.elements.website.value
    };
    try {
      const slip = await readSlip(form.elements.slip.files[0]);
      const r = await registerSembang(fields, slip, submissionId);
      const amount = r.amount != null ? r.amount : q && q.amount;
      $('#sem-success-title').textContent = r.duplicate ? 'You have already registered' : 'Registration received, alhamdulillah';
      $('#sem-success-text').textContent = r.duplicate
        ? 'We already have this registration, so we have not created a second one.'
        : `Thank you, ${fields.fullName}. We will check your payment of RM${amount} and confirm your place on WhatsApp.`;
      $('#sem-success-ref').textContent = 'Reference: ' + r.ref;
      $('#sem-success-mail').hidden = !r.emailed;
      const msg = `Assalamualaikum Ameera, I've just registered for Sembang Sirah (${fields.joinMode === 'Online' ? 'online' : 'at the café'}). My reference is ${r.ref}.`;
      $('#sem-success-wa').href = 'https://wa.me/' + CONTACTS.sembang.wa + '?text=' + encodeURIComponent(msg);
      form.hidden = true;
      const ok = $('#sem-success'); ok.hidden = false; ok.focus();
    } catch (err) {
      // Backup: send the same details on WhatsApp in one tap (the payment slip goes in the chat).
      const backup = [
        'Assalamualaikum Ameera, the Sembang Sirah form did not go through, so here are my details:',
        'Name: ' + fields.fullName,
        'Email: ' + fields.email,
        'WhatsApp: ' + fields.phone,
        'Join: ' + (fields.joinMode === 'Online' ? 'Online' : 'At the café'),
        'Package: ' + optLabel('package', fields.package) + (fields.package === 'SINGLE' ? ' (' + (picked().map((id) => optLabel('session', id)).join(', ') || 'sessions not chosen') + ')' : ''),
        q && q.amount != null ? 'Amount: RM' + q.amount : '',
        'I will send my payment slip here.'
      ].filter(Boolean).join('\n');
      errBox.innerHTML = `<p>${esc(err.message || 'Something went wrong.')} Your details are still here, so you can try again.</p>
        <p>Or send the same details and your payment slip to Ameera on WhatsApp, and we will register you:</p>
        <a class="btn sm wa-backup" href="https://wa.me/${CONTACTS.sembang.wa}?text=${encodeURIComponent(backup)}" target="_blank" rel="noopener">Send my details on WhatsApp</a>`;
      errBox.hidden = false;
      if (errBox.focus) errBox.focus();
    } finally {
      busy = false; submitBtn.disabled = false; submitBtn.textContent = label;
    }
  });
}
