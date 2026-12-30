// Backend tests for apps-script/Code.gs, run against in-memory mocks (tests/lib/gas-mock.mjs).
// Dummy data only. Nothing here talks to Google, the production spreadsheet, Drive, or email.
// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadBackend, TINY_PNG, TINY_PDF, TINY_JPEG } from './lib/gas-mock.mjs';

const codePath = fileURLToPath(new URL('../apps-script/Code.gs', import.meta.url));
// 1 Dec 2026, 00:00 Malaysia time: before every dated edition opens/closes.
const BEFORE_EVENTS = Date.parse('2026-12-01T00:00:00+08:00');
const EVENT_TAB = 'Event Registrations';
const JOURNEY_TAB = 'Pendaftaran';

const fresh = (now = BEFORE_EVENTS) => loadBackend({ codePath, now });
const post = (be, body) => {
  const out = be.ctx.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } });
  assert.equal(out.mime, 'application/json');
  return JSON.parse(out.getContent());
};
const nafFields = (o = {}) => Object.assign({
  track: 'Both', joinMode: 'Offline', country: 'Malaysia', countryOther: '', city: 'Shah Alam, Selangor',
  editionId: 'NAF-MY-1', fullName: 'Test Muslimah', email: 'test.one@example.test', phone: '+60 12-345 6789', consent: true
}, o);
const naf = (be, fields, meta) => post(be, { action: 'register_event', fields: nafFields(fields), meta });

const journeyFields = (o = {}) => Object.assign({
  fullName: 'TEST PARTICIPANT', preferredName: 'Test', gender: 'Female', icNo: '900101-14-0000',
  dob: '1990-01-01', phone: '+60 12-000 0000', email: 'journey.test@example.test', address: '1 Test Street',
  occupation: '', company: '', groupSize: '1', groupNames: '', passportNo: 'a0000000', passportPlace: 'Putrajaya',
  passportIssue: '2024-01-01', passportExpiry: '2030-01-01', umrahBefore: 'First time', roommate: '',
  health: '', diet: '', emName: 'Test Kin', emRelation: 'Sister', emPhone: '+60 13-000 0000', hopes: '',
  source: 'Instagram', payType: 'Deposit', amountPaid: '5000', payDate: '2026-11-30',
  agreeTerms: 'Yes', agreePdpa: 'Yes', agreePhoto: 'Yes'
}, o);
const journeyFiles = () => ({
  passport: { name: 'p.pdf', type: 'application/pdf', data: TINY_PDF },
  photo: { name: 'ph.png', type: 'image/png', data: TINY_PNG },
  receipt: { name: 'r.jpg', type: 'image/jpeg', data: TINY_JPEG }
});

test('B1 NAF registration is accepted and stored in the Event Registrations tab', () => {
  const be = fresh();
  const r = naf(be, {}, { submissionId: 'sub-0000-0001', page: '/programmes/nisa-al-fajr/' });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.ref, 'NAF-MY-0001');
  assert.equal(r.type, 'Registration');
  assert.equal(r.status, 'New');
  assert.equal(r.emailed, true);
  const rows = be.sheet(EVENT_TAB).records();
  assert.equal(rows.length, 1);
  const row = rows[0];
  assert.equal(row['Reference'], 'NAF-MY-0001');
  assert.equal(row['Country'], 'Malaysia');
  assert.equal(row['Edition ID'], 'NAF-MY-1');
  assert.equal(row['Status'], 'New');
  assert.equal(row['Email'], 'test.one@example.test');
  assert.equal(row['Track'], 'Tilawah Together + Qiyam');
  assert.equal(row['Join mode'], 'Offline');
  assert.equal(row['State / city'], 'Shah Alam, Selangor');
  assert.equal(row['Type'], 'Registration');
  assert.equal(row['Consent'], 'Yes');
  assert.match(row['Record ID'], /^[0-9a-f-]{36}$/);
  assert.equal(be.state.locks, 0, 'lock released');
  // Participant acknowledgement + admin notification; wording must not claim a paid booking.
  assert.equal(be.state.mail.length, 2);
  assert.match(be.state.mail[0].htmlBody, /is free: there is nothing to pay/);
});

test('B1b Egypt edition without a confirmed time is stored as interest only', () => {
  const be = fresh();
  const r = naf(be, { country: 'Egypt', editionId: 'NAF-EG-1' });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.ref, 'NAF-EG-0001');
  assert.equal(r.type, 'Interest');
  assert.equal(r.status, 'Interest registered');
  assert.match(be.state.mail[0].htmlBody, /not a confirmed place/);
  assert.equal(be.sheet(EVENT_TAB).records()[0]['Venue'], 'MYDC Cairo', 'venue known; time still to be announced');
});

test('B2 invalid country is rejected and nothing is written', () => {
  const be = fresh();
  const r = naf(be, { country: 'Atlantis' });
  assert.equal(r.ok, false);
  assert.match(r.error, /valid country|does not belong/);
  assert.equal(be.sheet(EVENT_TAB), undefined);
});

test('B3 invalid or mismatched edition is rejected', () => {
  const be = fresh();
  let r = naf(be, { editionId: 'NAF-MY-99' });
  assert.equal(r.ok, false);
  assert.match(r.error, /not available/);
  r = naf(be, { country: 'Malaysia', editionId: 'NAF-EG-1' });
  assert.equal(r.ok, false);
  assert.match(r.error, /does not belong/);
  r = naf(be, { editionId: 'naf-my-1<script>' });
  assert.equal(r.ok, false);
  // An edition whose start time has passed is closed.
  const later = fresh(Date.parse('2026-12-31T18:00:00+08:00'));
  r = naf(later, {});
  assert.equal(r.ok, false);
  assert.match(r.error, /closed/);
});

test('B4 missing required field is rejected with the field name', () => {
  const be = fresh();
  const f = nafFields(); delete f.email;
  let r = post(be, { action: 'register_event', fields: f });
  assert.equal(r.ok, false);
  assert.match(r.error, /missing: email/);
  r = naf(be, { consent: false });
  assert.equal(r.ok, false);
  assert.match(r.error, /consent/);
  r = naf(be, { track: 'Sirah' });
  assert.equal(r.ok, false);
  assert.match(r.error, /track/);
  r = naf(be, { joinMode: 'Hybrid' });
  assert.equal(r.ok, false);
  assert.match(r.error, /joinMode/);
  r = naf(be, { city: '' });
  assert.equal(r.ok, false);
  assert.match(r.error, /missing: city/);
  r = naf(be, { email: 'not-an-email' });
  assert.equal(r.ok, false);
  assert.match(r.error, /email/);
});

test('B5 duplicates return the original reference instead of a second row', () => {
  const be = fresh();
  const first = naf(be, {}, { submissionId: 'sub-dup-00001' });
  // Same submission retried (network retry): same answer.
  const retry = naf(be, {}, { submissionId: 'sub-dup-00001' });
  assert.equal(retry.ref, first.ref);
  assert.equal(retry.duplicate, true);
  // Same person + same edition, new submission, different case in the email.
  const again = naf(be, { email: 'TEST.ONE@example.test' }, { submissionId: 'sub-dup-00002' });
  assert.equal(again.ok, true);
  assert.equal(again.duplicate, true);
  assert.equal(again.ref, first.ref);
  assert.equal(be.sheet(EVENT_TAB).records().length, 1);
  // A cancelled registration does not block a new one.
  const sheet = be.sheet(EVENT_TAB);
  sheet.rows[1][sheet.rows[0].indexOf('Status')] = 'Cancelled';
  const after = naf(be, {}, { submissionId: 'sub-dup-00003' });
  assert.equal(after.duplicate, undefined);
  assert.equal(after.ref, 'NAF-MY-0002');
});

test('B5b sign-ups need no qiyam night; online, Tilawah-only and other countries work', () => {
  const be = fresh();
  // Online Tilawah only: a sign-up, no night.
  let r = naf(be, { track: 'Tilawah', joinMode: 'Online', editionId: '', email: 'a@example.test' });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.type, 'Sign-up');
  assert.equal(r.status, 'New');
  assert.equal(r.ref, 'NAF-MY-0001');
  let row = be.sheet(EVENT_TAB).records()[0];
  assert.equal(row['Track'], 'Tilawah Together');
  assert.equal(row['Edition ID'], '');
  assert.equal(row['Venue'], '');
  assert.match(be.state.mail[0].htmlBody, /add you to a group/);
  assert.doesNotMatch(be.state.mail[0].htmlBody, /qiyam night/);
  // Same person can also join Qiyam (a different choice) ...
  r = naf(be, { track: 'Qiyam', joinMode: 'Online', editionId: '', email: 'a@example.test' });
  assert.equal(r.duplicate, undefined);
  // ... but the same choice again returns the first reference.
  r = naf(be, { track: 'Tilawah', joinMode: 'Either', editionId: '', email: 'A@example.test' });
  assert.equal(r.duplicate, true);
  assert.equal(r.ref, 'NAF-MY-0001');
  // Outside the listed countries: country typed in, reference uses INT.
  r = naf(be, { country: 'Other', countryOther: 'Indonesia', city: 'Bandung', track: 'Qiyam', joinMode: 'Online', editionId: '', email: 'b@example.test' });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.ref, 'NAF-INT-0001');
  row = be.sheet(EVENT_TAB).records().at(-1);
  assert.equal(row['Country'], 'Indonesia');
  r = naf(be, { country: 'Other', countryOther: '', editionId: '', email: 'c@example.test' });
  assert.equal(r.ok, false);
  assert.match(r.error, /type the country/);
});

test('B5c a qiyam night only goes with Qiyam (or both) and offline (or either)', () => {
  const be = fresh();
  let r = naf(be, { track: 'Tilawah' });
  assert.equal(r.ok, false);
  assert.match(r.error, /only be chosen with Qiyam/);
  r = naf(be, { joinMode: 'Online' });
  assert.equal(r.ok, false);
  r = naf(be, { country: 'Other', countryOther: 'Indonesia' });
  assert.equal(r.ok, false);
  assert.match(r.error, /does not belong/);
  assert.equal(be.sheet(EVENT_TAB), undefined);
  r = naf(be, { track: 'Qiyam', joinMode: 'Either' });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.type, 'Registration');
});

test('B6 references are generated per country with a 4-digit sequence', () => {
  const be = fresh();
  assert.equal(naf(be, { email: 'a@example.test' }).ref, 'NAF-MY-0001');
  assert.equal(naf(be, { email: 'b@example.test' }).ref, 'NAF-MY-0002');
  assert.equal(naf(be, { email: 'c@example.test', country: 'Egypt', editionId: 'NAF-EG-2' }).ref, 'NAF-EG-0001');
  assert.equal(naf(be, { email: 'd@example.test', country: 'Türkiye', editionId: 'NAF-TR-1' }).ref, 'NAF-TR-0001');
  assert.equal(naf(be, { email: 'e@example.test', editionId: 'NAF-MY-2' }).ref, 'NAF-MY-0003');
  // Deleting the newest row must not cause a reference to be reused (counter is stored).
  be.sheet(EVENT_TAB).rows.pop();
  assert.equal(naf(be, { email: 'f@example.test' }).ref, 'NAF-MY-0004');
});

test('B7 formula injection is neutralised in stored cells', () => {
  const be = fresh();
  const r = naf(be, { fullName: '=HYPERLINK("http://evil.test","x")' });
  assert.equal(r.ok, true, r.error);
  assert.equal(be.sheet(EVENT_TAB).records()[0]['Full name'], '\'=HYPERLINK("http://evil.test","x")');
  const j = post(be, { fields: journeyFields({ hopes: '+SUM(1,2)', address: '@cmd' }), files: journeyFiles() });
  assert.equal(j.ok, true, j.error);
  const row = be.sheet(JOURNEY_TAB).records()[0];
  assert.equal(row['Harapan'], "'+SUM(1,2)");
  assert.equal(row['Alamat'], "'@cmd");
  assert.equal(be.run(`clean_('\\t=1')`), "'=1"); // trimmed first, then neutralised
});

test('B8 internal fields cannot be supplied by visitors', () => {
  const be = fresh();
  for (const key of ['_status', '_verified', '_balance', '_payments', '_receiptNo', '_receiptPdf', '_invoiceNo', '_invoicePdf']) {
    const r = post(be, { fields: journeyFields({ [key]: key === '_status' ? 'Bayaran penuh disahkan' : '99999' }), files: journeyFiles() });
    assert.equal(r.ok, false, key + ' should be rejected');
    assert.match(r.error, /Unexpected field/);
  }
  const e = naf(be, { status: 'Confirmed' });
  assert.equal(e.ok, false);
  assert.match(e.error, /Unexpected field/);
  assert.equal(be.sheet(JOURNEY_TAB), undefined, 'no journey row written');
  assert.equal(be.sheet(EVENT_TAB), undefined, 'no event row written');
  // Honeypot: no record, no fake success.
  const hp = naf(be, { website: 'http://spam.test' });
  assert.equal(hp.ok, false);
  assert.equal(be.sheet(EVENT_TAB), undefined);
});

test('B9 legacy Journey payload without action still works, files private, status server-set', () => {
  const be = fresh();
  const r = post(be, { fields: journeyFields(), files: journeyFiles(), meta: { submissionId: 'journey-sub-0001' } });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.ref, 'SS27-001');
  const row = be.sheet(JOURNEY_TAB).records()[0];
  assert.equal(row['No. rujukan'], 'SS27-001');
  assert.equal(row['Status'], 'Menunggu semakan');
  assert.equal(row['Jumlah dibayar (RM)'], '5000');    // the visitor's claim
  assert.equal(row['Jumlah disahkan (RM)'], '');       // nothing verified yet
  assert.equal(row['Baki (RM)'], 14499);               // balance from verified amount only
  assert.equal(row['No. pasport'], 'A0000000');
  assert.equal(row['Sijil meningitis'], 'Akan dihantar kemudian');
  assert.equal(be.drive.allFiles.length, 3);
  assert.ok(be.drive.allFiles.every(f => f.access === 'PRIVATE'), 'uploads are private');
  assert.equal(be.state.mail.length, 2);
  // Retry of the same submission does not create a second row.
  const again = post(be, { fields: journeyFields(), files: journeyFiles(), meta: { submissionId: 'journey-sub-0001' } });
  assert.equal(again.ref, 'SS27-001');
  assert.equal(again.duplicate, true);
  assert.equal(be.sheet(JOURNEY_TAB).records().length, 1);
  // A file whose bytes do not match its declared type is rejected.
  const spoof = journeyFiles(); spoof.passport = { name: 'x.pdf', type: 'application/pdf', data: TINY_PNG };
  const bad = post(be, { fields: journeyFields({ email: 'other@example.test', passportNo: 'B1' }), files: spoof });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /valid PDF/);
  // google.script.run style direct call still returns a plain object.
  assert.equal(be.ctx.submitRegistration({ fields: {} }).ok, false);
});

test('B10 confirmPayment verifies a payment, issues a private receipt and logs the action', () => {
  const be = fresh();
  const r = post(be, { fields: journeyFields(), files: journeyFiles() });
  assert.equal(r.ok, true, r.error);
  be.state.mail.length = 0;
  const res = be.ctx.confirmPayment(2, { kind: 'Deposit', amount: '5000', date: '2026-12-01', note: 'Bank in' });
  assert.equal(res.receiptNo, 'RCP-SS27-001-1');
  assert.equal(res.status, 'Deposit disahkan');
  const row = be.sheet(JOURNEY_TAB).records()[0];
  assert.equal(row['Status'], 'Deposit disahkan');
  assert.equal(row['Jumlah disahkan (RM)'], 5000);
  assert.equal(row['Baki (RM)'], 9499);
  assert.equal(row['No. resit'], 'RCP-SS27-001-1');
  assert.match(row['Rekod bayaran'], /2026-12-01 \| RM 5,000 \| Deposit \| RCP-SS27-001-1/);
  const receipt = be.drive.allFiles.at(-1);
  assert.match(receipt.getName(), /Receipt RCP-SS27-001-1\.pdf$/);
  assert.equal(receipt.access, 'PRIVATE');
  assert.equal(be.state.mail.length, 1);
  assert.equal(be.state.mail[0].attachments.length, 1);
  const log = be.sheet('ADMIN_LOG').records();
  assert.equal(log.length, 1);
  assert.equal(log[0]['Reference'], 'SS27-001');
  // Over-payment is refused.
  assert.throws(() => be.ctx.confirmPayment(2, { kind: 'Balance payment', amount: '9600' }), /melebihi baki/);
  assert.equal(be.state.locks, 0);
});

test('B11 routing: unknown action, bad JSON and internal errors never leak details', () => {
  const be = fresh();
  assert.deepEqual(post(be, { action: 'delete_everything' }), { ok: false, error: 'Unknown request.' });
  assert.deepEqual(post(be, '{not json'), { ok: false, error: 'Invalid request.' });
  assert.deepEqual(post(be, '[1,2]'), { ok: false, error: 'Invalid request.' });
  // Force an unexpected failure inside the backend.
  be.run(`getEventSheet_ = function () { throw new Error('Spreadsheet secret-id-123 exploded at line 42'); }`);
  const r = naf(be, {});
  assert.equal(r.ok, false);
  assert.doesNotMatch(r.error, /secret|line 42|Error/);
  assert.equal(be.state.locks, 0);
  // doGet info endpoint still answers.
  const info = JSON.parse(be.ctx.doGet({ parameter: { action: 'info' } }).getContent());
  assert.equal(info.total, 10);
});

test('B12 admin utilities run on the mock (setup tabs, protections, Drive audit)', () => {
  const be = fresh();
  post(be, { fields: journeyFields(), files: journeyFiles() });
  naf(be, {});
  be.ctx.setupAdminTabs();
  be.ctx.setupAdminTabs(); // idempotent
  const prot = be.sheet(JOURNEY_TAB).protections;
  assert.ok(prot.length >= 10 && prot.every(p => p.warning), 'warning-only protections on system columns');
  assert.equal(new Set(prot.map(p => p.desc)).size, prot.length, 'no duplicated protections after re-run');
  assert.match(be.ctx.driveSharingReport_(), /PRIVATE/);
  be.drive.allFiles[0].access = 'ANYONE_WITH_LINK';
  assert.match(be.ctx.driveSharingReport_(), /AMARAN/);
  be.ctx.eventSummary();
  be.ctx.eventFilter();
  be.ctx.onOpen();
});

/* ---------------- Sembang Sirah ---------------- */
const SEM_TAB = 'Sembang Sirah';
const FORM_ID = '1aAHhgvAE294yvHEM3jDUc7yPN39suMh_43mOwmbzNqk';
const BEFORE_S2 = Date.parse('2026-12-28T12:00:00+08:00');   // after Session 1, before Session 2
const semFields = (o = {}) => Object.assign({
  joinMode: 'Physical', package: 'BUNDLE-2', sessions: '', fullName: 'Test Sembang', email: 'sembang.test@example.test',
  phone: '+60 12-111 2222', occupation: 'Tester', heardFrom: 'Instagram', hopes: 'To learn', consent: true
}, o);
const semFiles = () => ({ receipt: { name: 'slip.png', type: 'image/png', data: TINY_PNG } });
const sem = (be, fields, files = semFiles(), meta) => post(be, { action: 'register_sembang', fields: semFields(fields), files, meta });

test('B13 Sembang Sirah: bundle and single classes are priced by the server and stored with a private slip', () => {
  const be = fresh(BEFORE_S2);
  let r = sem(be, {}, undefined, { submissionId: 'sem-0000-0001' });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.ref, 'SEM-0001');
  assert.equal(r.amount, 159);
  r = sem(be, { joinMode: 'Online', email: 'b@example.test' });
  assert.equal(r.amount, 129);
  r = sem(be, { package: 'SINGLE', sessions: 'SS-3', email: 'c@example.test' });
  assert.equal(r.amount, 89);
  r = sem(be, { package: 'SINGLE', sessions: 'SS-2,SS-3', joinMode: 'Online', email: 'd@example.test' });
  assert.equal(r.amount, 138);
  const rows = be.sheet(SEM_TAB).records();
  assert.equal(rows.length, 4);
  assert.equal(rows[0]['Channel'], 'Website');
  assert.equal(rows[0]['Status'], 'Pending check');
  assert.equal(rows[0]['Amount (RM)'], 159);
  assert.match(rows[0]['Sessions'], /Session 2 · 15 January 2027[\s\S]*Session 3 · 13 February 2027/);
  assert.match(rows[0]['Payment slip'], /^https:\/\/drive\.mock\/file\//);
  assert.ok(be.drive.allFiles.every(f => f.getSharingAccess() === 'PRIVATE'), 'slips are private');
  assert.equal(be.state.locks, 0);
  assert.match(be.state.mail[0].htmlBody, /Reference: SEM-0001/);
});

test('B14 Sembang Sirah: closed sessions, closed bundle, missing slip and bad input are rejected without writing', () => {
  let be = fresh(BEFORE_S2);
  let r = sem(be, { package: 'SINGLE', sessions: 'SS-1' });
  assert.equal(r.ok, false); assert.match(r.error, /Session 1 .* closed/);
  r = sem(be, { package: 'SINGLE', sessions: '' });
  assert.equal(r.ok, false); assert.match(r.error, /at least one session/);
  r = sem(be, {}, {});
  assert.equal(r.ok, false); assert.match(r.error, /payment slip/);
  r = sem(be, {}, { receipt: { name: 'x.png', type: 'image/png', data: TINY_PDF } });
  assert.equal(r.ok, false); assert.match(r.error, /does not look like a valid image/);
  r = sem(be, { amount: 1 });
  assert.equal(r.ok, false); assert.match(r.error, /Unexpected field/);
  r = sem(be, { joinMode: 'Hybrid' });
  assert.equal(r.ok, false); assert.match(r.error, /joinMode/);
  assert.equal(be.sheet(SEM_TAB), undefined, 'nothing written');
  be = fresh(Date.parse('2027-01-15T20:00:00+08:00'));
  r = sem(be, {});
  assert.equal(r.ok, false); assert.match(r.error, /bundle has closed/);
  r = sem(be, { package: 'SINGLE', sessions: 'SS-3' });
  assert.equal(r.ok, true, r.error);
});

test('B15 Sembang Sirah: retries and repeat submissions return the first reference', () => {
  const be = fresh(BEFORE_S2);
  const a = sem(be, {}, undefined, { submissionId: 'sem-retry-0001' });
  const b = sem(be, {}, undefined, { submissionId: 'sem-retry-0001' });
  assert.equal(b.ref, a.ref); assert.equal(b.duplicate, true);
  const c = sem(be, {}, undefined, { submissionId: 'sem-retry-0002' });
  assert.equal(c.ref, a.ref); assert.equal(c.duplicate, true);
  // Same email, different person (families share an email) is a new registration.
  const d = sem(be, { fullName: 'Another Person' });
  assert.equal(d.ok, true); assert.notEqual(d.ref, a.ref);
  assert.equal(be.sheet(SEM_TAB).records().length, 2);
});

test('B16 Sembang Sirah: old Google Form responses are imported once, in order, with problems flagged', () => {
  const H = ['Timestamp', 'Full Name ', 'Contact Number (Format: +601155577037)', 'Email Address  ', 'Occupation / Institution',
    'How did you hear about this programme?  ', 'Which session(s) are you planning to attend?', 'Which package would you like to register for?',
    'If you choose Package A, what is your Hoodie Size?', 'Payment Upload Receipt\n\nDetails: ...', 'What do you look forward to most?', 'Will you be attending the programme physically or joining online?'];
  const rows = [H,
    [new Date('2026-12-02T10:00:00+08:00'), 'Dummy Two', '+60100000002', 'two@example.test', 'Nurse', 'TikTok', '15 January 2027, FRI – Prepare Your Soul, 13 February 2027, SAT – Live Your Ramadan (Class Time Subject to Change)', 'Package B – RM89 (Per Class)', '', 'https://drive.google.com/open?id=x2', 'Ilmu', 'Physical'],
    [new Date('2026-11-28T09:00:00+08:00'), 'Dummy One', '+60100000001', 'One@Example.test', 'Engineer', 'Instagram', 'All three sessions', 'Package C (Online) - RM 199 (Subscribe 3 classes) (food & beverages excluded)', '', 'https://drive.google.com/open?id=x1', 'Learn', 'Online'],
    [new Date('2026-12-24T16:00:00+08:00'), 'Dummy Three', '+60100000003', 'no 2 lorong test', 'Housewife', 'Instagram', '15 January 2027, FRI – Prepare Your Soul', 'Package A – RM250 (Subscribe 3 classes)', 'M', 'https://drive.google.com/open?id=x3', '=HYPERLINK("x")', 'physical']];
  const be = loadBackend({ codePath, now: BEFORE_S2, otherSpreadsheets: { [FORM_ID]: { 'Form Responses 1': rows } } });
  let r = be.run('importSembangFormResponses()');
  assert.equal(r.added, 3); assert.equal(r.skipped, 0); assert.equal(r.flagged, 1);
  const out = be.sheet(SEM_TAB).records();
  assert.deepEqual(out.map(x => x['Reference']), ['SEM-0001', 'SEM-0002', 'SEM-0003']);
  assert.equal(out[0]['Full name'], 'Dummy One');           // sorted by timestamp
  assert.equal(out[0]['Email'], 'one@example.test');
  assert.equal(out[0]['Join mode'], 'Online');
  assert.equal(out[0]['Amount (RM)'], 199);
  assert.match(out[0]['Sessions'], /Session 1[\s\S]*Session 2[\s\S]*Session 3/);
  assert.equal(out[1]['Amount (RM)'], 178);                  // RM89 × 2 classes
  assert.equal(out[2]['Hoodie size'], 'M');
  assert.equal(out[2]['Join mode'], 'Physical');
  assert.match(out[2]['Admin notes'], /does not look like an email/);
  assert.equal(out[2]['Hopes'], "'=HYPERLINK(\"x\")");       // formula neutralised
  assert.ok(out.every(x => x['Status'] === 'Imported from form' && x['Channel'] === 'Google Form'));
  assert.equal(be.state.mail.length, 0, 'no emails on import');
  // Running again adds nothing; website registrations continue the numbering.
  r = be.run('importSembangFormResponses()');
  assert.equal(r.added, 0); assert.equal(r.skipped, 3);
  const w = sem(be, {});
  assert.equal(w.ref, 'SEM-0004');
});

test('B1c Türkiye: offline joiners get the private venue address and local contact by e-mail; online-only do not', () => {
  const be = fresh();
  // The address lives in Script Properties (never in the repo); test values only.
  be.state.props.TR_VENUE_ADDRESS = 'Test Street 1, Test District';
  be.state.props.TR_VENUE_MAPS = 'https://maps.example.test/venue';
  let r = naf(be, { country: 'Türkiye', city: 'Istanbul', editionId: 'NAF-TR-1' });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.ref, 'NAF-TR-0001');
  assert.equal(be.sheet(EVENT_TAB).records()[0]['Venue'], 'Triplet Malezya Home (Halkalı)');
  const body = be.state.mail[0].htmlBody;
  assert.match(body, /Triplet Malezya Home \(Halkalı\)/);
  assert.match(body, /Test Street 1, Test District/);
  assert.match(body, /maps\.example\.test\/venue/);
  assert.match(body, /Sister Iman/);
  assert.match(body, /wa\.me\/905521632941/);
  r = naf(be, { country: 'Türkiye', city: 'Istanbul', track: 'Tilawah', joinMode: 'Online', editionId: '', email: 'online.tr@example.test' });
  assert.equal(r.ok, true, r.error);
  assert.doesNotMatch(be.state.mail[2].htmlBody, /Test Street 1/);
  // Without the property set, the e-mail promises the address on WhatsApp instead.
  delete be.state.props.TR_VENUE_ADDRESS;
  r = naf(be, { country: 'Türkiye', city: 'Ankara', editionId: 'NAF-TR-2', email: 'third.tr@example.test' });
  assert.equal(r.ok, true, r.error);
  assert.match(be.state.mail[4].htmlBody, /full address on WhatsApp/);
});

test('B1c2 Egypt: offline joiners get the MYDC Cairo address and Sister Aishah by e-mail; online-only do not', () => {
  const be = fresh();
  be.state.props.EG_VENUE_ADDRESS = 'Test Building, Test District, Cairo';
  be.state.props.EG_VENUE_MAPS = 'https://maps.example.test/cairo';
  let r = naf(be, { country: 'Egypt', city: 'Cairo', editionId: 'NAF-EG-2' });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.ref, 'NAF-EG-0001');
  assert.equal(be.sheet(EVENT_TAB).records()[0]['Venue'], 'MYDC Cairo');
  const body = be.state.mail[0].htmlBody;
  assert.match(body, /Offline venue in Egypt: MYDC Cairo/);
  assert.match(body, /Test Building, Test District, Cairo/);
  assert.match(body, /maps\.example\.test\/cairo/);
  assert.match(body, /Sister Aishah/);
  assert.match(body, /wa\.me\/201508349075/);
  assert.doesNotMatch(body, /Sister Iman/);
  r = naf(be, { country: 'Egypt', city: 'Cairo', track: 'Tilawah', joinMode: 'Online', editionId: '', email: 'online.eg@example.test' });
  assert.equal(r.ok, true, r.error);
  assert.doesNotMatch(be.state.mail[2].htmlBody, /Test Building/);
});

test('B1d confirmation e-mails link the right Telegram group', () => {
  const be = fresh();
  let r = naf(be, {});
  assert.equal(r.ok, true, r.error);
  assert.match(be.state.mail[0].htmlBody, /https:\/\/t\.me\/\+uPviDwvFvvwyMTY1/);
  assert.doesNotMatch(be.state.mail[1].htmlBody, /t\.me/, 'admin notification does not need the group link');
  r = sem(be, {});
  assert.equal(r.ok, true, r.error);
  const semMail = be.state.mail.find(m => /Sembang Sirah registration received/.test(m.subject)).htmlBody;
  assert.match(semMail, /https:\/\/t\.me\/\+tO7zLKkDs_hjMjM9/);
  assert.doesNotMatch(semMail, /uPviDwvFvvwyMTY1/);
});

test('B1e a tab made by the old layout (Status dropdown on column K) no longer blocks qiyam-night registrations', () => {
  // Reproduces the live fault of 28-29 Dec 2026: the tab was created when Status was column 11 (K);
  // after Track, Join mode and City were added, K holds "Edition dates" but kept the Status dropdown.
  const OLD = ['Record ID', 'Reference', 'Submitted at', 'Programme', 'Country', 'Edition ID', 'Edition', 'Edition dates', 'Venue', 'Type', 'Status',
    'Full name', 'Email', 'WhatsApp', 'Participants', 'Consent', 'Consent version', 'Source page', 'Admin notes', 'Updated at'];
  const OLD_STATUSES = ['New', 'Interest registered', 'Contacted', 'Confirmed', 'Waitlisted', 'Cancelled'];
  const setup = (be) => {
    const sh = be.ctx.SpreadsheetApp.getActiveSpreadsheet().insertSheet(EVENT_TAB);
    sh.appendRow(OLD);
    sh.getRange(2, 11, 999, 1).setDataValidation(be.ctx.SpreadsheetApp.newDataValidation().requireValueInList(OLD_STATUSES, true).setAllowInvalid(false).build());
    return sh;
  };
  const fields = { email: 'old.layout@example.test', phone: '+62 895 164 67550' };

  // Without the repair, Google Sheets refuses the row: the visitor saw "something went wrong on our side".
  const broken = fresh(); setup(broken);
  broken.run('repairStatusDropdown_ = function () {}');
  const bad = naf(broken, fields);
  assert.equal(bad.ok, false);
  assert.match(bad.error, /something went wrong on our side/);

  // With the repair the same registration is stored, and the dropdown sits on Status only.
  const be = fresh(); const sh = setup(be);
  const r = naf(be, fields);
  assert.equal(r.ok, true, r.error);
  const row = be.sheet(EVENT_TAB).records().at(-1);
  assert.equal(row['Edition dates'], '31 December 2026 – 1 January 2027');
  assert.equal(row['Status'], 'New');
  const statusCol = sh.rows[0].indexOf('Status') + 1;
  assert.equal(statusCol, 14);
  assert.equal(sh.validations[11], undefined, 'old dropdown removed from column K');
  assert.deepEqual([...sh.validations[statusCol].values], ['New', 'Interest registered', 'Contacted', 'Added to group', 'Confirmed', 'Waitlisted', 'Cancelled']);
  // Runs once: a second registration does not touch the dropdowns again.
  const before = Object.keys(be.state.props).filter(k => k.startsWith('DV_FIXED_'));
  assert.equal(before.length, 1);
  assert.equal(naf(be, { email: 'second@example.test' }).ok, true);
});
