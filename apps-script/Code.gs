/**
 * Sirah Academy · backend (Google Apps Script)
 * Backend pendaftaran: simpan ke Google Sheets + fail ke Google Drive.
 *
 * Request routing (doPost, JSON body sent as text/plain):
 *   - no `action` (or action "register_journey") → Journey with Purpose registration
 *     (unchanged request format used by the existing travel page)
 *   - action "register_event"                    → Nisa' Al-Fajr / lightweight event registration
 *   - action "register_sembang"                  → Sembang Sirah registration (with payment slip)
 *   Anything else is rejected.
 * GET ?action=info → public seat count + payment QR (unchanged).
 *
 * Cara guna ringkas:
 *  1. Tampal kod ini dalam Apps Script (fail Code.gs). Fail HTML "Index" tidak diperlukan lagi
 *     (laman dihoskan di Cloudflare Pages / Vercel).
 *  2. Jalankan fungsi setup() sekali untuk beri kebenaran dan sediakan Sheet.
 *  3. Deploy > Manage deployments > Edit (pensel) > Version: New version > Deploy.
 *     Ini mengekalkan URL /exec yang sama. Lihat README.md untuk langkah penuh.
 */

const CONFIG = {
  SHEET_ID: '',               // kosong = guna Google Sheet tempat skrip ini dipasang
  SHEET_NAME: 'Pendaftaran',
  FOLDER_ID: '',              // kosong = setup() cipta folder Drive baharu secara automatik
  FOLDER_NAME: 'Journey with Purpose - Registrations',
  QR_FILE_ID: '',            // ID fail gambar QR dalam Drive (lihat panduan). Kosong = tiada QR dipaparkan.
  TOTAL_SEATS: 10,
  PRICE: 14499,
  DEPOSIT: 5000,
  REF_PREFIX: 'SS27-',
  ADMIN_EMAILS: 'sereneglobalsolution@gmail.com',
  FROM_ALIAS: 'sereneglobalsolution@gmail.com', // dihantar sebagai alamat ini jika ia alias 'Send mail as' dalam Gmail
  REPLY_TO: 'sereneglobalsolution@gmail.com',   // balasan peserta pergi ke sini
  SEND_CONFIRMATION: true,   // hantar e-mel pengesahan kepada peserta
  WHATSAPP: '601149557037',
  SITE_URL: 'https://sirahacademy.com/journeys/journey-with-purpose/',
  BALANCE_DUE: '10 January 2027',
  BANK: 'Maybank · SERENE GLOBAL SOLUTIONS · 5127 8125 4559',
  MAX_FILE_MB: 10,
  CANCELLED_STATUS: 'Batal',
  // Maklumat syarikat pada invois (baris kosong tidak dipaparkan)
  COMPANY: {
    name: 'SERENE GLOBAL SOLUTIONS',
    regNo: '202403290867 (JR0169926-V)',
    address: 'Lot 4313, Jalan Ilmu, Kampung Melayu Kangkar Pulai, 81110 Kangkar Pulai, Johor',
    phone: '+60 11-4955 7037',
    email: 'sereneglobalsolution@gmail.com'
  },
  INVOICE_PREFIX: 'INV-',
  RECEIPT_PREFIX: 'RCP-',
  COPY_TO: 'sereneglobalsolution@gmail.com',   // salinan setiap resit & invois
  PACKAGE_NAME: 'Journey with Purpose: Egypt, Madinah & Makkah',
  TRAVEL_DATES: '1 – 10 February 2027',

  // ---- Event registrations (Nisa' Al-Fajr and future lightweight events) ----
  EVENT_SHEET_NAME: 'Event Registrations',  // logical table: EVENT_REGISTRATIONS
  EVENT_SEND_CONFIRMATION: true,            // acknowledgement email to the registrant
  EVENT_NOTIFY_ADMIN: true,                 // notification email to ADMIN_EMAILS
  EVENT_WHATSAPP: '601149557037',           // official Sirah Academy WhatsApp (same as WHATSAPP)
  EVENT_CONSENT_VERSION: 'naf-consent-v2',
  EVENT_TELEGRAM: 'https://t.me/+uPviDwvFvvwyMTY1',   // Nisa' Al-Fajr Telegram group (shown after registering)

  // ---- Sembang Sirah (paid evening classes) ----
  SEMBANG_SHEET_NAME: 'Sembang Sirah',
  SEMBANG_FOLDER_NAME: 'Sembang Sirah - Payment slips',
  SEMBANG_TELEGRAM: 'https://t.me/+tO7zLKkDs_hjMjM9',  // Sembang Sirah Telegram group
  // The old Google Form responses sheet, read by importSembangFormResponses() (read-only).
  SEMBANG_FORM_SHEET_ID: '1aAHhgvAE294yvHEM3jDUc7yPN39suMh_43mOwmbzNqk',

  // ---- Admin log ----
  ADMIN_LOG_SHEET: 'ADMIN_LOG',

  // ---- Abuse protection (CacheService; best effort, Apps Script does not expose client IPs) ----
  RATE_EVENT_PER_10MIN: 60,     // all event registrations, site-wide
  RATE_JOURNEY_PER_10MIN: 25,   // all travel registrations, site-wide
  RATE_PER_EMAIL_PER_HOUR: 5,   // per email address, per action
  DUP_WINDOW_SEC: 900           // identical travel submissions within 15 min return the first reference
};

/* =====================================================================
 *  PUBLIC INPUT RULES
 *  Visitors may only send the fields listed here. Every column whose key
 *  starts with "_" (status, verified amount, balance, payments, receipt and
 *  invoice numbers, file links, notes…) is written by this script only.
 * ===================================================================== */

// Journey with Purpose: one rule per public field. Unknown fields are rejected.
const JOURNEY_FIELD_RULES = {
  fullName:       { req: true, max: 120 },
  preferredName:  { max: 60 },
  gender:         { req: true, oneOf: ['Female', 'Male'] },
  icNo:           { req: true, max: 20, re: /^[0-9A-Za-z\- ]+$/ },
  dob:            { req: true, date: true },
  phone:          { req: true, phone: true },
  email:          { req: true, email: true },
  address:        { req: true, max: 500 },
  occupation:     { max: 120 },
  company:        { max: 120 },
  groupSize:      { req: true, oneOf: ['1', '2', '3', '4', '5', '6+'] },
  groupNames:     { max: 300 },
  passportNo:     { req: true, max: 20, re: /^[0-9A-Za-z\- ]+$/ },
  passportPlace:  { max: 80 },
  passportIssue:  { req: true, date: true },
  passportExpiry: { req: true, date: true },
  umrahBefore:    { req: true, oneOf: ['First time', 'Been before'] },
  roommate:       { max: 120 },
  health:         { max: 1000 },
  diet:           { max: 200 },
  emName:         { req: true, max: 120 },
  emRelation:     { req: true, max: 60 },
  emPhone:        { req: true, phone: true },
  hopes:          { max: 2000 },
  source:         { max: 80 },
  payType:        { req: true, oneOf: ['Deposit', 'Full payment'] },
  amountPaid:     { req: true, amount: true },
  payDate:        { req: true, date: true },
  agreeTerms:     { req: true, oneOf: ['Yes', 'Ya'] },
  agreePdpa:      { req: true, oneOf: ['Yes', 'Ya'] },
  agreePhoto:     { oneOf: ['Yes', 'No', 'Ya', 'Tidak'] }
};
const HONEYPOT_FIELD = 'website';  // hidden field; humans leave it empty
const JOURNEY_FILE_KEYS = ['passport', 'photo', 'vaccine', 'receipt'];

// Event registration fields (Nisa' Al-Fajr). Unknown fields are rejected.
// Keep EVENT_TRACKS / EVENT_JOIN_MODES identical to NAF_TRACKS / NAF_JOIN_MODES in assets/js/data/programmes.js.
const EVENT_TRACKS = ['Tilawah', 'Qiyam', 'Both'];          // Tilawah Together, Qiyam, or both
const EVENT_JOIN_MODES = ['Online', 'Offline', 'Either'];
const EVENT_OTHER_COUNTRY = 'Other';                         // anyone outside the listed countries
// Local venue and contact per country. The full address is private: it is NOT in this file (the
// repository may be public) and NOT on the website. Set it in Apps Script → Project Settings →
// Script properties (keys below); it is sent only in the confirmation e-mail to people in that
// country who join offline or pick a night there.
const EVENT_COUNTRY_INFO = {
  'Egypt': {
    venue: 'MYDC Cairo',
    addressProp: 'EG_VENUE_ADDRESS', mapsProp: 'EG_VENUE_MAPS',
    contactName: 'Sister Aishah', contactPhone: '+20 150 834 9075', contactWa: '201508349075'
  },
  'Türkiye': {
    venue: 'Triplet Malezya Home (Halkalı)',
    addressProp: 'TR_VENUE_ADDRESS', mapsProp: 'TR_VENUE_MAPS',
    contactName: 'Sister Iman', contactPhone: '+90 552 163 29 41', contactWa: '905521632941'
  }
};
const EVENT_TRACK_NAMES = { Tilawah: 'Tilawah Together', Qiyam: 'Qiyam', Both: 'Tilawah Together + Qiyam' };
const EVENT_FIELD_RULES = {
  track:        { req: true, oneOf: EVENT_TRACKS },
  joinMode:     { req: true, oneOf: EVENT_JOIN_MODES },
  country:      { req: true, max: 40 },
  countryOther: { max: 60 },
  city:         { req: true, max: 80, min: 2 },
  editionId:    { max: 40, re: /^[A-Z0-9-]+$/ },   // optional: only for an offline qiyam night
  fullName:     { req: true, max: 100, min: 2 },
  email:        { req: true, email: true },
  phone:        { req: true, phone: true },
  consent:      { req: true, bool: true }
};

/* =====================================================================
 *  EVENT CONFIGURATION (server-side source of truth for validation)
 *  Keep `id`, `country` and `mode` identical to
 *  assets/js/data/programmes.js → NAF_EDITIONS (tests/check-site.mjs checks this).
 *  mode 'register' = details confirmed (registration, not a paid booking)
 *  mode 'interest' = details not final (interest list only)
 *  Fill `start`/`end` (ISO with offset) only when date AND year are confirmed;
 *  registration closes automatically at `start`.
 * ===================================================================== */
const EVENT_PROGRAMMES = {
  'nisa-al-fajr': { name: "Nisa' Al-Fajr", refPrefix: 'NAF', countries: { 'Malaysia': 'MY', 'Egypt': 'EG', 'Türkiye': 'TR' }, otherCode: 'INT' }
};
const EVENT_EDITIONS = [
  { id: 'NAF-MY-1', programme: 'nisa-al-fajr', country: 'Malaysia', label: 'Edition 1', mode: 'register',
    dates: '31 December 2026 – 1 January 2027', venue: 'Masjid Syakirin, KLCC, Kuala Lumpur', time: '6.00 PM – 10.00 AM (1 January)',
    start: '2026-12-31T18:00:00+08:00', end: '2027-01-01T10:00:00+08:00' },
  { id: 'NAF-MY-2', programme: 'nisa-al-fajr', country: 'Malaysia', label: 'Edition 2', mode: 'interest',
    dates: '13–14 February 2027', venue: 'MyFundAction Youth Development Centre (MYDC), Menara Hidayah, Level 4, Wangsa Maju, 53300 Kuala Lumpur', time: '', start: '', end: '' },
  { id: 'NAF-MY-3', programme: 'nisa-al-fajr', country: 'Malaysia', label: 'Edition 3', mode: 'interest',
    dates: '20–21 March 2027', venue: 'MyFundAction Youth Development Centre (MYDC), Menara Hidayah, Level 4, Wangsa Maju, 53300 Kuala Lumpur', time: '', start: '', end: '' },
  { id: 'NAF-EG-1', programme: 'nisa-al-fajr', country: 'Egypt', label: 'Edition 1', mode: 'interest',
    dates: '31 December 2026 & 1 January 2027', venue: 'MYDC Cairo', time: '', start: '', end: '' },
  { id: 'NAF-EG-2', programme: 'nisa-al-fajr', country: 'Egypt', label: 'Edition 2', mode: 'interest',
    dates: '8 & 9 January 2027', venue: 'MYDC Cairo', time: '', start: '', end: '' },
  { id: 'NAF-EG-3', programme: 'nisa-al-fajr', country: 'Egypt', label: 'Edition 3', mode: 'interest',
    dates: '5 & 6 March 2027', venue: 'MYDC Cairo', time: '', start: '', end: '' },
  { id: 'NAF-TR-1', programme: 'nisa-al-fajr', country: 'Türkiye', label: 'Edition 1', mode: 'interest',
    dates: '31 December 2026 & 1 January 2027', venue: 'Triplet Malezya Home (Halkalı)', time: '', start: '', end: '' },
  { id: 'NAF-TR-2', programme: 'nisa-al-fajr', country: 'Türkiye', label: 'Edition 2', mode: 'interest',
    dates: '8 & 9 January 2027', venue: 'Triplet Malezya Home (Halkalı)', time: '', start: '', end: '' },
  { id: 'NAF-TR-3', programme: 'nisa-al-fajr', country: 'Türkiye', label: 'Edition 3', mode: 'interest',
    dates: '5 & 6 March 2027', venue: 'Triplet Malezya Home (Halkalı)', time: '', start: '', end: '' }
];

const EVENT_STATUSES = ['New', 'Interest registered', 'Contacted', 'Added to group', 'Confirmed', 'Waitlisted', 'Cancelled'];
const EVENT_COLUMNS = [
  ['Record ID', 'recordId'],
  ['Reference', 'ref'],
  ['Submitted at', 'submittedAt'],
  ['Programme', 'programme'],
  ['Track', 'track'],
  ['Join mode', 'joinMode'],
  ['Country', 'country'],
  ['State / city', 'city'],
  ['Edition ID', 'editionId'],
  ['Edition', 'editionLabel'],
  ['Edition dates', 'editionDates'],
  ['Venue', 'venue'],
  ['Type', 'type'],
  ['Status', 'status'],
  ['Full name', 'fullName'],
  ['Email', 'email'],
  ['WhatsApp', 'phone'],
  ['Consent', 'consent'],
  ['Consent version', 'consentVersion'],
  ['Source page', 'sourcePage'],
  ['Admin notes', 'adminNotes'],
  ['Updated at', 'updatedAt']
];
const ADMIN_LOG_COLUMNS = ['Timestamp', 'Admin', 'Action', 'Reference', 'Details'];

const STATUSES = ['Menunggu semakan', 'Deposit disahkan', 'Bayaran penuh disahkan', 'Senarai menunggu', 'Batal'];

// [lajur Sheet, kunci data]
const COLUMNS = [
  ['Tarikh daftar', '_ts'],
  ['No. rujukan', '_ref'],
  ['Status', '_status'],
  ['Nama penuh (pasport)', 'fullName'],
  ['Nama panggilan', 'preferredName'],
  ['Jantina', 'gender'],
  ['No. IC', 'icNo'],
  ['Tarikh lahir', 'dob'],
  ['Telefon', 'phone'],
  ['E-mel', 'email'],
  ['Alamat', 'address'],
  ['Pekerjaan', 'occupation'],
  ['Syarikat', 'company'],
  ['No. pasport', 'passportNo'],
  ['Tempat dikeluarkan', 'passportPlace'],
  ['Tarikh dikeluarkan', 'passportIssue'],
  ['Tarikh luput pasport', 'passportExpiry'],
  ['Umrah', 'umrahBefore'],
  ['Rakan sebilik', 'roommate'],
  ['Kesihatan', 'health'],
  ['Makanan', 'diet'],
  ['Waris kecemasan', 'emName'],
  ['Hubungan waris', 'emRelation'],
  ['Telefon waris', 'emPhone'],
  ['Harapan', 'hopes'],
  ['Sumber', 'source'],
  ['Jenis bayaran', 'payType'],
  ['Jumlah dibayar (RM)', 'amountPaid'],
  ['Tarikh bayaran', 'payDate'],
  ['Baki (RM)', '_balance'],
  ['Setuju terma', 'agreeTerms'],
  ['Setuju PDPA', 'agreePdpa'],
  ['Setuju gambar', 'agreePhoto'],
  ['Salinan pasport', '_f_passport'],
  ['Gambar pasport', '_f_photo'],
  ['Sijil meningitis', '_f_vaccine'],
  ['Resit bayaran', '_f_receipt'],
  ['Folder dokumen', '_folder'],
  ['Catatan admin', '_note'],
  ['Bilangan peserta', 'groupSize'],
  ['Peserta lain', 'groupNames'],
  ['Jumlah disahkan (RM)', '_verified'],
  ['Rekod bayaran', '_payments'],
  ['No. resit', '_receiptNo'],
  ['Resit (PDF)', '_receiptPdf'],
  ['Resit dihantar', '_receiptSent'],
  ['WhatsApp', '_wa'],
  ['No. invois', '_invoiceNo'],
  ['Invois (PDF)', '_invoicePdf'],
  ['Invois dihantar', '_invoiceSent']
];

const FILE_KEYS = { passport: 'Passport copy', photo: 'Passport photo', vaccine: 'Meningitis certificate', receipt: 'Payment slip' };

// Folder Drive mengikut jenis dokumen (bukan campur ikut peserta).
// Setiap fail dinamakan: "SS27-001 - NAMA PESERTA - Jenis.ext" supaya mudah disusun dan dicari.
const DOC_FOLDERS = {
  passport: '1 - Passport copies',
  photo:    '2 - Passport photos',
  vaccine:  '3 - Meningitis certificates',
  receipt:  '4 - Payment slips (from participants)',
  rcp:      '5 - Official receipts',
  inv:      '6 - Invoices'
};
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

/* ---------------- Web app ---------------- */

function doGet(e) {
  if (e && e.parameter && e.parameter.action === 'info') return json_(getPublicInfo());
  try {
    return HtmlService.createHtmlOutputFromFile('Index')
      .setTitle('Journey with Purpose · Sirah Academy')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  } catch (err) {
    // Tiada fail Index dalam projek ini: arahkan pelawat ke laman utama
    return HtmlService.createHtmlOutput('<p style="font-family:sans-serif">Please register at <a href="' + CONFIG.SITE_URL + '" target="_top">' + CONFIG.SITE_URL + '</a></p>');
  }
}

function doPost(e) {
  let data;
  try {
    data = JSON.parse(e && e.postData && e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'Invalid request.' });
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return json_({ ok: false, error: 'Invalid request.' });
  return json_(route_(data));
}

/** Explicit request routing. Requests without `action` keep the original travel-registration behaviour. */
function route_(data) {
  const action = data.action === undefined || data.action === null || data.action === '' ? 'register_journey' : String(data.action);
  if (action === 'register_journey') return submitRegistration(data);
  if (action === 'register_event') return registerEvent(data);
  if (action === 'register_sembang') return registerSembang(data);
  return { ok: false, error: 'Unknown request.' };
}

/* ---------------- Errors: visitor-safe messages only ---------------- */

/** An error whose message is safe to show to the public. Anything else becomes a generic message. */
function PublicError(message) { this.name = 'PublicError'; this.message = message; this.isPublic = true; }
PublicError.prototype = Object.create(Error.prototype);

function publicMessage_(err) {
  if (err && err.isPublic) return err.message;
  // Log the technical detail for the script owner (Executions log); never send it to visitors.
  console.error('Unhandled error: ' + (err && err.stack || err));
  if (err && /lock/i.test(String(err.message))) return 'The server is busy. Please try again in a minute.';
  return 'Sorry, something went wrong on our side. Please try again, or contact us on WhatsApp.';
}

/* ---------------- Validation helpers ---------------- */

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[A-Za-z]{2,}$/;

/**
 * Validates `fields` against `rules`. Rejects unknown keys (so internal "_" columns can never be
 * supplied by a visitor) and returns a cleaned copy containing only known keys.
 */
function validateFields_(fields, rules, opts) {
  opts = opts || {};
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) throw new PublicError('Invalid request.');
  const allowed = Object.keys(rules).concat(opts.extra || []);
  const unknown = Object.keys(fields).filter(k => allowed.indexOf(k) === -1);
  if (unknown.length) throw new PublicError('Unexpected field(s) in request: ' + unknown.slice(0, 5).map(k => String(k).slice(0, 30)).join(', '));

  const out = {}, missing = [], invalid = [];
  Object.keys(rules).forEach(k => {
    const r = rules[k];
    let v = fields[k];
    if (r.bool) {
      const ok = v === true || v === 'true' || v === 'Yes' || v === 'on';
      if (r.req && !ok) missing.push(k);
      out[k] = ok;
      return;
    }
    if (v !== undefined && v !== null && typeof v !== 'string' && typeof v !== 'number') { invalid.push(k); return; }
    v = v === undefined || v === null ? '' : String(v).trim();
    if (!v) { if (r.req) missing.push(k); out[k] = ''; return; }
    let ok = true;
    if (r.max && v.length > r.max) ok = false;
    if (r.min && v.length < r.min) ok = false;
    if (r.oneOf && r.oneOf.indexOf(v) === -1) ok = false;
    if (r.re && !r.re.test(v)) ok = false;
    if (r.email && (v.length > 120 || !EMAIL_RE.test(v))) ok = false;
    if (r.phone) { const d = v.replace(/\D/g, ''); if (d.length < 8 || d.length > 15 || !/^[+\d][\d\s().-]*$/.test(v)) ok = false; }
    if (r.date && !validIsoDate_(v)) ok = false;
    if (r.amount) { const n = Number(v.replace(/[^\d.]/g, '')); if (!(n > 0) || n > CONFIG.PRICE * 10 || !/^[\d,.\sRMrm]+$/.test(v)) ok = false; }
    if (r.int) { const n = Number(v); if (!Number.isInteger(n) || n < r.int[0] || n > r.int[1]) ok = false; else v = n; }
    if (!ok) invalid.push(k);
    out[k] = v;
  });
  if (missing.length) throw new PublicError('Some details are missing: ' + missing.join(', '));
  if (invalid.length) throw new PublicError('Please check these details: ' + invalid.join(', '));
  return out;
}

function validIsoDate_(s) {
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] && +m[1] >= 1900 && +m[1] <= 2100;
}

/** Honeypot: bots fill every field. Treated as a failed submission (no record, no fake success). */
function checkHoneypot_(fields) {
  if (fields && fields[HONEYPOT_FIELD] && String(fields[HONEYPOT_FIELD]).trim()) {
    console.warn('Honeypot triggered');
    throw new PublicError('Your submission could not be processed. Please contact us on WhatsApp.');
  }
}

/* ---------------- Abuse protection (CacheService) ---------------- */

function hash_(s) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)).slice(0, 32);
}

/** Simple fixed-window counter. Throws when the limit is exceeded. */
function rateLimit_(key, limit, windowSec) {
  const cache = CacheService.getScriptCache();
  const bucket = Math.floor(Date.now() / (windowSec * 1000));
  const k = 'rl:' + key + ':' + bucket;
  const n = Number(cache.get(k) || 0) + 1;
  cache.put(k, String(n), windowSec + 5);
  if (n > limit) throw new PublicError('There have been too many submissions in a short time. Please try again in a few minutes.');
}

/** Returns a previously stored result for this idempotency key, if any. */
function recallSubmission_(key) {
  if (!key) return null;
  const v = CacheService.getScriptCache().get('sub:' + key);
  try { return v ? JSON.parse(v) : null; } catch (e) { return null; }
}
function rememberSubmission_(key, result, ttlSec) {
  if (!key) return;
  CacheService.getScriptCache().put('sub:' + key, JSON.stringify(result), Math.min(21600, ttlSec || 21600));
}
function submissionKey_(meta) {
  const id = meta && meta.submissionId;
  return id && /^[A-Za-z0-9-]{8,64}$/.test(String(id)) ? hash_('id:' + id) : '';
}

/* ---------------- Uploaded file checks ---------------- */

// Checks the real file signature ("magic bytes"), not just the declared MIME type.
function sniffType_(bytes) {
  const b = i => (bytes[i] || 0) & 0xFF;
  if (b(0) === 0xFF && b(1) === 0xD8 && b(2) === 0xFF) return 'image/jpeg';
  if (b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4E && b(3) === 0x47) return 'image/png';
  if (b(0) === 0x52 && b(1) === 0x49 && b(2) === 0x46 && b(3) === 0x46 && b(8) === 0x57 && b(9) === 0x45 && b(10) === 0x42 && b(11) === 0x50) return 'image/webp';
  if (b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46) return 'application/pdf';
  return '';
}

function decodeUpload_(key, file) {
  if (!file || typeof file !== 'object' || typeof file.data !== 'string') throw new PublicError(FILE_KEYS[key] + ' could not be read. Please upload it again.');
  const declared = String(file.type || '');
  if (ALLOWED_TYPES.indexOf(declared) === -1) throw new PublicError(FILE_KEYS[key] + ': please use a JPG, PNG, WebP image or a PDF.');
  // Base64 is ~4/3 of the binary size: reject oversize uploads before decoding.
  if (file.data.length > Math.ceil(CONFIG.MAX_FILE_MB * 1024 * 1024 * 4 / 3) + 16) throw new PublicError(FILE_KEYS[key] + ' is larger than ' + CONFIG.MAX_FILE_MB + 'MB.');
  let bytes;
  try { bytes = Utilities.base64Decode(file.data); } catch (e) { throw new PublicError(FILE_KEYS[key] + ' could not be read. Please upload it again.'); }
  if (!bytes || !bytes.length) throw new PublicError(FILE_KEYS[key] + ' is empty.');
  if (bytes.length > CONFIG.MAX_FILE_MB * 1024 * 1024) throw new PublicError(FILE_KEYS[key] + ' is larger than ' + CONFIG.MAX_FILE_MB + 'MB.');
  const actual = sniffType_(bytes);
  if (!actual || actual !== declared) throw new PublicError(FILE_KEYS[key] + ' does not look like a valid ' + (declared === 'application/pdf' ? 'PDF' : 'image') + ' file.');
  return { bytes: bytes, type: actual };
}

/** Participant documents must never be link-shared. Removes any "anyone with the link" access. */
function makePrivate_(file) {
  try { file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (e) { console.warn('setSharing failed: ' + (e && e.message)); }
  return file;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------------- Public info (tempat & QR) ---------------- */

function getPublicInfo() {
  const out = { seatsTaken: 0, total: CONFIG.TOTAL_SEATS, qr: '' };
  try {
    const sh = getSheet_();
    const n = sh.getLastRow() - 1;
    if (n > 0) {
      const statusCol = colIndex_('_status');
      const statuses = sh.getRange(2, statusCol, n, 1).getValues().flat();
      out.seatsTaken = statuses.filter(s => s && s !== CONFIG.CANCELLED_STATUS && s !== 'Senarai menunggu').length;
    }
  } catch (e) {}
  try {
    if (CONFIG.QR_FILE_ID) {
      const cache = CacheService.getScriptCache();
      let qr = cache.get('qr');
      if (!qr) {
        const blob = DriveApp.getFileById(CONFIG.QR_FILE_ID).getBlob();
        qr = 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
        if (qr.length < 90000) cache.put('qr', qr, 21600);
      }
      out.qr = qr;
    }
  } catch (e) {}
  return out;
}

/* ---------------- Hantar pendaftaran ---------------- */

/**
 * Journey with Purpose registration. Request format is unchanged:
 *   { fields: {...public fields...}, files: { passport, photo, vaccine?, receipt }, meta?: { submissionId? } }
 * Returns { ok: true, ref } or { ok: false, error } (also when called through google.script.run).
 */
function submitRegistration(payload) {
  try {
    return submitRegistration_(payload);
  } catch (err) {
    return { ok: false, error: publicMessage_(err) };
  }
}

function submitRegistration_(payload) {
  if (!payload || typeof payload !== 'object') throw new PublicError('Invalid request.');
  const rawFields = payload.fields;
  const files = payload.files || {};
  if (typeof files !== 'object' || Array.isArray(files)) throw new PublicError('Invalid request.');

  // 1. Strict allowlist + validation. Internal "_" columns can never come from the visitor.
  checkHoneypot_(rawFields);
  const f = validateFields_(rawFields, JOURNEY_FIELD_RULES, { extra: [HONEYPOT_FIELD] });
  f.passportNo = f.passportNo.toUpperCase();
  if (Object.keys(files).some(k => JOURNEY_FILE_KEYS.indexOf(k) === -1)) throw new PublicError('Unexpected file in request.');
  if (!files.passport || !files.photo || !files.receipt) throw new PublicError('Required documents have not been uploaded.');

  // 2. Decode and verify every file BEFORE anything is written.
  const decoded = {};
  JOURNEY_FILE_KEYS.forEach(k => { if (files[k]) decoded[k] = decodeUpload_(k, files[k]); });

  // 3. Duplicate protection: retry with the same submissionId, or identical person within the window.
  const meta = payload.meta || {};
  const subKey = submissionKey_(meta);
  const fpKey = hash_('journey:' + f.email.toLowerCase() + '|' + f.passportNo.replace(/\W/g, '') + '|' + f.icNo.replace(/\W/g, ''));
  const prior = recallSubmission_(subKey) || recallSubmission_(fpKey);
  if (prior && prior.ref) return { ok: true, ref: prior.ref, duplicate: true };

  rateLimit_('journey', CONFIG.RATE_JOURNEY_PER_10MIN, 600);
  rateLimit_('journey-email:' + hash_(f.email.toLowerCase()), CONFIG.RATE_PER_EMAIL_PER_HOUR, 3600);

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    // Re-check inside the lock (two identical requests may arrive together).
    const again = recallSubmission_(subKey) || recallSubmission_(fpKey);
    if (again && again.ref) return { ok: true, ref: again.ref, duplicate: true };

    const sh = getSheet_();
    const row = sh.getLastRow() + 1;
    const ref = CONFIG.REF_PREFIX + String(nextRefNo_(sh)).padStart(3, '0');

    const parent = folder_();
    const safeName = safeName_(f.fullName);

    const links = {};
    Object.keys(decoded).forEach(k => {
      const d = decoded[k];
      const ext = d.type === 'application/pdf' ? '.pdf' : d.type === 'image/png' ? '.png' : d.type === 'image/webp' ? '.webp' : '.jpg';
      const blob = Utilities.newBlob(d.bytes, d.type, ref + ' - ' + safeName + ' - ' + FILE_KEYS[k] + ext);
      links[k] = makePrivate_(docFolder_(k).createFile(blob)).getUrl();
    });

    // The visitor's amount is a CLAIM (amountPaid). Verified amount and balance are set only
    // by the admin "Sahkan bayaran" workflow, so the balance starts from verified = 0.
    const paid = Number(String(f.amountPaid).replace(/[^\d.]/g, '')) || 0;
    const values = {
      _ts: new Date(),
      _ref: ref,
      _status: 'Menunggu semakan',
      _balance: CONFIG.PRICE,
      _f_passport: links.passport || '',
      _f_photo: links.photo || '',
      _f_vaccine: links.vaccine || 'Akan dihantar kemudian',
      _f_receipt: links.receipt || '',
      _folder: parent.getUrl(),
      _note: ''
    };

    const rowValues = COLUMNS.map(([, key]) => {
      if (key in values) return values[key];
      if (key.charAt(0) === '_') return '';          // admin-managed: never from the request
      return clean_(f[key]);
    });

    sh.getRange(row, 1, 1, COLUMNS.length).setNumberFormat('@');
    sh.getRange(row, 1, 1, COLUMNS.length).setValues([rowValues]);
    sh.getRange(row, colIndex_('_ts')).setNumberFormat('dd/mm/yyyy hh:mm');
    sh.getRange(row, colIndex_('_balance')).setNumberFormat('#,##0');
    SpreadsheetApp.flush();

    const result = { ok: true, ref: ref };
    rememberSubmission_(subKey, result);
    rememberSubmission_(fpKey, result, CONFIG.DUP_WINDOW_SEC);

    // Emails show the claimed amount and the balance expected once it is verified.
    const info = { ref, f, paid, balance: Math.max(0, CONFIG.PRICE - paid), folderUrl: parent.getUrl(), links };
    try { if (CONFIG.SEND_CONFIRMATION && f.email) sendConfirmation_(info); } catch (e) { console.warn('Participant email failed for ' + ref + ': ' + (e && e.message)); }
    try { if (CONFIG.ADMIN_EMAILS) sendAdmin_(info); } catch (e) { console.warn('Admin email failed for ' + ref + ': ' + (e && e.message)); }

    return result;
  } finally {
    lock.releaseLock();
  }
}

/* =====================================================================
 *  EVENT REGISTRATION (Nisa' Al-Fajr)
 *  { action: 'register_event', fields: { track, joinMode, country, countryOther?, city, editionId?,
 *    fullName, email, phone, consent, website? }, meta?: { submissionId?, page? } }
 *  → { ok: true, ref, type: 'Sign-up'|'Registration'|'Interest', status, duplicate?, emailed }
 *  Sign-up      = joins Tilawah Together and/or Qiyam (online, or offline when venues are set)
 *  Registration = also asks for a confirmed offline qiyam night (edition mode 'register')
 *  Interest     = also asks for an offline qiyam night whose details are not final
 *  No payment records are created: pricing/payment for events is not approved yet.
 * ===================================================================== */

function registerEvent(payload) {
  try {
    return registerEvent_(payload);
  } catch (err) {
    return { ok: false, error: publicMessage_(err) };
  }
}

function findEdition_(id) {
  for (let i = 0; i < EVENT_EDITIONS.length; i++) if (EVENT_EDITIONS[i].id === id) return EVENT_EDITIONS[i];
  return null;
}

function registerEvent_(payload) {
  if (!payload || typeof payload !== 'object') throw new PublicError('Invalid request.');
  checkHoneypot_(payload.fields);
  const f = validateFields_(payload.fields, EVENT_FIELD_RULES, { extra: [HONEYPOT_FIELD] });

  const prog = EVENT_PROGRAMMES['nisa-al-fajr'];
  const other = f.country === EVENT_OTHER_COUNTRY;
  if (!other && !Object.prototype.hasOwnProperty.call(prog.countries, f.country)) throw new PublicError('Please choose a valid country.');
  if (other && f.countryOther.length < 2) throw new PublicError('Please type the country you live in.');
  const countryName = other ? f.countryOther : f.country;

  // An offline qiyam night is optional; when given, it must match the server configuration exactly.
  let ed = null;
  if (f.editionId) {
    ed = findEdition_(f.editionId);
    if (!ed) throw new PublicError('This qiyam night is not available. Please refresh the page and choose again.');
    if (ed.country !== f.country) throw new PublicError('The selected qiyam night does not belong to the selected country.');
    if (f.track === 'Tilawah' || f.joinMode === 'Online') throw new PublicError('A qiyam night can only be chosen with Qiyam, offline or either.');
    if (ed.start && Date.now() >= Date.parse(ed.start)) throw new PublicError('Registration for this qiyam night has closed.');
  }

  const email = f.email.toLowerCase();
  const meta = payload.meta || {};
  const subKey = submissionKey_(meta);
  const prior = recallSubmission_(subKey);
  if (prior && prior.ref) return Object.assign({}, prior, { duplicate: true });

  rateLimit_('event', CONFIG.RATE_EVENT_PER_10MIN, 600);
  rateLimit_('event-email:' + hash_(email), CONFIG.RATE_PER_EMAIL_PER_HOUR, 3600);

  const type = !ed ? 'Sign-up' : ed.mode === 'register' ? 'Registration' : 'Interest';
  const status = type === 'Interest' ? 'Interest registered' : 'New';

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = getEventSheet_();

    // One active record per email per choice (programme + qiyam night).
    const existing = findEventRegistration_(sh, email, f.track, ed ? ed.id : '');
    if (existing) {
      const dup = { ok: true, ref: existing.ref, type: existing.type || type, status: existing.status, duplicate: true, emailed: false };
      rememberSubmission_(subKey, dup);
      return dup;
    }

    const code = other ? prog.otherCode : prog.countries[f.country];
    const ref = nextEventRef_(sh, prog.refPrefix + '-' + code + '-');
    const now = new Date();
    const record = {
      recordId: Utilities.getUuid(),
      ref: ref,
      submittedAt: now,
      programme: prog.name,
      track: EVENT_TRACK_NAMES[f.track],
      joinMode: f.joinMode,
      country: countryName,
      city: f.city,
      editionId: ed ? ed.id : '',
      editionLabel: ed ? ed.label : '',
      editionDates: ed ? ed.dates : '',
      venue: ed ? (ed.venue || 'To be announced') : '',
      type: type,
      status: status,
      fullName: f.fullName,
      email: email,
      phone: f.phone,
      consent: 'Yes',
      consentVersion: CONFIG.EVENT_CONSENT_VERSION,
      sourcePage: String(meta.page || '').slice(0, 120),
      adminNotes: '',
      updatedAt: now
    };
    const row = sh.getLastRow() + 1;
    const vals = EVENT_COLUMNS.map(([, k]) => (record[k] instanceof Date || typeof record[k] === 'number') ? record[k] : clean_(record[k]));
    sh.getRange(row, 1, 1, EVENT_COLUMNS.length).setNumberFormat('@');
    sh.getRange(row, 1, 1, EVENT_COLUMNS.length).setValues([vals]);
    sh.getRange(row, eventCol_('submittedAt')).setNumberFormat('dd/mm/yyyy hh:mm');
    sh.getRange(row, eventCol_('updatedAt')).setNumberFormat('dd/mm/yyyy hh:mm');
    SpreadsheetApp.flush();

    let emailed = false;
    try { if (CONFIG.EVENT_SEND_CONFIRMATION) { sendEventConfirmation_(record, ed); emailed = true; } } catch (e) { console.warn('Event email failed for ' + ref + ': ' + (e && e.message)); }
    try { if (CONFIG.EVENT_NOTIFY_ADMIN && CONFIG.ADMIN_EMAILS) sendEventAdmin_(record, ed); } catch (e) { console.warn('Event admin email failed for ' + ref + ': ' + (e && e.message)); }

    const result = { ok: true, ref: ref, type: type, status: status, emailed: emailed };
    rememberSubmission_(subKey, result);
    return result;
  } finally {
    lock.releaseLock();
  }
}

function eventCol_(key) { return EVENT_COLUMNS.findIndex(c => c[1] === key) + 1; }

function getEventSheet_() {
  const ss = SpreadsheetApp.openById(sheetId_());
  let sh = ss.getSheetByName(CONFIG.EVENT_SHEET_NAME);
  const headers = EVENT_COLUMNS.map(c => c[0]);
  if (!sh) {
    sh = ss.insertSheet(CONFIG.EVENT_SHEET_NAME);
    sh.getRange(1, 1, 1, headers.length).setValues([headers])
      .setFontWeight('bold').setBackground('#3A1240').setFontColor('#FFF6EF').setVerticalAlignment('middle');
    sh.setFrozenRows(1);
    sh.setFrozenColumns(2);
    sh.setRowHeight(1, 34);
    sh.setColumnWidths(1, headers.length, 150);
    const rule = SpreadsheetApp.newDataValidation().requireValueInList(EVENT_STATUSES, true).setAllowInvalid(false).build();
    sh.getRange(2, eventCol_('status'), 999, 1).setDataValidation(rule);
  } else if (sh.getLastColumn() < headers.length || sh.getRange(1, 1, 1, headers.length).getValues()[0].some((h, i) => h !== headers[i])) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#3A1240').setFontColor('#FFF6EF');
  }
  repairStatusDropdown_(sh, headers.length, eventCol_('status'), EVENT_STATUSES);
  return sh;
}

/**
 * Keeps the Status dropdown on the Status column only.
 * The tab was first created with fewer columns (Status was column K). When Track, Join mode and City were added,
 * Status moved to column N but its dropdown stayed on K, which now holds "Edition dates": every registration
 * for a qiyam night was then refused by Google Sheets. This removes a status dropdown found on any other column
 * and puts it back on Status. Runs once per tab layout (remembered in Script Properties), so it costs nothing later.
 */
function repairStatusDropdown_(sh, width, statusCol, statuses) {
  const props = PropertiesService.getScriptProperties();
  const key = 'DV_FIXED_' + sh.getName() + '_' + width + '_' + statusCol;
  if (props.getProperty(key)) return;
  const rows = Math.max(sh.getMaxRows() - 1, 1);
  const first = sh.getRange(2, 1, 1, width).getDataValidations()[0];
  for (let c = 1; c <= width; c++) {
    const rule = first[c - 1];
    if (c === statusCol || !rule || rule.getCriteriaType() !== SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST) continue;
    const values = rule.getCriteriaValues()[0] || [];
    // Only a status list is removed; dropdowns an admin added to other columns stay.
    if (values.length && values.every(v => statuses.indexOf(v) >= 0)) sh.getRange(2, c, rows, 1).clearDataValidations();
  }
  const rule = SpreadsheetApp.newDataValidation().requireValueInList(statuses, true).setAllowInvalid(false).build();
  sh.getRange(2, statusCol, rows, 1).setDataValidation(rule);
  props.setProperty(key, new Date().toISOString());
  console.log('Status dropdown checked on ' + sh.getName());
}

function findEventRegistration_(sh, email, track, editionId) {
  const n = sh.getLastRow() - 1;
  if (n < 1) return null;
  const data = sh.getRange(2, 1, n, EVENT_COLUMNS.length).getValues();
  const ci = k => eventCol_(k) - 1;
  for (let i = 0; i < data.length; i++) {
    const r = data[i];
    if (String(r[ci('email')]).toLowerCase() === email && String(r[ci('track')]) === EVENT_TRACK_NAMES[track] &&
        String(r[ci('editionId')]) === editionId && r[ci('status')] !== 'Cancelled') {
      return { ref: r[ci('ref')], type: r[ci('type')], status: r[ci('status')] };
    }
  }
  return null;
}

/**
 * Next reference for a prefix such as "NAF-MY-": max(stored counter, highest number in the sheet) + 1.
 * Must be called while holding the script lock. Row numbers are never used as identifiers.
 */
function nextEventRef_(sh, prefix) {
  const props = PropertiesService.getScriptProperties();
  const pk = 'SEQ_' + prefix;
  let max = Number(props.getProperty(pk) || 0);
  const n = sh.getLastRow() - 1;
  if (n > 0) {
    sh.getRange(2, eventCol_('ref'), n, 1).getValues().forEach(([r]) => {
      const s = String(r);
      if (s.indexOf(prefix) === 0) max = Math.max(max, Number(s.slice(prefix.length)) || 0);
    });
  }
  const next = max + 1;
  props.setProperty(pk, String(next));
  return prefix + String(next).padStart(4, '0');
}

function sendEventConfirmation_(r, ed) {
  const wa = 'https://wa.me/' + CONFIG.EVENT_WHATSAPP;
  const html =
    '<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;background:#FFF6EF;border:1px solid #F0D3C3;border-radius:18px;overflow:hidden">' +
    '<div style="background:#3A1240;color:#FFF6EF;padding:26px;text-align:center">' +
    '<div style="letter-spacing:4px;font-size:12px;color:#FBB72B">SIRAH ACADEMY</div>' +
    '<div style="font-size:28px;margin-top:6px;font-weight:bold">' + esc_(r.programme) + '</div></div>' +
    '<div style="padding:26px;color:#3A1240;font-size:15px;line-height:1.6">' +
    '<p>Assalamualaikum ' + esc_(r.fullName) + ',</p>' +
    '<p>Thank you for joining. Our team will message you on WhatsApp and add you to a group that matches your choice and location.</p>' +
    (r.type === 'Registration'
      ? '<p>You also asked for a place at an offline qiyam night. We will contact you to confirm your place.</p>'
      : r.type === 'Interest'
        ? '<p>You also registered interest in an offline qiyam night. Its details are not final yet, so this is <b>not a confirmed place</b>. We will tell you once they are confirmed.</p>'
        : '') +
    '<p style="text-align:center;margin:22px 0"><span style="border:1px dashed #D98A0B;border-radius:10px;padding:10px 18px;letter-spacing:2px;font-weight:bold">Reference: ' + esc_(r.ref) + '</span></p>' +
    '<table style="width:100%;font-size:14px;border-collapse:collapse">' +
    row_('Programme', r.track) + row_('Join', r.joinMode) + row_('Location', r.city + ', ' + r.country) +
    (ed ? row_('Qiyam night', r.editionLabel) + row_('Dates', r.editionDates) + row_('Venue', r.venue) + row_('Time', ed.time) : '') + '</table>' +
    countryVenueHtml_(r) +
    telegramHtml_(CONFIG.EVENT_TELEGRAM, "Nisa' Al-Fajr", '#3A1240') +
    '<p>Nisa\' Al-Fajr is free: there is nothing to pay.</p>' +
    '<p>Questions? Message Ameera on <a href="' + wa + '" style="color:#3A1240">WhatsApp</a>.</p>' +
    '<p>— The Sirah Academy team</p></div></div>';
  sendMail_({ to: r.email, subject: 'Welcome to ' + r.programme + ' · ' + r.ref, htmlBody: html, name: 'Sirah Academy' });
}

/** "Join the Telegram group" box for confirmation emails. Empty when no link is set. */
function telegramHtml_(url, name, color) {
  if (!/^https:\/\/t\.me\//.test(String(url || ''))) return '';
  return '<p style="text-align:center;margin:20px 0"><a href="' + esc_(url) + '" style="display:inline-block;background:#1A75A8;color:#fff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:999px">Join the ' + esc_(name) + ' Telegram group</a><br>' +
    '<span style="font-size:13px;color:' + color + '">Updates and reminders are shared there.</span></p>';
}

/** Venue, full address and local contact for offline joiners in a country listed in EVENT_COUNTRY_INFO. */
function countryVenueHtml_(r) {
  const c = EVENT_COUNTRY_INFO[r.country];
  if (!c || (r.joinMode === 'Online' && !r.editionId)) return '';
  const props = PropertiesService.getScriptProperties();
  const address = props.getProperty(c.addressProp) || '';
  const maps = props.getProperty(c.mapsProp) || '';
  const where = address
    ? esc_(address) + (/^https:\/\//.test(maps) ? '<br><a href="' + esc_(maps) + '" style="color:#3A1240">Open in Google Maps</a>' : '')
    : 'We will send you the full address on WhatsApp.';
  return '<div style="margin:18px 0;padding:14px 16px;border-radius:10px;background:#FFF6EC;border:1px solid #F3D9B1">' +
    '<b>Offline venue in ' + esc_(r.country) + ': ' + esc_(c.venue) + '</b><br>' + where +
    '<br>Contact: ' + esc_(c.contactName) + ', <a href="https://wa.me/' + c.contactWa + '" style="color:#3A1240">' + esc_(c.contactPhone) + '</a> (WhatsApp)</div>';
}

function sendEventAdmin_(r, ed) {
  const html = '<div style="font-family:Arial,sans-serif;font-size:14px">' +
    '<h2 style="color:#3A1240">' + esc_(r.programme) + ': ' + esc_(r.type) + ' ' + esc_(r.ref) + '</h2><table style="border-collapse:collapse">' +
    row_('Nama', r.fullName) + row_('E-mel', r.email) + row_('WhatsApp', r.phone) +
    row_('Program', r.track) + row_('Cara', r.joinMode) + row_('Lokasi', r.city + ', ' + r.country) +
    (ed ? row_('Malam qiyam', r.editionId + ' · ' + r.editionLabel + ' · ' + r.editionDates) : '') + '</table>' +
    '<p><a href="https://docs.google.com/spreadsheets/d/' + sheetId_() + '">Buka Sheet</a> (tab "' + esc_(CONFIG.EVENT_SHEET_NAME) + '")</p></div>';
  sendMail_({ to: CONFIG.ADMIN_EMAILS, subject: r.programme + ' ' + r.type + ' ' + r.ref + ' · ' + r.fullName, htmlBody: html, name: 'Borang Sirah Academy' });
}

/* =====================================================================
 *  SEMBANG SIRAH REGISTRATION (paid evening classes, physical or online)
 *  { action: 'register_sembang', fields: { joinMode, package, sessions, fullName, email, phone,
 *    occupation?, heardFrom?, hopes?, consent, website? }, files: { receipt }, meta?: { submissionId?, page? } }
 *  → { ok: true, ref, amount, sessions, status, duplicate?, emailed }
 *  The price is worked out here from the package, join mode and sessions; the visitor never sends it.
 *  Keep SEMBANG_SESSIONS / SEMBANG_PRICES / SEMBANG_BUNDLE identical to SEMBANG in assets/js/data/programmes.js.
 * ===================================================================== */
const SEMBANG_SESSIONS = [
  { id: 'SS-1', no: 1, date: '4 December 2026', title: 'Reclaim Your Heart', start: '2026-12-04T20:00:00+08:00' },
  { id: 'SS-2', no: 2, date: '15 January 2027', title: 'Prepare Your Soul', start: '2027-01-15T20:00:00+08:00' },
  { id: 'SS-3', no: 3, date: '13 February 2027', title: 'Live Your Ramadan', start: '2027-02-13T20:00:00+08:00' }
];
const SEMBANG_JOIN_MODES = ['Physical', 'Online'];
const SEMBANG_PRICES = { Physical: { bundle: 159, single: 89 }, Online: { bundle: 129, single: 69 } };
const SEMBANG_BUNDLE = { sessions: ['SS-2', 'SS-3'], until: '2027-01-15T20:00:00+08:00' };
const SEMBANG_PACKAGE_NAMES = { 'BUNDLE-2': '2-session bundle (Sessions 2 & 3)', SINGLE: 'Single class' };
const SEMBANG_HEARD = ['Instagram', 'TikTok', 'Facebook', 'Telegram', 'Threads', 'Friends / Family', 'Other'];
const SEMBANG_FIELD_RULES = {
  joinMode:   { req: true, oneOf: SEMBANG_JOIN_MODES },
  package:    { req: true, oneOf: ['BUNDLE-2', 'SINGLE'] },
  sessions:   { max: 20, re: /^SS-[1-3](,SS-[1-3]){0,2}$/ },
  fullName:   { req: true, max: 100, min: 2 },
  email:      { req: true, email: true },
  phone:      { req: true, phone: true },
  occupation: { max: 120 },
  heardFrom:  { oneOf: SEMBANG_HEARD },
  hopes:      { max: 1000 },
  consent:    { req: true, bool: true }
};
const SEMBANG_STATUSES = ['Pending check', 'Imported from form', 'Payment verified', 'Cancelled'];
const SEMBANG_COLUMNS = [
  ['Reference', 'ref'],
  ['Submitted at', 'submittedAt'],
  ['Channel', 'channel'],
  ['Status', 'status'],
  ['Full name', 'fullName'],
  ['WhatsApp', 'phone'],
  ['Email', 'email'],
  ['Occupation / institution', 'occupation'],
  ['Heard about us', 'heardFrom'],
  ['Join mode', 'joinMode'],
  ['Package', 'packageName'],
  ['Sessions', 'sessionsText'],
  ['Amount (RM)', 'amount'],
  ['Payment slip', 'slip'],
  ['Hoodie size', 'hoodie'],
  ['Hopes', 'hopes'],
  ['Consent', 'consent'],
  ['Admin notes', 'adminNotes'],
  ['Record ID', 'recordId'],
  ['Import key', 'importKey'],
  ['Updated at', 'updatedAt']
];

function registerSembang(payload) {
  try {
    return registerSembang_(payload);
  } catch (err) {
    return { ok: false, error: publicMessage_(err) };
  }
}

function sembangSessionsText_(ids) {
  return ids.map(id => { const s = SEMBANG_SESSIONS.filter(x => x.id === id)[0]; return 'Session ' + s.no + ' · ' + s.date + ' · ' + s.title; }).join('\n');
}

/** Works out sessions and price from the visitor's choice. Throws a PublicError when the choice is not allowed. */
function sembangQuote_(f, now) {
  const prices = SEMBANG_PRICES[f.joinMode];
  let ids;
  if (f.package === 'BUNDLE-2') {
    if (now >= Date.parse(SEMBANG_BUNDLE.until)) throw new PublicError('The 2-session bundle has closed. Please choose single classes.');
    ids = SEMBANG_BUNDLE.sessions.slice();
  } else {
    ids = String(f.sessions || '').split(',').filter(Boolean);
    if (!ids.length) throw new PublicError('Please choose at least one session.');
    if (ids.some((id, i) => ids.indexOf(id) !== i)) throw new PublicError('Please check these details: sessions');
  }
  ids.sort();
  ids.forEach(id => {
    const s = SEMBANG_SESSIONS.filter(x => x.id === id)[0];
    if (!s) throw new PublicError('Please check these details: sessions');
    if (now >= Date.parse(s.start)) throw new PublicError('Registration for Session ' + s.no + ' (' + s.title + ') has closed.');
  });
  const amount = f.package === 'BUNDLE-2' ? prices.bundle : prices.single * ids.length;
  return { ids: ids, amount: amount };
}

function registerSembang_(payload) {
  if (!payload || typeof payload !== 'object') throw new PublicError('Invalid request.');
  checkHoneypot_(payload.fields);
  const f = validateFields_(payload.fields, SEMBANG_FIELD_RULES, { extra: [HONEYPOT_FIELD] });
  const files = payload.files || {};
  if (typeof files !== 'object' || Array.isArray(files) || Object.keys(files).some(k => k !== 'receipt')) throw new PublicError('Unexpected file in request.');
  if (!files.receipt) throw new PublicError('Please upload your payment slip.');

  const q = sembangQuote_(f, Date.now());
  const slip = decodeUpload_('receipt', files.receipt);   // verified before anything is written

  const email = f.email.toLowerCase();
  const meta = payload.meta || {};
  const subKey = submissionKey_(meta);
  const prior = recallSubmission_(subKey);
  if (prior && prior.ref) return Object.assign({}, prior, { duplicate: true });

  rateLimit_('sembang', CONFIG.RATE_JOURNEY_PER_10MIN, 600);
  rateLimit_('sembang-email:' + hash_(email), CONFIG.RATE_PER_EMAIL_PER_HOUR, 3600);

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = getSembangSheet_();
    const sessionsText = sembangSessionsText_(q.ids);

    // Same person (email + name), same sessions, not cancelled → return the first reference.
    const existing = findSembangRegistration_(sh, email, f.fullName, sessionsText);
    if (existing) {
      const dup = { ok: true, ref: existing.ref, amount: existing.amount, status: existing.status, duplicate: true, emailed: false };
      rememberSubmission_(subKey, dup);
      return dup;
    }

    const ref = nextSembangRef_(sh);
    const ext = slip.type === 'application/pdf' ? '.pdf' : slip.type === 'image/png' ? '.png' : slip.type === 'image/webp' ? '.webp' : '.jpg';
    const file = makePrivate_(sembangFolder_().createFile(Utilities.newBlob(slip.bytes, slip.type, ref + ' - ' + safeName_(f.fullName) + ' - Payment slip' + ext)));
    const now = new Date();
    const record = {
      ref: ref, submittedAt: now, channel: 'Website', status: 'Pending check',
      fullName: f.fullName, phone: f.phone, email: email, occupation: f.occupation, heardFrom: f.heardFrom,
      joinMode: f.joinMode, packageName: SEMBANG_PACKAGE_NAMES[f.package] + ' · ' + f.joinMode.toLowerCase(),
      sessionsText: sessionsText, amount: q.amount, slip: file.getUrl(), hoodie: '', hopes: f.hopes,
      consent: 'Yes', adminNotes: '', recordId: Utilities.getUuid(), importKey: '', updatedAt: now
    };
    writeSembangRow_(sh, record);

    let emailed = false;
    try { sendSembangConfirmation_(record); emailed = true; } catch (e) { console.warn('Sembang email failed for ' + ref + ': ' + (e && e.message)); }
    try { if (CONFIG.ADMIN_EMAILS) sendSembangAdmin_(record); } catch (e) { console.warn('Sembang admin email failed for ' + ref + ': ' + (e && e.message)); }

    const result = { ok: true, ref: ref, amount: q.amount, sessions: q.ids, status: record.status, emailed: emailed };
    rememberSubmission_(subKey, result);
    return result;
  } finally {
    lock.releaseLock();
  }
}

function semCol_(key) { return SEMBANG_COLUMNS.findIndex(c => c[1] === key) + 1; }

function writeSembangRow_(sh, record) {
  const row = sh.getLastRow() + 1;
  const vals = SEMBANG_COLUMNS.map(([, k]) => (record[k] instanceof Date || typeof record[k] === 'number') ? record[k] : clean_(record[k]));
  sh.getRange(row, 1, 1, SEMBANG_COLUMNS.length).setNumberFormat('@');
  sh.getRange(row, 1, 1, SEMBANG_COLUMNS.length).setValues([vals]);
  sh.getRange(row, semCol_('submittedAt')).setNumberFormat('dd/mm/yyyy hh:mm');
  sh.getRange(row, semCol_('updatedAt')).setNumberFormat('dd/mm/yyyy hh:mm');
  sh.getRange(row, semCol_('amount')).setNumberFormat('#,##0');
  SpreadsheetApp.flush();
}

function getSembangSheet_() {
  const ss = SpreadsheetApp.openById(sheetId_());
  let sh = ss.getSheetByName(CONFIG.SEMBANG_SHEET_NAME);
  const headers = SEMBANG_COLUMNS.map(c => c[0]);
  if (!sh) {
    sh = ss.insertSheet(CONFIG.SEMBANG_SHEET_NAME);
    sh.getRange(1, 1, 1, headers.length).setValues([headers])
      .setFontWeight('bold').setBackground('#5E1226').setFontColor('#FFF6EF').setVerticalAlignment('middle');
    sh.setFrozenRows(1);
    sh.setFrozenColumns(1);
    sh.setRowHeight(1, 34);
    sh.setColumnWidths(1, headers.length, 150);
    const rule = SpreadsheetApp.newDataValidation().requireValueInList(SEMBANG_STATUSES, true).setAllowInvalid(false).build();
    sh.getRange(2, semCol_('status'), 999, 1).setDataValidation(rule);
  } else if (sh.getLastColumn() < headers.length || sh.getRange(1, 1, 1, headers.length).getValues()[0].some((h, i) => h !== headers[i])) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#5E1226').setFontColor('#FFF6EF');
  }
  return sh;
}

function findSembangRegistration_(sh, email, fullName, sessionsText) {
  const n = sh.getLastRow() - 1;
  if (n < 1) return null;
  const data = sh.getRange(2, 1, n, SEMBANG_COLUMNS.length).getValues();
  const ci = k => semCol_(k) - 1;
  const name = String(fullName).trim().toLowerCase();
  for (let i = 0; i < data.length; i++) {
    const r = data[i];
    if (String(r[ci('email')]).toLowerCase() === email && String(r[ci('fullName')]).trim().toLowerCase() === name &&
        String(r[ci('sessionsText')]) === sessionsText && r[ci('status')] !== 'Cancelled') {
      return { ref: r[ci('ref')], amount: r[ci('amount')], status: r[ci('status')] };
    }
  }
  return null;
}

/** Next "SEM-0001" style reference. Must be called while holding the script lock. */
function nextSembangRef_(sh) {
  const prefix = 'SEM-';
  const props = PropertiesService.getScriptProperties();
  let max = Number(props.getProperty('SEQ_' + prefix) || 0);
  const n = sh.getLastRow() - 1;
  if (n > 0) sh.getRange(2, semCol_('ref'), n, 1).getValues().forEach(([r]) => {
    const s = String(r);
    if (s.indexOf(prefix) === 0) max = Math.max(max, Number(s.slice(prefix.length)) || 0);
  });
  props.setProperty('SEQ_' + prefix, String(max + 1));
  return prefix + String(max + 1).padStart(4, '0');
}

/** Private Drive folder for Sembang Sirah payment slips (separate from the travel documents). */
function sembangFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('SEM_FOLDER_ID');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  const f = DriveApp.createFolder(CONFIG.SEMBANG_FOLDER_NAME);
  props.setProperty('SEM_FOLDER_ID', f.getId());
  return f;
}

function sendSembangConfirmation_(r) {
  const wa = 'https://wa.me/' + CONFIG.WHATSAPP;
  const html =
    '<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;background:#FBF5EE;border:1px solid #D9B76E;border-radius:18px;overflow:hidden">' +
    '<div style="background:#5E1226;color:#FFF4E8;padding:26px;text-align:center">' +
    '<div style="letter-spacing:4px;font-size:12px;color:#D9B76E">SIRAH ACADEMY</div>' +
    '<div style="font-size:28px;margin-top:6px;font-weight:bold">Sembang Sirah</div></div>' +
    '<div style="padding:26px;color:#3B2A2C;font-size:15px;line-height:1.6">' +
    '<p>Assalamualaikum ' + esc_(r.fullName) + ',</p>' +
    '<p>Thank you for registering. We have received your details and your payment slip. Our team will check the payment and confirm your place on WhatsApp.</p>' +
    '<p style="text-align:center;margin:22px 0"><span style="border:1px dashed #B8893B;border-radius:10px;padding:10px 18px;letter-spacing:2px;color:#5E1226;font-weight:bold">Reference: ' + esc_(r.ref) + '</span></p>' +
    '<table style="width:100%;font-size:14px;border-collapse:collapse">' +
    row_('Package', r.packageName) + row_('Sessions', r.sessionsText.replace(/\n/g, ' / ')) + row_('Amount', 'RM ' + r.amount) +
    row_('Join', r.joinMode === 'Online' ? 'Online (the link will be shared before the class)' : 'At Komunal Cafe, Bukit Rimau, Shah Alam · 8.00 PM – 10.00 PM') + '</table>' +
    telegramHtml_(CONFIG.SEMBANG_TELEGRAM, 'Sembang Sirah', '#5E1226') +
    '<p>Questions? Message Ameera on <a href="' + wa + '" style="color:#5E1226">WhatsApp</a>.</p>' +
    '<p>— The Sirah Academy team</p></div></div>';
  sendMail_({ to: r.email, subject: 'Sembang Sirah registration received · ' + r.ref, htmlBody: html, name: 'Sirah Academy' });
}

function sendSembangAdmin_(r) {
  const html = '<div style="font-family:Arial,sans-serif;font-size:14px">' +
    '<h2 style="color:#5E1226">Sembang Sirah: ' + esc_(r.ref) + '</h2><table style="border-collapse:collapse">' +
    row_('Nama', r.fullName) + row_('WhatsApp', r.phone) + row_('E-mel', r.email) + row_('Cara', r.joinMode) +
    row_('Pakej', r.packageName) + row_('Sesi', r.sessionsText.replace(/\n/g, ' / ')) + row_('Jumlah', 'RM ' + r.amount) + '</table>' +
    '<p><a href="' + esc_(r.slip) + '">Lihat slip bayaran</a> · <a href="https://docs.google.com/spreadsheets/d/' + sheetId_() + '">Buka Sheet</a> (tab "' + esc_(CONFIG.SEMBANG_SHEET_NAME) + '")</p></div>';
  sendMail_({ to: CONFIG.ADMIN_EMAILS, subject: 'Sembang Sirah ' + r.ref + ' · ' + r.fullName + ' · RM ' + r.amount, htmlBody: html, name: 'Borang Sirah Academy' });
}

/* ---------- Import the old Google Form responses (run from the Sheet menu; safe to run again) ---------- */

const SEMBANG_FORM_PACKAGES = [
  // [text in the old form starts with, package name, price, per class?]
  ['Package A', '3 classes · physical (Package A, with hoodie)', 250, false],
  ['Package B', 'Single class · physical (Package B)', 89, true],
  ['Package C', '3 classes · online (Package C)', 199, false],
  ['Package D', 'Single class · online (Package D)', 69, true]
];

function sembangFormSessions_(text) {
  const t = String(text || '');
  if (/all three/i.test(t)) return ['SS-1', 'SS-2', 'SS-3'];
  return SEMBANG_SESSIONS.filter(s => t.indexOf(s.date) > -1).map(s => s.id);
}

/**
 * Copies every response from the old Google Form sheet (CONFIG.SEMBANG_FORM_SHEET_ID) into the
 * "Sembang Sirah" tab. Rows already imported (same Import key) are skipped, so it can be run again
 * to pick up late responses. No emails are sent. Returns { added, skipped, flagged }.
 */
function importSembangFormResponses() {
  let src;
  try {
    const ss = SpreadsheetApp.openById(CONFIG.SEMBANG_FORM_SHEET_ID);
    src = ss.getSheetByName('Form Responses 1') || ss.getSheets()[0];
  } catch (e) {
    throw new Error('Tidak dapat buka Sheet borang lama. Pastikan akaun pemilik skrip ini boleh membuka fail tersebut (kongsi sebagai Viewer). ' + (e && e.message));
  }
  const values = src.getDataRange().getValues();
  if (values.length < 2) return { added: 0, skipped: 0, flagged: 0 };
  const head = values[0].map(h => String(h).trim().toLowerCase());
  const col = prefix => head.findIndex(h => h.indexOf(prefix) === 0);
  const C = {
    ts: col('timestamp'), name: col('full name'), phone: col('contact number'), email: col('email'), occ: col('occupation'),
    heard: col('how did you hear'), sessions: col('which session'), pkg: col('which package'), hoodie: col('if you choose package a'),
    slip: col('payment upload'), hopes: col('what do you look forward'), mode: col('will you be attending')
  };
  if (C.ts < 0 || C.name < 0 || C.pkg < 0) throw new Error('Tajuk lajur borang lama tidak dikenali. Tiada apa-apa diimport.');
  const get = (r, k) => (C[k] < 0 ? '' : r[C[k]]);

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = getSembangSheet_();
    const n = sh.getLastRow() - 1;
    const have = {};
    if (n > 0) sh.getRange(2, semCol_('importKey'), n, 1).getValues().forEach(([k]) => { if (k) have[k] = true; });

    const rows = values.slice(1).filter(r => String(get(r, 'name')).trim())
      .sort((a, b) => new Date(get(a, 'ts')) - new Date(get(b, 'ts')));
    let added = 0, skipped = 0, flagged = 0;
    rows.forEach(r => {
      const ts = get(r, 'ts');
      const when = ts instanceof Date ? ts : new Date(ts);
      const emailRaw = String(get(r, 'email')).trim();
      const key = 'FORM|' + (isNaN(when) ? String(ts) : when.toISOString()) + '|' + emailRaw.toLowerCase() + '|' + String(get(r, 'name')).trim().toLowerCase();
      if (have[key]) { skipped++; return; }
      const pkgText = String(get(r, 'pkg')).trim();
      const pkg = SEMBANG_FORM_PACKAGES.filter(p => pkgText.indexOf(p[0]) === 0)[0];
      const ids = sembangFormSessions_(get(r, 'sessions'));
      const modeRaw = String(get(r, 'mode')).trim().toLowerCase();
      const notes = [];
      const emailOk = EMAIL_RE.test(emailRaw);
      if (!emailOk) notes.push('Email in the form does not look like an email address.');
      if (!pkg) notes.push('Package not recognised: ' + pkgText);
      if (!ids.length) notes.push('Sessions not recognised: ' + get(r, 'sessions'));
      if (notes.length) flagged++;
      const amount = pkg ? (pkg[3] ? pkg[2] * Math.max(1, ids.length) : pkg[2]) : '';
      writeSembangRow_(sh, {
        ref: nextSembangRef_(sh), submittedAt: isNaN(when) ? String(ts) : when, channel: 'Google Form', status: 'Imported from form',
        fullName: String(get(r, 'name')).trim(), phone: String(get(r, 'phone')).trim(), email: emailOk ? emailRaw.toLowerCase() : emailRaw,
        occupation: String(get(r, 'occ')).trim(), heardFrom: String(get(r, 'heard')).trim(),
        joinMode: modeRaw === 'online' ? 'Online' : modeRaw === 'physical' ? 'Physical' : String(get(r, 'mode')).trim(),
        packageName: pkg ? pkg[1] : pkgText, sessionsText: ids.length ? sembangSessionsText_(ids) : String(get(r, 'sessions')),
        amount: amount, slip: String(get(r, 'slip')).trim(), hoodie: String(get(r, 'hoodie')).trim(), hopes: String(get(r, 'hopes')).trim(),
        consent: 'Google Form', adminNotes: notes.join(' '), recordId: Utilities.getUuid(), importKey: key, updatedAt: new Date()
      });
      have[key] = true;
      added++;
    });
    logAdmin_('Imported Sembang Sirah Google Form responses', '', added + ' added, ' + skipped + ' already there, ' + flagged + ' flagged');
    return { added: added, skipped: skipped, flagged: flagged };
  } finally {
    lock.releaseLock();
  }
}

/** Sheet menu wrapper for the import. */
function importSembangFormMenu() {
  const ui = SpreadsheetApp.getUi();
  try {
    const r = importSembangFormResponses();
    ui.alert('Import selesai.\n\nDitambah: ' + r.added + '\nSudah ada (dilangkau): ' + r.skipped + '\nPerlu disemak (lihat "Admin notes"): ' + r.flagged);
  } catch (e) { ui.alert(e.message); }
}

/* ---------------- Admin log ---------------- */

/** Appends an audit row to ADMIN_LOG. Never throws (must not break the admin workflow). */
function logAdmin_(action, ref, details) {
  try {
    const ss = SpreadsheetApp.openById(sheetId_());
    let sh = ss.getSheetByName(CONFIG.ADMIN_LOG_SHEET);
    if (!sh) {
      sh = ss.insertSheet(CONFIG.ADMIN_LOG_SHEET);
      sh.getRange(1, 1, 1, ADMIN_LOG_COLUMNS.length).setValues([ADMIN_LOG_COLUMNS]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
    let who = '';
    try { who = Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail(); } catch (e) {}
    sh.appendRow([new Date(), who, action, clean_(ref), clean_(details)]);
  } catch (e) { console.warn('Admin log failed: ' + (e && e.message)); }
}

/* ---------------- Sheet helpers ---------------- */

function getSheet_() {
  const ss = SpreadsheetApp.openById(sheetId_());
  let sh = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sh) sh = ss.insertSheet(CONFIG.SHEET_NAME);
  const headers = COLUMNS.map(c => c[0]);
  if (sh.getLastRow() > 0 && (sh.getLastColumn() < headers.length ||
      sh.getRange(1, 1, 1, headers.length).getValues()[0].some((h, i) => h !== headers[i]))) {
    // Selaraskan tajuk lajur (lajur baharu / nama ditukar) pada Sheet sedia ada
    sh.getRange(1, 1, 1, headers.length).setValues([headers])
      .setFontWeight('bold').setBackground('#7B1832').setFontColor('#FFF4E8');
  }
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers])
      .setFontWeight('bold').setBackground('#7B1832').setFontColor('#FFF4E8').setVerticalAlignment('middle');
    sh.setFrozenRows(1);
    sh.setFrozenColumns(4);
    sh.setRowHeight(1, 36);
    const statusCol = colIndex_('_status');
    const rule = SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).setAllowInvalid(false).build();
    sh.getRange(2, statusCol, 999, 1).setDataValidation(rule);
    applyRowColors_(sh);
    sh.setColumnWidths(1, headers.length, 150);
  }
  return sh;
}

// No. rujukan seterusnya = nombor terbesar sedia ada + 1 (selamat walaupun ada baris dipadam)
function nextRefNo_(sh) {
  const n = sh.getLastRow() - 1;
  if (n < 1) return 1;
  const refs = sh.getRange(2, colIndex_('_ref'), n, 1).getValues().flat();
  const nums = refs.map(r => Number(String(r).replace(CONFIG.REF_PREFIX, '')) || 0);
  return Math.max(0, ...nums) + 1;
}

// Warna SELURUH baris ikut Status, supaya mudah nampak siapa perlu tindakan
const ROW_COLORS = [
  ['Menunggu semakan',       '#FFF2CC', '#7A5B00'],  // kuning: perlu semak bayaran
  ['Deposit disahkan',       '#DDEBF7', '#1F4E79'],  // biru: deposit ok, tunggu baki
  ['Bayaran penuh disahkan', '#D9EAD3', '#274E13'],  // hijau: selesai
  ['Senarai menunggu',       '#EDE3F3', '#4B2C5E'],  // ungu: waiting list
  ['Batal',                  '#EEEEEE', '#999999']   // kelabu: batal
];
function applyRowColors_(sh) {
  const statusLetter = columnLetter_(colIndex_('_status'));
  const rng = sh.getRange(2, 1, Math.max(999, sh.getMaxRows() - 1), COLUMNS.length);
  const rules = ROW_COLORS.map(([s, bg, fg]) => {
    const r = SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=$' + statusLetter + '2="' + s + '"')
      .setBackground(bg).setFontColor(fg).setRanges([rng]);
    if (s === CONFIG.CANCELLED_STATUS) r.setStrikethrough(true);
    return r.build();
  });
  sh.setConditionalFormatRules(rules);
}
function columnLetter_(n) { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }

function colIndex_(key) {
  return COLUMNS.findIndex(c => c[1] === key) + 1;
}

function clean_(v) {
  if (v === undefined || v === null) return '';
  let s = String(v).trim().slice(0, 2000);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // elak formula injection (=, +, -, @, tab, CR)
  return s;
}

/* ---------------- E-mel ---------------- */

function sendConfirmation_(i) {
  const name = i.f.preferredName || i.f.fullName;
  const wa = 'https://wa.me/' + CONFIG.WHATSAPP;
  const html =
    '<div style="font-family:Georgia,serif;max-width:560px;margin:auto;background:#FBF5EE;border:1px solid #D9B76E;border-radius:18px;overflow:hidden">' +
    '<div style="background:#7B1832;color:#FFF4E8;padding:28px;text-align:center">' +
    '<div style="letter-spacing:4px;font-size:12px;color:#D9B76E">SIRAH ACADEMY</div>' +
    '<div style="font-size:30px;margin-top:8px">Journey with Purpose</div></div>' +
    '<div style="padding:28px;color:#3B2A2C;font-family:Arial,sans-serif;font-size:15px;line-height:1.6">' +
    '<p>Assalamualaikum ' + esc_(name) + ',</p>' +
    '<p>Thank you for registering. We\'ve received your registration and we\'re holding your seat.</p>' +
    '<p style="text-align:center;margin:22px 0"><span style="border:1px dashed #B8893B;border-radius:10px;padding:10px 18px;letter-spacing:2px;color:#7B1832;font-weight:bold">Reference: ' + i.ref + '</span></p>' +
    '<table style="width:100%;font-size:14px;border-collapse:collapse">' +
    row_('Payment type', i.f.payType) + row_('Amount paid', 'RM ' + i.paid.toLocaleString('en-MY')) + row_('Balance', 'RM ' + i.balance.toLocaleString('en-MY')) +
    row_('Travel dates', '1 – 10 February 2027') + '</table>' +
    (i.balance > 0 ? '<p style="background:#FFF4E8;border-radius:10px;padding:12px 14px"><b>Your balance of RM ' + i.balance.toLocaleString('en-MY') + '</b> is due by <b>' + CONFIG.BALANCE_DUE + '</b>.<br>' + CONFIG.BANK + '<br>Please share your payment slip with Ameera on WhatsApp.</p>' : '') +
    '<p>Our team will contact you on WhatsApp to confirm your payment. Any questions? Message Ameera at <a href="' + wa + '" style="color:#7B1832">+60 11-4955 7037</a>.</p>' +
    '<p style="font-style:italic;color:#7B1832">May Allah ease our journey. See you in Cairo, insya-Allah.</p>' +
    '<p>— Ustazah Nabihah &amp; the Sirah Academy team</p></div></div>';
  sendMail_({ to: i.f.email, subject: 'Registration received · ' + i.ref + ' · Journey with Purpose', htmlBody: html, name: 'Sirah Academy' });
}

function sendAdmin_(i) {
  const f = i.f;
  const html = '<div style="font-family:Arial,sans-serif;font-size:14px">' +
    '<h2 style="color:#7B1832">Pendaftaran baru: ' + i.ref + '</h2><table style="border-collapse:collapse">' +
    row_('Nama', f.fullName) + row_('Telefon', f.phone) + row_('E-mel', f.email) + row_('Bayaran', f.payType + ' · RM ' + i.paid.toLocaleString('en-MY')) +
    row_('Tarikh bayaran', f.payDate) + row_('Kesihatan', f.health) + row_('Harapan', f.hopes) + '</table>' +
    '<p><a href="' + i.links.receipt + '">Lihat slip bayaran</a> · <a href="' + i.folderUrl + '">Buka folder dokumen</a> · ' +
    '<a href="https://docs.google.com/spreadsheets/d/' + sheetId_() + '">Buka Sheet</a></p></div>';
  sendMail_({ to: CONFIG.ADMIN_EMAILS, subject: 'Pendaftaran baru ' + i.ref + ' · ' + f.fullName, htmlBody: html, name: 'Borang Sirah Academy' });
}

// Hantar dari FROM_ALIAS jika alias itu sudah ditambah dalam Gmail (Settings → Accounts → Send mail as).
// Jika tidak, hantar seperti biasa dari akaun pemilik skrip, dengan Reply-To ke REPLY_TO.
function sendMail_(o) {
  const replyTo = CONFIG.REPLY_TO || undefined;
  try {
    if (CONFIG.FROM_ALIAS && Session.getEffectiveUser().getEmail() !== CONFIG.FROM_ALIAS &&
        GmailApp.getAliases().indexOf(CONFIG.FROM_ALIAS) > -1) {
      GmailApp.sendEmail(o.to, o.subject, 'Please view this email in an HTML-capable mail app.',
        { htmlBody: o.htmlBody, name: o.name, from: CONFIG.FROM_ALIAS, replyTo: replyTo, attachments: o.attachments || [], bcc: (o.bcc && o.bcc !== o.to) ? o.bcc : '' });
      return;
    }
  } catch (e) { console.warn('Alias send failed, falling back: ' + e); }
  const m = { to: o.to, subject: o.subject, htmlBody: o.htmlBody, name: o.name, replyTo: replyTo };
  if (o.bcc && o.bcc !== o.to) m.bcc = o.bcc;
  if (o.attachments) m.attachments = o.attachments;
  MailApp.sendEmail(m);
}

function row_(k, v) {
  if (!v) return '';
  return '<tr><td style="padding:6px 12px 6px 0;color:#7D6A6B;vertical-align:top">' + k + '</td><td style="padding:6px 0">' + esc_(v) + '</td></tr>';
}
function esc_(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

/* ---------------- Jalankan sekali ---------------- */

function sheetId_() {
  if (CONFIG.SHEET_ID) return CONFIG.SHEET_ID;
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty('SHEET_ID');
  if (!id) { id = SpreadsheetApp.getActiveSpreadsheet().getId(); props.setProperty('SHEET_ID', id); }
  return id;
}

function folder_() {
  if (CONFIG.FOLDER_ID) return DriveApp.getFolderById(CONFIG.FOLDER_ID);
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const f = DriveApp.createFolder(CONFIG.FOLDER_NAME);
  props.setProperty('FOLDER_ID', f.getId());
  return f;
}

function setup() {
  sheetId_();
  const sh = getSheet_();
  const folder = folder_();
  Logger.log('Sheet: https://docs.google.com/spreadsheets/d/' + sheetId_());
  Object.keys(DOC_FOLDERS).forEach(docFolder_);
  applyRowColors_(sh);
  Logger.log('Folder dokumen peserta: ' + folder.getUrl());
  MailApp.getRemainingDailyQuota();
  Logger.log('Hantar sebagai: ' + Session.getEffectiveUser().getEmail() + ' | Alias tersedia: ' + JSON.stringify(GmailApp.getAliases()));
  Logger.log('Sheet sedia: ' + sh.getName() + ' | Folder: ' + folder.getName());
  Logger.log('Maklumat awam: ' + JSON.stringify(getPublicInfo()).slice(0, 200));
  getEventSheet_();
  Logger.log('Tab acara sedia: ' + CONFIG.EVENT_SHEET_NAME);
  getSembangSheet_();
  Logger.log('Tab Sembang Sirah sedia: ' + CONFIG.SEMBANG_SHEET_NAME + ' | Folder slip: ' + sembangFolder_().getUrl());
  Logger.log(driveSharingReport_());
}


/* =====================================================================
 *  RESIT & INVOIS
 *  Resit  = bukti bayaran, dijana untuk SETIAP bayaran yang disahkan.
 *  Invois = permintaan bayaran, dijana HANYA bila peserta minta.
 *  Salinan setiap resit dan invois dihantar ke CONFIG.COPY_TO.
 *
 *  Menu "✦ Sirah Academy" dalam Google Sheet (klik baris peserta dahulu):
 *   - Sahkan bayaran & hantar resit
 *   - Sahkan bayaran (mod ringkas)      ← guna jika banyak akaun Google log masuk
 *   - Jana invois (atas permintaan peserta)
 *   - Hantar semula resit terakhir
 *   - Buka WhatsApp peserta
 * ===================================================================== */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('✦ Sirah Academy')
    .addItem('Sahkan bayaran & hantar resit', 'openVerify')
    .addItem('Sahkan bayaran (mod ringkas)', 'quickConfirm')
    .addSeparator()
    .addItem('Jana invois (atas permintaan peserta)', 'requestInvoice')
    .addSeparator()
    .addItem('Hantar semula resit terakhir', 'resendReceipt')
    .addItem('Buka WhatsApp peserta', 'openWhatsApp')
    .addSeparator()
    .addSubMenu(SpreadsheetApp.getUi().createMenu("Nisa' Al-Fajr / acara")
      .addItem('Ringkasan ikut edisi', 'eventSummary')
      .addItem('Tapis ikut negara / edisi (buka penapis)', 'eventFilter'))
    .addSubMenu(SpreadsheetApp.getUi().createMenu('Sembang Sirah')
      .addItem('Import pendaftaran dari Google Form lama', 'importSembangFormMenu'))
    .addSubMenu(SpreadsheetApp.getUi().createMenu('Keselamatan')
      .addItem('Sediakan tab & lindungi lajur dalaman', 'setupAdminTabs')
      .addItem('Semak perkongsian folder Drive', 'auditDriveSharing'))
    .addToUi();
  // onOpen ialah 'simple trigger': guna Sheet aktif terus (openById tidak dibenarkan di sini)
  try { const sh = SpreadsheetApp.getActive().getSheetByName(CONFIG.SHEET_NAME); if (sh) applyRowColors_(sh); } catch (e) { console.warn('Warna baris: ' + e); }
}

function rowData_(sh, row) {
  const vals = sh.getRange(row, 1, 1, COLUMNS.length).getValues()[0];
  const d = {};
  COLUMNS.forEach((c, i) => { d[c[1]] = vals[i]; });
  return d;
}

function setCell_(sh, row, key, value, fmt) {
  const r = sh.getRange(row, colIndex_(key));
  if (fmt) r.setNumberFormat(fmt);
  r.setValue(value);
  return r;
}

function setLink_(sh, row, key, text, url) {
  sh.getRange(row, colIndex_(key)).setRichTextValue(SpreadsheetApp.newRichTextValue().setText(text).setLinkUrl(url).build());
}

function selectedRow_() {
  const sh = getSheet_();
  const active = SpreadsheetApp.getActiveSheet();
  if (active.getName() !== sh.getName()) throw new Error('Sila buka tab "' + CONFIG.SHEET_NAME + '" dahulu.');
  const row = active.getActiveRange().getRow();
  if (row < 2 || row > sh.getLastRow()) throw new Error('Sila klik pada baris seorang peserta dahulu.');
  return { sh, row };
}

function niceDate_(s) {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return String(s || '');
  return Number(m[3]) + ' ' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(m[2]) - 1] + ' ' + m[1];
}
function today_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'); }
function money_(n) { return 'RM ' + Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }
function num_(v) { return Number(String(v == null ? '' : v).replace(/[^\d.]/g, '')) || 0; }
function waNumber_(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '6' + d;
  else if (!d.startsWith('6') && d.length <= 10) d = '60' + d;
  return d;
}
function parsePayments_(txt) {
  return String(txt || '').split('\n').filter(Boolean).map(l => {
    const p = l.split(' | ');
    return { date: p[0], amount: num_(p[1]), kind: p[2] || '', receipt: p[3] || '' };
  });
}
function docNo_(prefix, ref, n) { return prefix + String(ref) + '-' + n; }
function safeName_(s) { return String(s || '').replace(/[\\/:*?"<>|#]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60); }

// Folder kecil ikut jenis dokumen, dicipta automatik dalam folder utama
function docFolder_(key) {
  const name = DOC_FOLDERS[key];
  const props = PropertiesService.getScriptProperties();
  const pk = 'DOCF_' + key;
  const id = props.getProperty(pk);
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  const parent = folder_();
  const it = parent.getFoldersByName(name);
  const f = it.hasNext() ? it.next() : parent.createFolder(name);
  props.setProperty(pk, f.getId());
  return f;
}

/* ---------- Dialog semakan (HTML) ---------- */

function openVerify() {
  let ctx;
  try { ctx = selectedRow_(); } catch (e) { SpreadsheetApp.getUi().alert(e.message); return; }
  const d = rowData_(ctx.sh, ctx.row);
  try { checkPayable_(d); } catch (e) { SpreadsheetApp.getUi().alert(e.message); return; }
  const verified = num_(d._verified);
  const claimed = num_(d.amountPaid);
  const balance = Math.max(0, CONFIG.PRICE - verified);
  const firstTime = verified === 0;
  const suggested = firstTime ? (claimed || CONFIG.DEPOSIT) : balance;
  const kinds = firstTime ? ['Deposit', 'Full payment'] : ['Balance payment', 'Other payment'];
  const preKind = firstTime ? (String(d.payType).toLowerCase().indexOf('full') > -1 ? 'Full payment' : 'Deposit') : 'Balance payment';
  const history = parsePayments_(d._payments);
  const esc = esc_;
  const link = (url, label) => url ? '<a href="' + esc(url) + '" target="_blank" class="lnk">' + label + '</a>' : '';

  const html = `<!DOCTYPE html><html><head><base target="_top"><style>
  body{font-family:Arial,sans-serif;font-size:13px;color:#3B2A2C;margin:0;padding:16px 18px}
  h2{font-family:Georgia,serif;color:#7B1832;margin:0 0 2px;font-size:20px}
  .ref{color:#B8893B;font-size:11px;letter-spacing:2px}
  .card{background:#FBF5EE;border:1px solid #EBD9AE;border-radius:10px;padding:10px 12px;margin:10px 0}
  .row{display:flex;justify-content:space-between;padding:3px 0}.row span:first-child{color:#7D6A6B}
  .lnk{display:inline-block;margin:4px 6px 0 0;padding:6px 10px;border-radius:999px;background:#fff;border:1px solid #D9B76E;color:#7B1832;text-decoration:none;font-weight:bold;font-size:12px}
  label{display:block;font-weight:bold;margin:10px 0 4px}
  input,select,textarea{width:100%;box-sizing:border-box;padding:8px;border:1px solid #E6D6C4;border-radius:8px;font:inherit}
  .btn{display:block;width:100%;margin-top:12px;padding:11px;border:0;border-radius:999px;background:#7B1832;color:#fff;font-weight:bold;font-size:14px;cursor:pointer}
  .btn.wa{background:#1F8F4E}.btn.ghost{background:#fff;color:#7B1832;border:1px solid #D9B76E}
  .btn:disabled{opacity:.5}
  .ok{background:#E9F5EE;border-color:#BFE1CC}.err{color:#A0233F;margin-top:8px}
  .hist{font-size:12px;color:#7D6A6B;margin:4px 0 0;padding-left:16px}
  </style></head><body>
  <div class="ref">${esc(d._ref)} · ${esc(d._status)}</div>
  <h2>${esc(d.fullName)}</h2>
  <div style="color:#7D6A6B">${esc(d.phone)} · ${esc(d.email)}</div>
  <div class="card">
    <div class="row"><span>Pilihan semasa daftar</span><b>${esc(d.payType)}</b></div>
    <div class="row"><span>Jumlah dituntut</span><b>${money_(claimed)}</b></div>
    <div class="row"><span>Tarikh bayaran</span><b>${esc(d.payDate)}</b></div>
    <div class="row"><span>Sudah disahkan</span><b>${money_(verified)}</b></div>
    <div class="row"><span>Baki semasa</span><b>${money_(balance)}</b></div>
    ${history.length ? '<ul class="hist">' + history.map(h => '<li>' + esc(h.date) + ' · ' + money_(h.amount) + ' · ' + esc(h.kind) + (h.receipt ? ' · ' + esc(h.receipt) : '') + '</li>').join('') + '</ul>' : ''}
    <div>${link(d._f_receipt, '🧾 Lihat slip bayaran')}${link(d._folder, '📁 Folder dokumen')}</div>
  </div>
  <div id="form">
    <label>Jenis bayaran yang disahkan</label>
    <select id="kind">${kinds.map(k => '<option' + (k === preKind ? ' selected' : '') + '>' + k + '</option>').join('')}</select>
    <label>Jumlah diterima dalam bank (RM)</label>
    <input id="amt" inputmode="decimal" value="${suggested}">
    <label>Tarikh diterima</label>
    <input id="date" type="date" value="${today_()}">
    <label>Catatan admin (tidak dihantar kepada peserta)</label>
    <textarea id="note" rows="2"></textarea>
    <button class="btn" id="go" onclick="go()">✓ Sahkan & hantar resit</button>
    <button class="btn ghost" onclick="google.script.host.close()">Tutup</button>
    <div class="err" id="err"></div>
  </div>
  <div id="done" style="display:none">
    <div class="card ok" id="doneTxt"></div>
    <button class="btn wa" id="waBtn">💬 Hantar WhatsApp kepada peserta</button>
    <button class="btn ghost" onclick="google.script.host.close()">Selesai</button>
  </div>
  <script>
  var wa='';
  function go(){
    var b=document.getElementById('go'); var amt=parseFloat(String(document.getElementById('amt').value).replace(/[^0-9.]/g,''));
    if(!amt||amt<=0){document.getElementById('err').textContent='Sila isi jumlah yang betul.';return}
    b.disabled=true;b.textContent='Menjana resit & menghantar e-mel…';document.getElementById('err').textContent='';
    google.script.run.withSuccessHandler(function(r){
      wa=r.waUrl;
      document.getElementById('form').style.display='none';document.getElementById('done').style.display='block';
      document.getElementById('doneTxt').innerHTML='<b>✓ Resit '+r.receiptNo+' dihantar</b> ke '+r.email+'<br>Status: <b>'+r.status+'</b><br>Jumlah disahkan: <b>'+r.verified+'</b> · Baki: <b>'+r.balance+'</b><br><a class="lnk" href="'+r.pdfUrl+'" target="_blank">📄 Lihat resit</a>';
    }).withFailureHandler(function(e){b.disabled=false;b.textContent='✓ Sahkan & hantar resit';var m=String(e.message||e);
      document.getElementById('err').innerHTML='Gagal: '+m+(m.indexOf('PERMISSION_DENIED')>-1?'<br><b>Punca biasa:</b> lebih dari satu akaun Google log masuk dalam pelayar ini. Tutup tetingkap ini dan guna menu <b>✦ Sirah Academy → Sahkan bayaran (mod ringkas)</b>, atau buka Sheet dalam profil Chrome yang hanya log masuk akaun Serene.':'')}).confirmPayment(${ctx.row},{
      kind:document.getElementById('kind').value, amount:amt, date:document.getElementById('date').value, note:document.getElementById('note').value
    });
  }
  document.getElementById('waBtn').onclick=function(){window.open(wa,'_blank')};
  </script></body></html>`;
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(440).setHeight(640), 'Sahkan bayaran & hantar resit');
}

/* ---------- Sahkan bayaran → resit ---------- */

function confirmPayment(row, p) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = getSheet_();
    const d = rowData_(sh, row);
    if (!d._ref) throw new Error('Baris ini tiada no. rujukan.');
    const amount = num_(p.amount);
    if (amount <= 0) throw new Error('Jumlah tidak sah.');
    checkPayable_(d, amount);
    const dateStr = p.date || today_();

    const history = parsePayments_(d._payments);
    const receiptNo = docNo_(CONFIG.RECEIPT_PREFIX, d._ref, history.length + 1);
    history.push({ date: dateStr, amount: amount, kind: p.kind, receipt: receiptNo });
    const verified = history.reduce((s, h) => s + h.amount, 0);
    const balance = Math.max(0, CONFIG.PRICE - verified);
    const status = balance <= 0 ? 'Bayaran penuh disahkan' : 'Deposit disahkan';

    const pdf = docPdf_('receipt', d, { no: receiptNo, issued: dateStr, history, verified, balance, received: amount, kind: p.kind });
    const file = makePrivate_(docFolder_('rcp').createFile(pdf));
    sendDocEmail_('receipt', d, { no: receiptNo, amount, verified, balance, kind: p.kind }, pdf);

    const name = d.preferredName || d.fullName;
    const waText = 'Assalamualaikum ' + name + ' 🌷\n\n' +
      'Alhamdulillah, we have received your ' + String(p.kind).toLowerCase() + ' of ' + money_(amount) + ' for Journey with Purpose (' + d._ref + '). ✅\n\n' +
      'Your official receipt ' + receiptNo + ' has been emailed to ' + d.email + '.\n' +
      (balance > 0 ? 'Balance remaining: ' + money_(balance) + ', due by ' + CONFIG.BALANCE_DUE + '.\n' : 'Your package is now fully paid. Thank you!\n') +
      '\nWe look forward to journeying with you, insya-Allah. 🤍\n— Sirah Academy';
    const waUrl = 'https://wa.me/' + waNumber_(d.phone) + '?text=' + encodeURIComponent(waText);

    setCell_(sh, row, '_status', status);
    setCell_(sh, row, '_verified', verified, '#,##0.##');
    setCell_(sh, row, '_balance', balance, '#,##0.##');
    setCell_(sh, row, '_payments', history.map(h => [h.date, money_(h.amount), h.kind, h.receipt].join(' | ')).join('\n'), '@');
    setCell_(sh, row, '_receiptNo', receiptNo, '@');
    setLink_(sh, row, '_receiptPdf', '🧾 ' + receiptNo, file.getUrl());
    setCell_(sh, row, '_receiptSent', new Date(), 'dd/mm/yyyy hh:mm');
    setLink_(sh, row, '_wa', '💬 WhatsApp', waUrl);
    if (p.note) {
      const prev = String(d._note || '');
      setCell_(sh, row, '_note', (prev ? prev + '\n' : '') + dateStr + ': ' + p.note, '@');
    }
    SpreadsheetApp.flush();
    logAdmin_('Payment verified · receipt ' + receiptNo, d._ref, p.kind + ' ' + money_(amount) + ' · verified ' + money_(verified) + ' · balance ' + money_(balance));
    return { receiptNo, pdfUrl: file.getUrl(), waUrl, email: d.email, status, verified: money_(verified), balance: money_(balance) };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Mod ringkas (tanpa tetingkap HTML; selamat untuk pelbagai akaun) ---------- */

function quickConfirm() {
  const ui = SpreadsheetApp.getUi();
  let ctx;
  try { ctx = selectedRow_(); } catch (e) { ui.alert(e.message); return; }
  const d = rowData_(ctx.sh, ctx.row);
  try { checkPayable_(d); } catch (e) { ui.alert(e.message); return; }
  const verified = num_(d._verified);
  const balance = Math.max(0, CONFIG.PRICE - verified);
  const firstTime = verified === 0;
  const info = 'Pilihan semasa daftar: ' + d.payType + ' · dituntut ' + money_(d.amountPaid) + ' (' + d.payDate + ')\n' +
    'Sudah disahkan: ' + money_(verified) + ' · Baki semasa: ' + money_(balance) + '\n' +
    (d._f_receipt ? 'Slip bayaran: ' + d._f_receipt + '\n' : '') +
    '\nTaip jumlah yang DITERIMA dalam bank (RM):';
  const r = ui.prompt('Sahkan bayaran · ' + d._ref + ' · ' + d.fullName, info, ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const amount = num_(r.getResponseText());
  if (amount <= 0) { ui.alert('Jumlah tidak sah. Tiada apa-apa diubah.'); return; }
  try { checkPayable_(d, amount); } catch (e) { ui.alert(e.message + '\nTiada apa-apa diubah.'); return; }
  const kind = firstTime ? (amount >= CONFIG.PRICE ? 'Full payment' : 'Deposit') : (amount >= balance ? 'Balance payment' : 'Other payment');
  const ok = ui.alert('Sahkan ' + kind + ' ' + money_(amount) + '?',
    'Resit akan dijana dan dihantar ke ' + d.email + ' (salinan ke ' + CONFIG.COPY_TO + ').\nBaki selepas ini: ' + money_(Math.max(0, balance - amount)), ui.ButtonSet.YES_NO);
  if (ok !== ui.Button.YES) return;
  const res = confirmPayment(ctx.row, { kind: kind, amount: amount, note: '' });
  showDone_('Bayaran disahkan', '✓ Resit ' + res.receiptNo + ' dihantar', res.email,
    'Status: <b>' + esc_(res.status) + '</b><br>Jumlah disahkan: <b>' + esc_(res.verified) + '</b> · Baki: <b>' + esc_(res.balance) + '</b>',
    res.pdfUrl, '📄 Lihat resit', res.waUrl);
}

// Halang kesilapan: peserta batal, sudah bayar penuh, atau jumlah melebihi baki
function checkPayable_(d, amount) {
  if (d._status === CONFIG.CANCELLED_STATUS) throw new Error('Status peserta ini "' + CONFIG.CANCELLED_STATUS + '". Tukar status dahulu jika peserta diaktifkan semula.');
  const balance = Math.max(0, CONFIG.PRICE - num_(d._verified));
  if (balance <= 0) throw new Error('Peserta ini sudah bayar penuh. Guna "Hantar semula resit terakhir" jika perlu bukti bayaran.');
  if (amount !== undefined && amount > balance) throw new Error('Jumlah ' + money_(amount) + ' melebihi baki ' + money_(balance) + '. Semak semula jumlah. Untuk bayaran kumpulan, sahkan setiap peserta pada baris masing-masing.');
}

function showDone_(title, head, email, body, pdfUrl, pdfLabel, waUrl) {
  const html = '<div style="font-family:Arial;font-size:13px;padding:6px 4px">' +
    '<p style="margin:0 0 8px"><b>' + esc_(head) + '</b> ke ' + esc_(email) + '</p>' +
    '<p style="margin:0 0 14px">' + body + '</p>' +
    (waUrl ? '<a href="' + esc_(waUrl) + '" target="_blank" style="display:block;text-align:center;padding:11px;background:#1F8F4E;color:#fff;border-radius:999px;text-decoration:none;font-weight:bold;margin-bottom:8px">💬 Hantar WhatsApp kepada peserta</a>' : '') +
    '<a href="' + esc_(pdfUrl) + '" target="_blank" style="display:block;text-align:center;padding:10px;border:1px solid #D9B76E;color:#7B1832;border-radius:999px;text-decoration:none;font-weight:bold">' + pdfLabel + '</a></div>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(380).setHeight(waUrl ? 230 : 180), title);
}

/* ---------- Invois atas permintaan ---------- */

function requestInvoice() {
  const ui = SpreadsheetApp.getUi();
  let ctx;
  try { ctx = selectedRow_(); } catch (e) { ui.alert(e.message); return; }
  const d = rowData_(ctx.sh, ctx.row);
  const verified = num_(d._verified);
  const balance = Math.max(0, CONFIG.PRICE - verified);
  const state = invoiceState_(verified, balance);
  if (d._status === CONFIG.CANCELLED_STATUS) { ui.alert('Status peserta ini "' + CONFIG.CANCELLED_STATUS + '". Invois tidak dijana.'); return; }
  const ok = ui.alert('Jana invois · ' + d._ref + ' · ' + d.fullName,
    'Invois penuh pakej ' + money_(CONFIG.PRICE) + '\n' +
    'Sudah dibayar: ' + money_(verified) + '\n' +
    'Baki perlu dibayar: ' + money_(balance) + '\n' +
    'Status pada invois: ' + state + '\n\n' +
    'Invois dihantar ke ' + d.email + ' (salinan ke ' + CONFIG.COPY_TO + '). Teruskan?', ui.ButtonSet.YES_NO);
  if (ok !== ui.Button.YES) return;

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = ctx.sh, row = ctx.row;
    const prevNos = String(d._invoiceNo || '').split('\n').filter(Boolean);
    const invoiceNo = docNo_(CONFIG.INVOICE_PREFIX, d._ref, prevNos.length + 1);
    const issued = today_();
    const history = parsePayments_(d._payments);
    const dueDate = balance > 0 ? CONFIG.BALANCE_DUE : '';
    const x = { no: invoiceNo, issued, history, verified, balance, due: balance, dueDate, state };
    const pdf = docPdf_('invoice', d, x);
    const file = makePrivate_(docFolder_('inv').createFile(pdf));
    sendDocEmail_('invoice', d, x, pdf);
    prevNos.push(invoiceNo);
    setCell_(sh, row, '_invoiceNo', prevNos.join('\n'), '@');
    setLink_(sh, row, '_invoicePdf', '📄 ' + invoiceNo, file.getUrl());
    setCell_(sh, row, '_invoiceSent', new Date(), 'dd/mm/yyyy hh:mm');
    const name = d.preferredName || d.fullName;
    const waText = 'Assalamualaikum ' + name + ' 🌷\n\n' +
      'As requested, your invoice ' + invoiceNo + ' for Journey with Purpose (' + d._ref + ') has been emailed to ' + d.email + '.\n\n' +
      'Package: ' + money_(CONFIG.PRICE) + '\nPaid: ' + money_(verified) + '\n' +
      (balance > 0
        ? 'Balance due: ' + money_(balance) + ' by ' + CONFIG.BALANCE_DUE + '\nBank: ' + CONFIG.BANK + '\n'
        : 'Status: PAID in full ✅\n') +
      '\nJazakallahu khairan. 🤍\n— Sirah Academy';
    const waUrl = 'https://wa.me/' + waNumber_(d.phone) + '?text=' + encodeURIComponent(waText);
    setLink_(sh, row, '_wa', '💬 WhatsApp', waUrl);
    SpreadsheetApp.flush();
    logAdmin_('Invoice issued ' + invoiceNo, d._ref, state + ' · paid ' + money_(verified) + ' · balance ' + money_(balance));
    showDone_('Invois dihantar', '✓ Invois ' + invoiceNo + ' dihantar', d.email,
      'Status: <b>' + state + '</b><br>Dibayar: <b>' + money_(verified) + '</b> · Baki: <b>' + money_(balance) + '</b>', file.getUrl(), '📄 Lihat invois', waUrl);
  } finally {
    lock.releaseLock();
  }
}

function invoiceState_(verified, balance) {
  return balance <= 0 ? 'PAID' : (verified > 0 ? 'PARTIALLY PAID' : 'UNPAID');
}

/* ---------- E-mel ---------- */

function sendDocEmail_(mode, d, x, pdf) {
  const name = d.preferredName || d.fullName;
  const isR = mode === 'receipt';
  const title = isR ? 'Payment received' : 'Invoice';
  const intro = isR
    ? 'Alhamdulillah, we have received and verified your ' + esc_(String(x.kind).toLowerCase()) + ' for <b>' + esc_(CONFIG.PACKAGE_NAME) + '</b>. Your official receipt is attached to this email.'
    : 'As requested, please find attached your invoice for <b>' + esc_(CONFIG.PACKAGE_NAME) + '</b>. Payments already received are shown on the invoice.';
  const rows = isR
    ? row_('Receipt no.', x.no) + row_('Reference', d._ref) + row_('Amount received', money_(x.amount)) + row_('Total paid', money_(x.verified)) + row_('Balance', money_(x.balance))
    : row_('Invoice no.', x.no) + row_('Reference', d._ref) + row_('Package total', money_(CONFIG.PRICE)) + row_('Paid to date', money_(x.verified)) + row_('Balance due', money_(x.balance)) + row_('Status', x.state);
  const box = isR
    ? (x.balance > 0
      ? '<p style="background:#FFF4E8;border-radius:10px;padding:12px 14px">Your balance of <b>' + money_(x.balance) + '</b> is due by <b>' + CONFIG.BALANCE_DUE + '</b>.<br>' + CONFIG.BANK + '<br>Please share your payment slip with Ameera on WhatsApp once paid.</p>'
      : '<p style="background:#E9F5EE;border-radius:10px;padding:12px 14px"><b>Your package is now fully paid.</b> Jazakallahu khairan. We will share the briefing details and packing list soon.</p>')
    : (x.balance > 0
      ? '<p style="background:#FFF4E8;border-radius:10px;padding:12px 14px">Please transfer the balance of <b>' + money_(x.balance) + '</b> by <b>' + CONFIG.BALANCE_DUE + '</b> to ' + CONFIG.BANK + '. We will send you an official receipt once it is received.</p>'
      : '<p style="background:#E9F5EE;border-radius:10px;padding:12px 14px"><b>This invoice is fully paid.</b> Your official receipts serve as proof of payment.</p>');
  const html =
    '<div style="font-family:Georgia,serif;max-width:560px;margin:auto;background:#FBF5EE;border:1px solid #D9B76E;border-radius:18px;overflow:hidden">' +
    '<div style="background:#7B1832;color:#FFF4E8;padding:24px;text-align:center">' +
    '<div style="letter-spacing:4px;font-size:12px;color:#D9B76E">SIRAH ACADEMY</div>' +
    '<div style="font-size:26px;margin-top:6px">' + title + '</div></div>' +
    '<div style="padding:26px;color:#3B2A2C;font-family:Arial,sans-serif;font-size:15px;line-height:1.6">' +
    '<p>Assalamualaikum ' + esc_(name) + ',</p><p>' + intro + '</p>' +
    '<table style="width:100%;font-size:14px;border-collapse:collapse">' + rows + '</table>' + box +
    '<p style="font-style:italic;color:#7B1832">We look forward to journeying with you, insya-Allah.</p>' +
    '<p>— Ustazah Nabihah &amp; the Sirah Academy team</p></div></div>';
  sendMail_({
    to: d.email, bcc: CONFIG.COPY_TO,
    subject: (isR ? 'Official receipt ' : 'Invoice ') + x.no + ' · Journey with Purpose',
    htmlBody: html, name: 'Sirah Academy', attachments: [pdf]
  });
}

/* ---------- PDF resit / invois ---------- */

function docPdf_(mode, d, x) {
  const C = CONFIG.COMPANY, e = esc_;
  const isR = mode === 'receipt';
  const paidFull = x.balance <= 0;
  const accent = paidFull ? '#2F6B4F' : '#7B1832';
  const title = isR ? 'OFFICIAL RECEIPT' : 'INVOICE';
  const statusTxt = isR ? (paidFull ? 'PAID IN FULL' : 'PAYMENT RECEIVED') : x.state;
  const bankParts = String(CONFIG.BANK).split('·').map(s => s.trim());
  const pays = x.history.length
    ? x.history.map((h, i) => `<tr${i % 2 ? ' class="alt"' : ''}><td>${e(niceDate_(h.date))}</td><td>${e(h.kind)}</td><td class="muted">${e(h.receipt)}</td><td class="r">${money_(h.amount)}</td></tr>`).join('')
    : '<tr><td colspan="4" class="muted">No payments received yet</td></tr>';

  const hero = isR
    ? `<div class="hero"><div class="lbl">Amount received</div><div class="big">${money_(x.received)}</div>
        <div class="small">Being ${e(String(x.kind).toLowerCase())} for <b>${e(CONFIG.PACKAGE_NAME)}</b> (${e(CONFIG.TRAVEL_DATES)}). Received by bank transfer on ${e(niceDate_(x.issued))}.</div></div>`
    : `<table class="items"><tr><th>Description</th><th class="r" style="width:110px">Amount</th></tr>
        <tr><td><b>${e(CONFIG.PACKAGE_NAME)}</b><br><span class="small muted">${e(CONFIG.TRAVEL_DATES)} · 10 days, 9 nights · Per person, as per the published itinerary and package inclusions</span></td><td class="r">${money_(CONFIG.PRICE)}</td></tr></table>
       <div class="hero"><div class="lbl">${paidFull ? 'Amount due' : 'Balance due'}</div><div class="big">${money_(x.balance)}</div>
        <div class="small">${paidFull ? '<b>Paid in full</b> · Thank you.' : 'Due by <b>' + e(x.dueDate) + '</b>' + (x.verified > 0 ? ' · ' + money_(x.verified) + ' already received (see below)' : '')}</div></div>`;

  const html = `<html><head><style>
  @page{margin:0}
  body{font-family:Arial,Helvetica,sans-serif;color:#2B2326;font-size:10pt;margin:0}
  table{border-collapse:collapse}
  .page{padding:30px 38px 24px}
  .lbl{color:#A07A34;font-size:7.5pt;letter-spacing:1.6px;text-transform:uppercase;font-weight:bold;margin-bottom:4px}
  .muted{color:#7A6E70}.small{font-size:8.5pt}
  .r{text-align:right;white-space:nowrap}
  .hd{width:100%}.hd td{vertical-align:top}
  .logo{height:78px}
  .co{font-size:11pt;font-weight:bold;color:#1F2F5C;letter-spacing:.6px;margin-top:6px}
  .coinfo{font-size:8pt;color:#6B6466;line-height:1.55;margin-top:2px}
  .title{font-size:${isR ? '21pt' : '28pt'};font-weight:bold;letter-spacing:${isR ? '3px' : '6px'};color:#7B1832;text-align:right;line-height:1}
  .meta{margin-top:12px;margin-left:auto;border:1px solid #EADBC4}
  .meta td{padding:5px 12px;font-size:9pt}.meta td.k{color:#7A6E70}.meta td.v{text-align:right;font-weight:bold}
  .status{display:inline-block;margin-top:10px;border:2px solid ${accent};color:${accent};font-weight:bold;font-size:8.5pt;letter-spacing:1.6px;padding:5px 14px;border-radius:999px}
  .rule{border-top:4px solid #7B1832;margin:20px 0 0;height:0}.rule2{border-top:2px solid #D9B76E;margin:0 0 18px;height:0}
  .two{width:100%}.two td{vertical-align:top;width:50%}
  .panel{background:#FBF6F0;border:1px solid #EFE3D3;border-radius:10px;padding:12px 14px;line-height:1.55}
  .panel b.n{font-size:11pt}
  .hero{margin-top:16px;border:2px solid ${accent};border-radius:12px;padding:14px 16px}
  .hero .big{font-size:24pt;font-weight:bold;color:${accent};margin:2px 0 4px}
  .items{width:100%;margin-top:16px}
  .items th{color:#7B1832;border-top:2px solid #7B1832;border-bottom:2px solid #7B1832;font-size:8pt;letter-spacing:1.4px;text-transform:uppercase;text-align:left;padding:8px 12px}
  .items th.r{text-align:right}
  .items td{padding:10px 12px;border-bottom:1px solid #EFE3D3;vertical-align:top;font-size:10pt}
  .items tr.alt td{background:#FCF9F5}
  .bottom{width:100%;margin-top:16px}.bottom td{vertical-align:top}
  .bank{background:#FBF6F0;border:1px solid #EFE3D3;border-radius:10px;padding:12px 14px}
  .bank table td{padding:2px 0;font-size:9pt}.bank table td.k{color:#7A6E70;padding-right:12px}
  .sum{width:100%}.sum td{padding:7px 12px;font-size:10pt}
  .sum tr.line td{border-bottom:1px solid #EFE3D3}
  .sum tr.due td{color:${accent};border-top:2px solid ${accent};border-bottom:2px solid ${accent};font-weight:bold;font-size:13pt;padding:10px 12px}
  .note{margin-top:16px;border-left:4px solid #D9B76E;background:#FFFBF4;padding:10px 14px;font-size:9pt;line-height:1.55}
  .foot{margin-top:20px;border-top:1px solid #EFE3D3;padding-top:10px;font-size:8pt;color:#7A6E70;text-align:center;line-height:1.6}
  .foot b{color:#7B1832}
  </style></head><body><div class="page">

  <table class="hd"><tr>
    <td style="width:58%">
      ${INVOICE_LOGO ? '<img class="logo" src="data:image/png;base64,' + INVOICE_LOGO + '">' : ''}
      <div class="co">${e(C.name)}</div>
      <div class="coinfo">${C.regNo ? 'Reg. No. ' + e(C.regNo) + '<br>' : ''}${e(C.address)}${C.address ? '<br>' : ''}${e([C.phone, C.email].filter(Boolean).join('  ·  '))}</div>
    </td>
    <td style="width:42%;text-align:right">
      <div class="title">${title}</div>
      <table class="meta">
        <tr><td class="k">${isR ? 'Receipt no.' : 'Invoice no.'}</td><td class="v">${e(x.no)}</td></tr>
        <tr><td class="k">Date</td><td class="v">${e(niceDate_(x.issued))}</td></tr>
        <tr><td class="k">Booking ref.</td><td class="v">${e(d._ref)}</td></tr>
      </table>
      <span class="status">${statusTxt}</span>
    </td>
  </tr></table>
  <div class="rule"></div><div class="rule2"></div>

  <table class="two"><tr>
    <td style="padding-right:8px"><div class="panel">
      <div class="lbl">${isR ? 'Received from' : 'Billed to'}</div>
      <b class="n">${e(d.fullName)}</b><br>
      <span class="small">${e(d.address).replace(/\n/g, '<br>')}<br>${e(d.phone)}  ·  ${e(d.email)}</span>
    </div></td>
    <td style="padding-left:8px"><div class="panel">
      <div class="lbl">Trip</div>
      <b class="n">Journey with Purpose</b><br>
      <span class="small">Egypt · Madinah · Makkah<br>${e(CONFIG.TRAVEL_DATES)} · 10 days, 9 nights<br>With Ustazah Nabihah · Operated by Egypt Malaya Tours</span>
    </div></td>
  </tr></table>

  ${hero}

  <table class="items">
    <tr><th>Payments received to date</th><th>Type</th><th>Receipt no.</th><th class="r" style="width:110px">Amount</th></tr>
    ${pays}
  </table>

  <table class="bottom"><tr>
    <td style="width:52%;padding-right:14px">
      <div class="bank">
        <div class="lbl">${paidFull ? 'Paid to' : (isR ? 'How to pay the balance' : 'Pay to')}</div>
        <table>
          <tr><td class="k">Bank</td><td><b>${e(bankParts[0] || '')}</b></td></tr>
          <tr><td class="k">Account name</td><td><b>${e(bankParts[1] || '')}</b></td></tr>
          <tr><td class="k">Account no.</td><td><b>${e(bankParts[2] || '')}</b></td></tr>
        </table>
        ${paidFull ? '' : '<div class="small muted" style="margin-top:6px">' + (isR ? 'After transferring, please share your payment slip with Ameera on WhatsApp (+60 11-4955 7037).' : 'An official receipt will be issued once your payment is received.') + '</div>'}
      </div>
    </td>
    <td style="width:48%">
      <table class="sum">
        <tr class="line"><td>Package total</td><td class="r">${money_(CONFIG.PRICE)}</td></tr>
        <tr class="line"><td>Total paid</td><td class="r">${money_(x.verified)}</td></tr>
        <tr class="due"><td>${paidFull ? 'Balance' : (isR ? 'Balance remaining' : 'Balance due')}</td><td class="r">${money_(x.balance)}</td></tr>
      </table>
      ${!paidFull ? '<div class="small" style="text-align:right;margin-top:6px;color:#7B1832"><b>Balance due by ' + e(CONFIG.BALANCE_DUE) + '</b></div>' : ''}
    </td>
  </tr></table>

  <div class="note">${isR
    ? (paidFull ? '<b>Jazakallahu khairan.</b> Your package has been paid in full. We look forward to journeying with you, insya-Allah.'
                : '<b>Thank you for your payment.</b> Your seat is reserved. Full payment by ' + e(CONFIG.BALANCE_DUE) + ' lets us issue flight tickets, confirm hotels and process your umrah visa on time.')
    : (paidFull ? '<b>This invoice has been paid in full.</b> Official receipts were issued for each payment received.'
                : (x.verified > 0 ? '<b>Payments received have been deducted.</b>' : '<b>This invoice is a request for payment.</b>') + ' Please pay the balance by ' + e(CONFIG.BALANCE_DUE) + '. An official receipt will be issued once payment is received.')}
    <br><span class="muted">Cancellation charges apply as per the cancellation policy agreed at registration.</span></div>

  <div class="foot"><b>Journey with Purpose</b> · Sirah Academy × Egypt Malaya Tours<br>This is a computer-generated ${isR ? 'receipt' : 'invoice'} and requires no signature.</div>
  </div></body></html>`;
  return HtmlService.createHtmlOutput(html).getBlob().getAs('application/pdf').setName(d._ref + ' - ' + safeName_(d.fullName) + ' - ' + (isR ? 'Receipt ' : 'Invoice ') + x.no + '.pdf');
}

/* ---------- Butang lain ---------- */

function resendReceipt() {
  let ctx;
  try { ctx = selectedRow_(); } catch (e) { SpreadsheetApp.getUi().alert(e.message); return; }
  const d = rowData_(ctx.sh, ctx.row);
  const history = parsePayments_(d._payments);
  if (!history.length) { SpreadsheetApp.getUi().alert('Peserta ini belum ada resit. Sahkan bayaran dahulu.'); return; }
  const last = history[history.length - 1];
  const verified = num_(d._verified), balance = Math.max(0, CONFIG.PRICE - verified);
  const pdf = docPdf_('receipt', d, { no: last.receipt, issued: last.date, history, verified, balance, received: last.amount, kind: last.kind });
  sendDocEmail_('receipt', d, { no: last.receipt, amount: last.amount, verified, balance, kind: last.kind }, pdf);
  logAdmin_('Receipt re-sent ' + last.receipt, d._ref, '');
  SpreadsheetApp.getUi().alert('Resit ' + last.receipt + ' dihantar semula ke ' + d.email + ' (salinan ke ' + CONFIG.COPY_TO + ').');
}

function openWhatsApp() {
  let ctx;
  try { ctx = selectedRow_(); } catch (e) { SpreadsheetApp.getUi().alert(e.message); return; }
  const d = rowData_(ctx.sh, ctx.row);
  const rt = ctx.sh.getRange(ctx.row, colIndex_('_wa')).getRichTextValue();
  const url = (rt && rt.getLinkUrl()) || ('https://wa.me/' + waNumber_(d.phone));
  const html = '<base target="_top"><div style="font-family:Arial;padding:10px;text-align:center"><p>WhatsApp <b>' + esc_(d.fullName) + '</b></p>' +
    '<a href="' + esc_(url) + '" target="_blank" style="display:inline-block;padding:12px 20px;background:#1F8F4E;color:#fff;border-radius:999px;text-decoration:none;font-weight:bold">💬 Buka WhatsApp</a></div>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(320).setHeight(150), 'WhatsApp');
}


/* =====================================================================
 *  ADMIN UTILITIES (Sheet menu only; not reachable from the public web app)
 * ===================================================================== */

/** Summary of event registrations by edition and status. */
function eventSummary() {
  const sh = getEventSheet_();
  const n = sh.getLastRow() - 1;
  const rows = n > 0 ? sh.getRange(2, 1, n, EVENT_COLUMNS.length).getValues() : [];
  const ci = k => eventCol_(k) - 1;
  const groups = {};
  rows.forEach(r => {
    const night = r[ci('editionId')] ? ' · malam ' + r[ci('editionId')] : '';
    const key = r[ci('track')] + ' · ' + r[ci('joinMode')] + ' · ' + r[ci('country')] + night;
    const g = groups[key] = groups[key] || { total: 0, people: 0, byStatus: {} };
    g.total++;
    if (r[ci('status')] !== 'Cancelled') g.people++;
    g.byStatus[r[ci('status')]] = (g.byStatus[r[ci('status')]] || 0) + 1;
  });
  const keys = Object.keys(groups).sort();
  const html = '<div style="font-family:Arial;font-size:13px"><table style="border-collapse:collapse;width:100%">' +
    '<tr style="text-align:left;color:#3A1240"><th style="padding:6px">Program · cara · negara</th><th>Rekod</th><th>Aktif*</th><th>Status</th></tr>' +
    (keys.length ? keys.map(k => { const g = groups[k]; return '<tr style="border-top:1px solid #eee"><td style="padding:6px">' + esc_(k) + '</td><td>' + g.total + '</td><td>' + g.people + '</td><td>' +
      Object.keys(g.byStatus).map(s => esc_(s) + ': ' + g.byStatus[s]).join('<br>') + '</td></tr>'; }).join('') : '<tr><td colspan="4" style="padding:6px">Tiada rekod lagi.</td></tr>') +
    '</table><p style="color:#777">*Tidak termasuk status Cancelled.</p></div>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(560).setHeight(420), "Ringkasan pendaftaran acara");
}

/** Opens the Event Registrations tab with a filter so admins can filter by country, edition or status. */
function eventFilter() {
  const sh = getEventSheet_();
  SpreadsheetApp.getActive().setActiveSheet(sh);
  if (!sh.getFilter() && sh.getLastRow() > 0) sh.getRange(1, 1, Math.max(2, sh.getLastRow()), EVENT_COLUMNS.length).createFilter();
  SpreadsheetApp.getUi().alert('Gunakan ikon penapis pada tajuk lajur "Track", "Join mode", "Country", "State / city", "Edition ID" atau "Status". Untuk eksport: File → Download → CSV.');
}

/**
 * Creates the Event Registrations and ADMIN_LOG tabs and adds warning-only protection to
 * system-managed columns, so editors are warned before overwriting them. (The script itself,
 * running as the owner, can still write them.) Safe to run more than once.
 */
function setupAdminTabs() {
  const ss = SpreadsheetApp.openById(sheetId_());
  const reg = getSheet_(), ev = getEventSheet_();
  logAdmin_('Setup admin tabs', '', '');
  const log = ss.getSheetByName(CONFIG.ADMIN_LOG_SHEET);
  const TAG = 'SA-protect: ';
  [reg, ev, log].forEach(sh => sh && sh.getProtections(SpreadsheetApp.ProtectionType.RANGE)
    .forEach(p => { if (String(p.getDescription()).indexOf(TAG) === 0) p.remove(); }));
  const protectCol = (sh, col, label) => {
    const p = sh.getRange(2, col, Math.max(1, sh.getMaxRows() - 1), 1).protect();
    p.setDescription(TAG + label); p.setWarningOnly(true);
  };
  // Journey: system columns that only the script should write (Status stays editable for admins).
  ['_ts', '_ref', '_verified', '_payments', '_receiptNo', '_receiptPdf', '_receiptSent', '_invoiceNo', '_invoicePdf', '_invoiceSent',
    '_f_passport', '_f_photo', '_f_vaccine', '_f_receipt', '_folder'].forEach(k => protectCol(reg, colIndex_(k), CONFIG.SHEET_NAME + ' ' + k));
  ['recordId', 'ref', 'submittedAt', 'programme', 'track', 'joinMode', 'country', 'city', 'editionId', 'type', 'consent', 'consentVersion']
    .forEach(k => protectCol(ev, eventCol_(k), CONFIG.EVENT_SHEET_NAME + ' ' + k));
  if (log) { const p = log.protect(); p.setDescription(TAG + 'ADMIN_LOG'); p.setWarningOnly(true); }
  SpreadsheetApp.getUi().alert('Siap. Tab "' + CONFIG.EVENT_SHEET_NAME + '" dan "' + CONFIG.ADMIN_LOG_SHEET + '" sedia, dan lajur sistem dilindungi (amaran).\n\n' + driveSharingReport_());
}

function auditDriveSharing() { SpreadsheetApp.getUi().alert(driveSharingReport_()); }

/** Reports any participant-document folder (or recent file) that is shared by link or publicly. Changes nothing. */
function driveSharingReport_() {
  const issues = [];
  const check = (item, label) => {
    try {
      const a = item.getSharingAccess();
      if (a !== DriveApp.Access.PRIVATE) issues.push(label + ': ' + a);
    } catch (e) { issues.push(label + ': tidak dapat disemak'); }
  };
  try {
    const root = folder_();
    check(root, 'Folder utama "' + root.getName() + '"');
    Object.keys(DOC_FOLDERS).forEach(k => {
      const f = docFolder_(k); check(f, 'Folder "' + f.getName() + '"');
      const it = f.getFiles(); let i = 0;
      while (it.hasNext() && i++ < 200) { const file = it.next(); check(file, 'Fail "' + file.getName() + '"'); }
    });
  } catch (e) { return 'Semakan Drive gagal: ' + (e && e.message); }
  return issues.length
    ? 'AMARAN perkongsian Drive (sepatutnya PRIVATE):\n- ' + issues.slice(0, 20).join('\n- ') + (issues.length > 20 ? '\n…dan ' + (issues.length - 20) + ' lagi' : '') +
      '\nBuka item tersebut di Drive → Share → General access → Restricted.'
    : 'Semakan Drive: semua folder dokumen peserta dan fail terkini adalah PRIVATE (tiada pautan awam).';
}


// Logo Serene Global Solutions untuk resit & invois (PNG, base64). Kosongkan untuk dokumen tanpa logo.
const INVOICE_LOGO = 'iVBORw0KGgoAAAANSUhEUgAAAjAAAAGSCAMAAADKEwslAAAAkFBMVEX////o7O3a3N++ysuprbOUlZd/jJ0qjFshfFADez4CfD8Cej4Cej0CejwCeT0Bejxzc3Nubm5ra2tnanAHd0AAdThmZWZiYWJXXWouRWkJLl4DLV8CLF8BLmEBLGEBLF8BLF4BK14BKmABKl4BKlwALWAAK2AAK14AK10AKl0CKVwAKV8AKV0AKVsBJlgAH1JfVZygAABez0lEQVR42u2diWKiyhKGI4szZlWTYAK4oEQFBd//7e5f1exrk5jMzD3d955zshhE+Ki9qm9u1FJLLbXUUksttdRSSy211FLr62s0GmnFhe/VRVGrAomm64YxHo/f3t6b1tvb83hsGLquKXj+28JE04HJM5Cw7fgSR3F8pnXC2n/s9/sA30TROU6XbQMeoKPA+c8tJgXixA4FCgfHtp1lebku/+dj42DZtk3fnOMTgUPcGIbC5j/DyhtEClCJTv4mwWS9d1crd+XSv921d8R/sQ7rtet69GN+0Yr+BbICCJ0LYfM8VsLm/9tUGY8hVVim+I7vOktCYbPanlzHXa62K3ezIVw87+C5nrfztlgORA1+SGJmudwTM+uN45LYiVhNvUNFKWj+/2ARcgVWykoIi+2al7fB8jwIEvdjDVYgUki0fGyOhwP+fxCvcukfsEX/CQ6bw3G32+58EjtOEMeh/f6soPm/kizGmKyVS7TJDJTVft25Dslq+c2OVnBYu6zRNomk0dS1/j+BZRtHvuP4O8fle76EDLkCMPRL9+Pjw3U2G+inSwxBo0yafx6W+HJmBwcWirvz6H4HHrg5fAKYQ7YYGP7ZDmaO50ehC08KdrT9NlbK6R81WsZv7AkJWJZk3/pnz93tzmcIhx5e5IEJELQJfP98WoUu+92knBQz/xotLFriGCaG4wUfUEFuEJCv4629wzHYlVeOQP5tAZj8GzKQN/wVonqHHX135G+PWAdwCSnm+MKg0dVd+GcCLcbzexhvP+D4um4uHlaplJACJn0xOVK0Alq5mNnvt7vdxtvtTgRLQLwcvC1MIy8ia2l5Usz8Q4roJFznFd3AVV3XDAIGrOS/KQJzCAL6zYlJEsB4B/oXfs5hvih+f1N+09+9iJYk0OJ5jgjWlm2PQzcwnEoKcmBg9vhCuHgI2LgUvHNcsY4+L8T3PPxnt8N/8DKfjk0W0xHnEF9CJWb+blouMYwWh0L4q4/j5kNE3AYDs6fXMRVOsoiKKIriwrrQ4q+ghDx+5WbjRx6sm9UaWskLQ8deRXCbDGUB/4V2C8mWeCv8IUTwoY+E/VJQNywptuV1IkB47ZA08rdAxt+FEE8OR+Sc6JIshHMpV11f+LGT4INX+Ulqyoki1z2f6MuL/W4qzfSXWblv7+GJSFmtlqyHVptNLczG4uPUCsxmvTu7kAqOH4Z+IkEo6P9OtTCiGIarqUqLS6yoloaqJN64SiK+pDLI9zfeacvQvY8VMn+PB80+0SqxcZPVEJdtBAa+zs4Tr1lxEYMARXCCupdhgVsAlJZN2CxxfC6fCO1IIfPXGC7vZLjY4OW0+iwwrIHsiFi5ToUUFWaZVJjF+IVUabM6K2T+CuESn11v6RSFyyBgVmyt+oKVtyvX0o2o7pNS5OdgDWTCd1OZv3804vJ+vpyWDhUjLD9QABXkvJCfc+CAW8EZOsFg2Xnn7RaW7zmCbRuSS0U2h2Bl9M2FFSFsGeUx/Tk7F6ooNXFRGlfO+1RCcQkwZOBGYXj2dkc/TOyVb2WleL4EDd7vTcVl/ozlEsab5TIXKTLAsD8Uer4HVhIlRDroByGnSNFlrITMT1suuOwonFw6rjBD5IEJw3BHpZXwg96p3mn0BwqKx+8qkvezETqYA0ubLBfvNAAYBO9Bi+eDlpi00B8sdNJNpZZ+EJcIBS7I1rirUxK13dPKY/9VUxcBXJgt2xVlgkgPqfLb/5Bf9GzDzqVU0WqfBlEq5Ss1RXT21uctlcVsdvFF1d3+10wXj5NFK4gUWWC2e4RabOeMcKsqnvyP4XJGmYnjkSs9ABhn55ImUrT8x6Iu7+GZc4uoWiCj5XSSAuYEWj6iiyp++49Jl/H7JYYuctfBx8d+2wjMPltCEUWbI8K5VHigaPmvLYNw8bh8bl/homCqZMunb70dYi4UyVUF/P+1paMwark8JCkiCWDgYnuHnRPCcrFVTe1/DpfnELgsT2t5YFbrw86jPnmliv57tu7Ujvc2hV2irTwwHKCLVfXJf9HWPVM5t4e6S9ftAoaq9lFBu9utVvCjSRc996VrqDaOSyvx76F1dWr9pbbuOXCW5bKoRuFCSWjfD3dnZ4UabDvuES5ouDbN8XQ6nc0ta7FYWPP5fDo1TTWH7B83Xuxz0ou2lwAGfUMnLwrtzSXuNHRROTkFJ4SIWDNecyJnPh2bavjCv5pjBC7OymFe5IDZRbBdLp1NQJrBsMxm1mw6mzIzs5wbEjn0b1NXxs8/lwZ4v1ACgMf+IEgnA0wcs+midxUVTK05oJjj31OIGJP/ncoYJobRAVJT5Y3/U+LlLY5QG7XylixfeoDZ7iLvEPh2Dy6aObdIhkxhq+gjw7LGoxHpp0Sy4H+plmL9NFdy5h8ydjGkw9tuK5jkX21pjO5JDNTF16tVTEG6+K0bF5goMysVHQakyCjRUqSjgI0JouZQVSAHy1pYSsz8I+LlQk50WhfVAwwslyA62x41MHcxOIXMAA9Zx6phzWajlKUZbGDIGQPe0xSgWPRKggjSSEX+/oG8kU1NRnLAYMxCdIapG3biMjIZl8U0v/0GxI2WGzcsY+ZoGgIzM3K0Z3O2aOYzU2Wi/mrx8gzbdUdjOpCH7gUmOgcuOgCinmYfbQpxMl9YxSYyE05SQeEYMzJgFjNdlPZbi8zrns9UfuGvFi8YmeHCm8bwQo+xaAVmi+kIpwhR3binN0yfslk7Ld13AkYvQQWRM7MWZmrYzDN/26r8qVp/TybAjh3hFTEXYsxYJSEgCr4pcxSe4wiu0XtPl4+xoFs/r8R+AYyll9WWRdZuQgyqh01mhk1gcKSQ+Sut3XC5PeVY9ADjh3Z4sXsyjDBf5ol5UvoxBIplVF9pUapgqt3kxvCMozaz2WKuBrz8bUt/j6kzbSkHDKJ1odPfdkoU4IZbZs2sqQEDqUPEzHNihC8+50AfVJqh7tHftKCObCSNlls5YDzMXelvbGdewIBZk2YAoEbRjWkt6Oc5MfCf4GaLIDCoU0LmL0odhWAF24msnB5g6OuP4Ox4l7i33gV2CZSMVecFwMDorf+YwnmUY9KKTdwLSjzR/62Z6nD9e9RRVsdQLLVMqeEqb1EctY3WS5/yAO/9KsK0pmzHNrwhREYDMLCQp/ybUbF5bsrEIDJTiuSo9YeDdakYqQCTd4/wz7zIWe4oKS0xAcEkZZL5PTVgZmbTqcwpgV0K2SAVCjUlMgaLuRIyfwEv8KZdDCvdtgKTT7/cu9HJceN3iSfdoMTQ1Goki4EZt0glJqaWuEz8JWXJ/HlzN9za/gn9RrsmYPLhuRzHO2FyrpR4AROzqj1SjOwSFo1HMRdUAbEwqtE/LswDg5ZSS390jZ7jcBmsDh8faxHarQBzzhb/Ntr4MtZLEt+FImm+ux3AUCIBtnKVGM3kFBOWZSkH+49G61wnOm2TPWnyYXRZ/UL2VeRG3gaZAKlmgBGH+qfzlntrsOPTfCCdXHFkk7SailtQDpsDv8qQ+VPy5e1i77DTkAQwp8jF0I7YHksd2JxTZN8y238NWdFCnimIGddrahZc/Ys1VYbMH5Iv0YpKpQIJYKJt7ISyEwUNUh7T9vtqstujtUmnBVX+LoyGw8K35lCgIuYPlWLStr5wqD0JlbQjdSSnC/Q5BeDaDJjU47bafq0zFPOGPyfbl9ZMZbD/hD6i7NFyKQlMYF8k1RFEhEUFUB3G6Zhe0AoM4nfkEM0brGJN6Cv88VyZvj9vvyzdZHuAbT6741xeoVBH5wipI9mHGrbGfF6JvlUKKajmux0YkkDzZpOZqvcs9rAXipgf9qcvQrrkxDQCQ8uNkQt4kzUbdDI0GjVKwYfqUklpPVWzTjNII7GzpIj5yTW+2Lx5dA8wRAz2UAxr05A7xIclfN8uncXJxA6JZYiAb6PNZAgLCe+hiPlJXkS6sReYM/ZBazBfDPQXaa0eEm5mlx8z4qheFzAiRTBrRkKfkfyZt/1arW9YJvJHZ1lg6sHdkUm5Y2vaUNOvcWa528IYifpuvbNynAxbq1mvaSyhOgKDat1cP98YYR5muS7q3LCwp15cM3e1MZmk3KBY64Rmi3dmjbv7CHqBwXHmjbVXPP2dbCDRM6mI+ZEADLoD/MN2u+8HJkIlZpUXVKhQ6likdqhU28xHe+uiCa1T3bCE6ANGm4nqK73CCvbNmnKbG4uY2VzFY37EoXbQdiQFjG/XeDFmiyl1KKadIKh5oao42DQaF31DkVhmN7DzHi8pCcbgsIssGEOsgDLRFEnVMUzrXBHzEwav75yyQoZWYLgKpi5fDBi0OrWBcLuZuHdiMtCc+qNnHHLrdsF1jqT0mKyjOcXoyLDl/fjo/ZJ8tei+nnMHSpuZo9ZVDZjdFvty7iSA2dRqpRAGEQ81M5Pkjzn4ylVxbFrMexpcCRirN/LG8V4kpEwxq8pioTJNgOG3tCptBmp9jwET275zPATnXW23ztLUusjx/TovuGtGXm9rTmnmmAi9Jo1nQgbwDDKDd4UdNQAz7wy88fw7g/uSKD2dihWBjBhXhYz1OMkrLUx1U79VIcUY+/JxOBRzR/WFHWzcC6oZavZupXhbS5hhWkhNzAozyNi2mWIQGbND204LfHTxghIwvAU1T0mE9pnyX4vDsQwTWojNXOGbYbQZZwl4/Jlylb5x6TYlHAMJYOIwvhj1IIvZtAfn1ErFTG1Z6RIyCJLHNAVS/GWyxon9zJ5RQWolx2CThY+CP0qHJ5KFbTGiyoz5xhT1afmBfetlgLEv4wZ3eNSycatJffOJHEhv8jwzUJPKJ84cWqmKSUZoJlzNM/+HzROrRBy9tOS/J2lxMfBMmTHfp5B2XNGw7gUGc1Qvb6NqfHfaUYcyMgQk1qJN2AgsckfHSifbpVPuCogU8QErY7NpN1FNEDNdjNWd/a6WtdA+r1z3xPuRYM7U6dQ04XCzwoTey7tWy+90usIGey0WbJCZMGAKsqO4MjRm4usk0D/LXHQhn0gciW4ks3WCrzYVOklllb4v5xi6HiaSiYkvLcBE0cnf+bZRG9xhdZVfa1PWN6QeROAkGdycGCQVKZL6VeV5vemfsBEN02ZKUHUVfesspuYqfvddFm/oRITFvhsY7xzWDBgK+nfaCgYHeXMnF34POcdkz85K5m/i2xRlT2YXC7PYSKeCc7dtNT9QEWszFkdqM+rvWM8XZB27gSF7N9j4TlxRSGRgdofapgseCaQ3hVVoX4HEZyaALDH5kEXLWLhJhth2oBK30YUNY/ZlKS1VgPdNAsYPPS7V7QQGUTunqpBMq1shpeHbqUysOUkNEB2jUXd5MOmzxUzr1IQsYmbKU/oGAQOFFGXANBq9tOn0eudcnkf14GxfPQJurtSDTgebyckEY9ErPgSpcxXw/Y6pHnYUtbvSnEHi7nvsG6zXGgG674jGsTu5xI7OFrAUMBrrG2vcg+q8WRmq9cWkgONEwbkbGC6CsePnWo1tT3QMxqfVY22UhjdMp3KuMNMws7TuthYWMVNl995cuw8pWJ97gKEctV/NIem993c0hsmL4YX6tYHRFz09TmnVlrJ7r66RLgjBLKkrtgsY1HxHXjXGS95t9/OrcxxO0o4QKkkOGFKGFNwbdYs39sznyu69ctDOd3dnrxeYOK7EYHSr9/ZSKe9MtvEjsWEk+7Q5MtedX2xvx1brCxrp4nulhthqOSb/8BhFYUUj0UNuTXvcX47BTUdDJIwcMBpHgHuKPnUR+FOu9VWDMDED4/cAE1AZ76iSE+iTHcJRtsyb6wPDnfu9Fq0I3ykRc1WN5BEwQQ8wwcGxL8/VTmhL4n7NpREYBozRFkGuhu/6chdq3QyM2sF8CaIeYLYfy0oaiabV9QgYjTWSJevXDgNGm83m/XE5MfFBiZgr9pZEUsBgo8cKMOZs2uOkJN1I0rHWYcDccBtUn05iK2qmZlPdXK/2e7c8eLtz39qs/LKTRDGYvqpZU6SddWlgpkOAEfaJpUloLiVirgiMLwXM8Vzxqk2Ksml9IxBn/XZO2U0fAIy+sGRQGMsIIrXknSTH2e96gaEoTFw0eqkPus/7IStngEYaCgxFWSQOry+4FEJllK4FjO1KA1MI9NIw9z5dY/SMtPsiMDeiO6BXdpiWdDZLrX7nNLR3EsCcGZi8eErjcd49t2rMm5DIF2IPBUY41r2v5wm/qhHyWsDEdrhtyU6XeKHcQF49RXNa+qwHjsVOB9Rh6xaPBJEGRuNWtt43YNU1t5ROuhYw0a4fGE4++gWrF4UNfTk98pL79dYXgElcZlOm2koVUl3PholOEsDQcosFvWbvHaDY/XQ+wD1hYIaIAlMuLihykDPlJ12n3M53ZCQM1W56xdCd3jdDOZmJOeDBToCRNzaS8gVdythRoZgrxWHOjisBDFVoRk6xia3vvmrToa1kg4HRm6ZRNY+tmimddHOl6gYE/ZeHwPd3vQuzVi8DfJ4595/pg4AhYuSBGU0lO0nMvh4DtaTX+ERznM87ieVh7rct7/Ty0N0h3qxwq4fUx425qdKUOLKlYnfXmwvjoqvkJEMMRn9XqzQ79o6lPtdBekDnIbxDgBGNAf12NfcxKZ10JTcpcoJzsN9KqCQPRXexpFLiGarDuuEJmOkgYBD2n7XvsFTZbEnNcrhW0wCaTKSA8aKVvzxLKiV93rFXX6tKGgiMJjHMNSFrofbfut7uArF72koAs1uvP9bL6F2TLdLuLZj5qg0jXHcZh5lDMcqIuU6bCYK4q9VOChgsJ5bawIT6BRp3Le/OKw9yq8WGOFIOMw8KVpGYK7UNONja/iwJzNGRMnxF7cGwW6RTBbA1DBgMp5nLGCf6Qs3VvJ5OCp09iDmfzxLAfPhxrSW/eao3Favow4ChwM2gtjODGZuOpBrflNV7c60Jvc5qe5IExt2FCMf0EqPTNtPD1AtJAZoypQ0ye2SbAkxrQO2fWn2hGG8VUP90NdzLMxsqP8NkEGxr3keM9KNf2g2FRwkNAUbjfQVkYriURlCx3muJmMgO1xjgUJMwjcCcg8h1+rbu0wweLjXYoOqZJNRc4SADgjZVNTHX9Kz96CgJDMY4eIFny28O+q0WO9vWUpKDjBgFzNUcJTTMBueTDDDH4+bgYbRQbT+2P3LmJm9doss5VKrC4ZoN1pE0MMfN2tk6dmz/BSMqxUxOTc6hUsBcUylFbhg0bmJy3mEaSDlHsAucYLtchW//kBWpqXl31969b4W8tRQwED3BYX1wlvH7v/PMIo2ggLnqZMTl1t1KA3M4rNdbzJG3n9uFDA3i1dJhvDSNN1/5EN7iEi8U2+EMdJek0giWAubmihuyhY5/oiUNzNI7L70O21czf/0W6wXrldeTWK/5Ej+4fXiYTCZ4Gb38V7Km47GZznW+widUFTFXbmlzl8OAcZerLfxr+1lvFTE6mAEUDy/Jus3WZCIAmdzeFn/48PBQwgl/O3kRBAl4Ps+Oripirh3whWvtnbYeA1Ma+FGM0ByytYqOa89fuhd73LXfvT7+9fuF73yGxe1EwHF/fz+Z3JYpepyIJX5wK77IhBLDMx4zOgPJ0VT28fqukhOtojow52ZgDnuiBlvMRjB+O+8e7ej36/fT6xNDAEjubpkZBmZSAYbXA5GUg5P9+jFFR5BjGvLcIMingLmuH4FpVG643EoDQ2uzOQYrJwrfejtWNWP86+WR7vUji5inu8ndfQMSApiHKjB3ExZH/D102aMwgFhfjeWwMRUw1yZmfMEmW6tBwLjux8fqBA+73ZQpiZpEP70+PuLG3zfJEP4ZmcBP+W/v7tg0JsH0+Hj/REjxr+hVdLTJiwQ2xpsK3F3fjrGd0yBgguBjv10tnSWQGcuE6Gl/cogaEg8JJU+5bXN3N7mfpOt2Ulj3949CHD09khR6IOt4wq4V/+kDq6luakaGylZfnxjsnBQ627MnwYrYBx0F5Kdgvdz6y72clEm3nCVonp4yVm4nT6xyHjNx85TCwlwIku4n908kYOg/T/cPj/e5Kc228esTdNTY0FXly49514j5xvESW+GcTlLAsL+03iCOt1puLvabIX2v2Olm/UQeN1TNvdA6ZdebXe1czoiwjTB07lNpdDehv0z+9EGYxGNdyZOfivm6YbzikIwsMFwdvnMDx/YHISOgYf30Mnkh8+X+qQoMBWaeyAG/J16Kq6KxkpggZA6ORBj+/mXqmhI1P2H6YmjMcGCW7noXLh20R76PBz3cbAlToIYjNPftwOCfp0Zg7lPJI14DRUXUQOPBqjGVevoRteShuy0YBIx7pp1pHQe7Acbv44G1ShzegzLJaYFj9HDP2oijv0QDYSEwuaOVCx1WUNlLoLAeYFGLuDKZwmPFzDcv7S2OHT8KPfe8C2WBCVwXtTIeRM3KOZFmGmpDaIkhnMqXe3KE7nPLhf8jvide+CdlYMQL+Rt8m1g+rJ2URfPNaglCJrLdnYd2gtaiqjzpVHSzEcuDtHG2l3CwmCFBAzsYt/jhDvYM7jwskoeq4cJypnOl8og1HNzwRxzx9tdYFWh+q5AZ25ezE0XucGBYPzkOnK33t0+EPsikEb7ThGIu958EhsTP5IktmqcHdrl//1KBmG91l55tWL9x2DTRrAcYQmq7dbz4cnkfG8MNCKQRpmwGI0bX4BCl/lA3MIlBQ9BNKN5DMeHfSsx8q/H7drmE4TbY7fzBwEAxBRQBji5wmj5jdMKioSDNpLakgUlNmtfHycPj0+T2nopyfn8GYLUGmDKXyHFRJEONj8xHHzAo3vRoS1Fvfzyu99FyeYzjTzIzEsqJIr4iMXD/eCsBzFMFmMcH/B/yBcLq7oW8JuU0fScybzaQWW4jjOrFJuh5kqlm1xwSAZR+lSK0dtFeS3LmMxbESJRgPT2+vCAGc/d4xwHeik3TSEu+HouL3SaFzHciw7aM77iRQ160DDCeSyuXOkvPsZ0YbtOz8TnlxHE9TmQLYJ4+DwwJm8nry1TZMt9p/o6hmULb8TwQkwOTc9MDzHZ1Wi4dZ4Ph8+9vn4mIwAhmx+nxhUXEXRbfrdi4UsDc3cH9gi2jPKbvdLJJM0HMOB4kTNAHzKES5kNMzzlHh+XaCeE3xZ8SNKSbRM4JYd4SME/DgIGcooKKp9dfyvq9rljRqwboO5hxHSp88P0gcLcBRlcBGN/3OeibApOmFArArDeR53p7P/Q3jmNHF8SBP2HRCBsY7g6q724pbfT0GWBQSoOU+OT2BdavEjJXXGZtOP/IGL+ThIA9Ep62K2LAj3jfimpVZ+NIRVoB/qGYXkSe0/Nw14mY4YQTcoso8ZwkNRE5MO3u09NT6YWUpIKQUff5esA0zTogZmx42n7oIM902tGMkKwzRQYYIoYG5QloEAqGpBlGzYhNYMRuURB8j+BKg0xpRKcGDLTT68tYqaWrRe1aSqbxkMOeucQR7rnHM4jSZkkpYEDM5oNzB2HoLI8ksN6HVsgJc4aEzNP9J4DJVRUJGaWWrgbMtKsBgJQTzODYd70iMKduYCIUTWD4w3q92mycpefa9uoEQ1joJ22QmBEW8OsXgMFCTOa3UkvXAqZzTg8JGtJOMflOzup0Pm2jAEAQM4G34yS35zUBgzIIFxIGVZ0bz93BoqF9SoPg5AhqpPegJQv4gXLadyhluK8B05bCLqID5PB/Rcx1gLF6x3gDmud3G6ZIvF/ajh9GPm/1529QF4OvCBA2WoJTEBZ2Uofd6zou5bRBFH6LgTMOug7ciH3ut7EsNULMQDORy/Q0qeBRBSapAk6/4sU58ddX1a50Fbd6Pjck6/9Z1JCwCWGXwBrGNhaevyFhErHRcsQXUUnWuO6GFl4pzBrPpcieYy+XMIVP9jtkjSGhokAsDOAJR/PuPwEMQ4MCYNVzfQ1gZpa0C0FGzbOgBtbwabt0vNA5+j7tFEnM0BL7odDysuWTkiKZ5HNweOPszu4S1KywrTpHhfuruDUg80TNSrfdwDy2AYPU5O2DIuYKwd2ZNWhrCZ7VMH5+e3+3bRY3tHzIHN+nf1jCnF03RYaiflHyH0LG28Go2Z923oHTCCGF97Bsu1fYYKrI49MtVecNBoZ9JZi+t6/Kvf46MNNPzYSjoXMGwAE38SVdcQwiErWTrA0CxP6GhVDMVHFEzxe/9JFDgIjB8vkg0FEwbVpjw5r5m+vzgE3WXSANDJfjTV6UHfPlhcG25temFQKcROSwZRxngqd5kWoiuzkHLRUy729vz+OuZAIpJiDzSPV1T5NKP8pj62KsuP/t4VH5Sl8f8TW9yg5DoxGPLTOMMfB5fnsDQbRIftghULJLS/ySCMH8qWSGkMz0sgQZ0i+3JGOGAXOHoK8qePiyXz39lg1jRqNRYfRdZYmpeJ8acKePX16TIUSDJAyNEAEvKub7dTdpOv+3NLv+6+WBW5oGASMqzIkYZfh+1eqd/uXD1rWKWYNQHpuw1GktDQyHiXm6iDJjvrbG1uAhXyNhdPyg1qy0To/gMKFH4PXpgWc73CddtpWqmDx9kP2CpoX8VkrpiwUO88XALYZ4X635/KfkkoldAqeVWkv9F4f7xfy8YcCoiO9X04+Ytq4PHLdNm9v/1Ex/vBt2oa3iOTLByyNrmQHA3FPdp/KUvjqdfzpweDbtlDcfvmvISDhIw60s4NmwbRaEzOPLPQ2AkAFGpLHpFcru/eKa0lbCo6FqbD58Hi4SnbPp8KiPTtuxNWlNbcwzIFqBKRU9pF9w6lrZvV8zYmZDQzEmb933GWBm88E77Jl4q5YdJ0weDjOpFsdUimJyeu6opRbrl7rrXyuJmbbX3V1tr0cK+czm88HAQP9hteg/qKUJAv6ywLBOokEyyor5WiRmqNnLwMyHKhedeBm8h6c+J17adqElYh4nEsAUi3xfVDHVF93W2cBNhnRsPD2bDb/1809IGIO2RW93/LVfry/tLftVu0aE75TZ+0WdRKbFoKgKhBJ4Gbp9K3a5xhsNlUtsL3XwDGImssC8JnPGb19U8O5LRVTTgZ419j1DcGSoX83AzAYCI7Yg7tKYJGPQRj15kpAwtHiatPKTvhIZG8PbHfbkoyhiNjijQMBMhwKjL1gsdakQ7RdVO7xOJIHhoeIq2vvF5qTZsDicMUdAZaibRO7YYGDg9M/6xJ/+myp27yWBeaSx0sqI+ZJOssh9GXL7EUzDbRxoxCTAjAZu+ol36jOwDEz5vW0CphLFE/OqsE3Tg3Ksv5qAbA11tIXrB/vinwJGJ1HWL5XG2J5JHhg41irY+9UEJIIdA24lHnzLGrrhryFsmNHNUN03632fEVwlGt9616SD8rDMhEvHH1Uk5uuxOySHBokY4ewOjA/TzZ8PAmZkUvZp1n9ixutDul1OFzDJ/F8Ao6zer+qk+aCyGPRkI6A2G30zMPqUl0R3JFLX92k8txWYzAxWwHxx6VSvMKTCRefkwDCr9xPAiD+RUR86mq/vmodRVU0aBcxVuk1m8yESAx2TiKcNS3LT3Z8NAoYiRJKp9NEv6ta/lwDmlW0YlbD+soiZDRIxY5ZJ5mBgrPGwloapbPbJpEmKkwotbTXiCphriJhBiR5KQA1MDBmUTxiUgqBqXllfTMcGgQ8F8ZJutlQHhvPVU3XLvzz3YzbkdurEy7DQHam92RBgNFEKKvce2m+UObxKAaNsmKuJGPkMNCWs58MiMVzYOQQYY0gEGn4S1971AoMR9Q8TBcwVWiAZGGklYw7OJzAwA8weSlRb8nbV9BVbGstIGJ7FqgJ3VxExA3oBKG47zLHmYM8ACaNTHaj8+Jrx64S2MikB09gJSZv+varUwFUcJSgZ2RuksUQaGh0eopLY1V9IDwEav04eH1tzSUUBA2JULulasRj5eC8qO+ElT+UmOdAwh0Qlyc5soK5vSCTpOwsb5nEiAQx316ps9c01Ku/mpARkhQZanslR0psmxeg0KcYwaY1FdJ+KFMjqmVFyaDrGL/AC6tBuHW9HVTpTeZuKjN7HHlY4NUDtkk9q6se1qhzIkJX0Y+dsJZuF6Xc6QUKEzCxL9F+TzKJMOC3GBYgtuG9E/ITwMZOBQvX2yiFVfRr2objrmebAycfHVzX042pJa3JLZpJmw2i6mAk/SaO5ZYjJWouFaCcQa5rKlnkCD615/k3+S2aJyclnQhiswAZEEl+x53lhjm8jLgwM9bIpr/rmWo35c+nwHQQS3KoZRMqcSUlAIArKK2dkXqYn5YrqZKiEC4eZTYkaDWmkgd2V41eq72YmGofEJCOF0P5IwCib91pKacr9rLrEvtP6eGElFEz5rmcqqAhDBgx9R68V8mTeyBSPaSD0IGz4ZfICRsPEGNpcdNKijZ6yTY4JGNVmcsWxvTTNodu3Zg0EeUB3nzko3v55xskss17EEsCwHBH2S6qVUmRm2YESqKwBGokGOTx1AZOOLbt9UibMVRutSc8s2u4UzXWm8kwrERRzqyxA5sKcFdasWGMzWTTnBQxgSuu0ZN5YBX6E0krI41CyKTXqaoQpZiiI4UGJzb60qKIiYLBNm9JIVw3GtMXLEskyzzSNNc9u7IIER+L0sNejJ5MyS81M2RiiUTKmVXjfVCUlvKe5VdRWFBZaLGDVaDL1U5jdmySj24BJiFE9A9cNxsy4/d2sjSY0WSQUJEAqB0g7sYvTEVVJs0+NUR4RumGXfJ5qL1ZJLHkAUS8zSCTdTiathZmp28Q/vFUa6bpKiR/rRfHOYrPXKd3F1LQVMmZuCWIWpi6115ppSTSz0Ghxw0ysX5Y5rOyAZNeMcJ0GxUgAI9xrlRe4sqfEdukijeESLezvCgN1npgdc1I+YtjdeEB+W6q6RSdbBn0vVqLnSJpZpJv09ijv023Zny71Coj4S1I+pYY7X73nhA0SYfiSbFkkgbUpjye0hFnBoVnugLMkS5xEMlGXfqUpAoIc5LE4c23NG7eoHY1pbu/TvRQwjypqd3P1tLWQMIsxeUQLKwvIcXSNImuZpcLTfizJ+D118M8sTbaab55JOOHEs6yBz1/XTMYLDWyWBOblUU3RvH7AdyFyPWxBpCG1GSuh8n7CiMcSMJJl2lwErskNEynPXGRoUKRO1rA1r4x51n/z5iaTli1CCy1J0Fuq/vvbzJhiWmhGAZGmHbAMRktOxDAwEmxxGrxO1kh49byK+VGeQXXXAUwODm+BowTM9dfIXGTZZTzSs2nrntPIQM5lRQy3vfbHbrn0u60ZaaQl+skcFXoekVdEnW4bMPm0sls1CPz7DF8RkIPNMO6MtXIfv1zhrQBmJFXJ2ZVFIv2U+UsjFNrR6gUGyPAmW8pF+rZNTkQ6x+y+w6MZF17KlOnJAaOz6SRdaEf9a1TsTV61FDCq+vubXKXpbCrMXUOmJEJmM2OyYabT/iqb+cKSrRMd8Wjn+2R74voe5+X84x0SjyrI+33EcGi+92HnjQekeuzZ6J3KjKpZSEZ2RmMacfg0kQQGNozKIn1nOIZjZRA0Rl/TLCUPDSlg+tqSRNGfZGAH9u4L56hlgMHv7iYPSiF9czjGmvdvdGPOp1Jt1tSM31dCZ9LcmYVcGQz509BIk0cZYOh3kwelkL45DynKXhbdT7w+k+uZJ1HU8yqDs9NyQ6YxNf4FwuX2/lYKmEfKUisP6duJYTumhxgUdlJ7ii4RkOs+EIVgZHcUNH6/irLu22Zgsq9ek3ZHNQnxh+wYTkUuurxrDa41XtLXbEAqqYc8Ue03kjF3Xx4nj1zT0AVMuhnbE40RUiG7H2nRX4hq/k67wqAX9Za6MDBGzwCZmVRbFIZ/k+3CrHQDwzWbgOZOFfLe/FTMV+SVuogZTTm73ZMgMOBNdfnoYgKiTHu/8YvHTU0459gHzIT86Yna4vwnieG0NQoLOmYkCr3VC0yHPUtJ6qnMQDtSRy+iBanfhgEwFH+5fVU5x5sfzkTOutIESdZa751Yp3WVy0xleuhoT63yatxhgLdeE9MaKCWgInY3P1rtIJqGFu32BVE17+4jImDatZYkL9oYPdSTQudryyq2yKKFVjlIPx6QEU0fljFqHyZudQdy9a7Nb5ASmPZmOlm83L2UWqV7iUGfo+Ll5xNLi5mo/W4VMjo1EXRmCPSOjY+MBc+N6LFLdRIvL3c9wFRbkl7UvsN/wPQltSRykW3pa4N0SpdVS8CMW8uIqY5O6zGmflH30SNSQgkuNJe3vuFjNlwVr6J/Xl9UBumPqCXuEEBq2jK19jm8HVvVaK2bo1OjAg7faZeO9F8UpyNinoq73qdV3gX7Nxtzh8jeHap4FS9/Si1RZpC3+2u2ZESVdysx2qwFGBqXOevhRf/18sSB3ckDR+K6gLnP5iKij1rZL3/OvyYhw2W+LVOqRjyIszWLgCq+xigLTSbqcsAS4+WWBUwl5NIMTD579fb1t+LljwoZbjhBEtFq6kJE1wk1upmDgIE+ms46Mw/a+PfrA3XbT6hYKo20tAJDv3q8S/cUUPGXPytkePIc1fou5g2mjDZetO/UBmAa1A7Xmy9MrRMXKtzlSoYHgQdG8N52AkNzgxQvf4e7xCEZrnmY15sQRSKhxVQZN4y2QkUD2kba4y8CF6SmJ5iB+XQ/KfYypnHdonuNPOM9Wy8wj59exyrf+FfopcTDRo91DRkiZr5oHuph1l0o6k6w2vNH+vjX69OtiOw+VkRKEzDUfESZaSAzgfliKl7+Dr00X2RzyGrIjDhi00hMHRjuTWg1d/Xxb/KM4OvIAjMhYh5vH19h8Ch19DfpJe7RF8qphowJ97sxym9WA706ZzS1Fix/3XKrIlZ1InwODNszBXruMKqXNl17eZ1MVTnDFwXDdZGZLUTvNe3KV/GYIIFodqtWB6ZsUxg0o8Fo00WThBaqlJIF5ukWxKAS70WpoyvYHuZVHzkNDpOVTDK0ZuNSKA/OEk1912vBYrNs0sxnjecE4fLy+srAULkLR19KeaPSt/xNorAebp/QM4s/VuroCsv4PdVHV7Vlxukg5zmPhxoVhceCjNlRJcNoFmWI1ThRaqSTX/T4klByy9vY9AGTmjhILkEgIXmkxMtVZMzvl1+Gdl2pxWKG97RYwJrRK9nKMhFGwRQ25o2hP80k4fLyQndeECMBzH1mE99R7EWJl+vJhOnrw6/xVcUMNNMiGdVMo80KkwsNDgsXhYye+c9wvs36aWgGvGjgglTRQxbL7QYmny0lNNPLg7JerqyWHh5er8yMnk4U4ya0GY1iHiVhYapxyZHR0wHjulm3XTTj16/b1ycqd+EWtIfELJEDJq3vff09Vs7RddXSr9cHPMXXZQYTW8bzRTZqk6AxaAQRxA9UVvZWWurp1qb5gpbfj6/sRZNgecjaoQUwkxIh6Z4BtHjYKkpk7pEqgLE7Udro+jGUX7RfEP65tm6CoJmKcazp9ERgI4Z8J6GaUWNVBMa6/vo9eX29FX70pFjMXZcwNWDu7h/gSt/esm9kKG30HYFayv2SAzr5Pb2uDcxj6EzBiyU6TywxT77lfUZktrwIWHDTyxvBMjBPT22ZaQHMHSsk1D48Kly+MRv0QlEOFAtAhv8y9CtrfbE1W7r0+mZruUz6BQ+awvjA5TGvdCkOvnxqitnlwHBg9/H+FtJF2brfKWRgySRx1KeHl19TQ//hq016CKIFPWa0jxrvDDxJZutWgOmWME8EDCkjU9m632vJjF9e09g7jGBA88vUtZ+gZkQWMsHymmSKaB+1J6pdmNwPAuaekpJUUfWqXKOfcZce0tweOr1uqVHw96/x1fVTzZtiVl5fb7NVaRZpnMlcpuX+TnTIwuh5UdLlR/VSesfoP3TtWdSMjevLGjKHE1aebrMk0deAwRk/Ks/ox5FJcLmlwmmaAEbpuxeBzVW4SVD5xVKMmug5/5wFV5iWyaQHmOSFJWDIZn9RuPy0KfM7sX4fXx8eqBQp+YbX5De44U1eR6Phpgr5SuPxr9+sgZ5uK6timAwFBtro9f7KkSS1pEwZWL/I8L6iiuT16Um0/jw8ZGLnleQNuPk1Hicb841oNSMiNlaDSz0mkcLROFokuCYFVujru5K66QIm3XgPJjG9EtIJ3fUTCjwaynT5Q8hQmfUjVVqjyPqWppjek5+b3+AnlhEP4OjlN8HziwEqrWny41+/+Q+eBHvJDBfK9NyVrNyWOR0NCwdi9cX9acDlARW+T9dObag1FBmkCyaPr2I2D6f+njIhkxnFNHIbP354ysevVNZTRfEkSJDLfPc1YCjgkh6cvDllufzxIl0g8/CQGBeUKyY1kN3bkkapIDGZTCatv0jVjYjK3k2aVg8wd4K1O3EWRIupEox/h8ckYmm0s9n9Y+GGPj624VJ2jys2bWKl3oqyf5Enuqv2nfUDww3SXKc5eRK0KOHyF4mZF3ZnHh9vs+Fx1EDWgsl9LlvSu5porsytKSgiyJc+YHK36OHpPukUAHt3QhHB9lZm7t8mZtiaeZ283E0KmqVJ1+Sr0zQp/u1dqQKqrKIy7yhhClLt7olh5Sg0F2MoWv5OMaNPOYPMt/ppctuMRJPl0mSf3DYDM2kARlS/ZFUvZEix9SRSFrqi5e+WMy9JqO2pHMOXY6VAwl22cmDyI+TApHG59LeghcOHL5Tf0pTZ8m8w8yoc7YyK+xZgJjVgMukxAJjUwp4kzrOC5V9jBhUrxbwy3dfH+3YBk1sohZ92A5PNCCLvTPz8hb2h158rt1DrytBkuSDO+aU+0VPR/Xl6ZCDuRBf03d1dyTmi4RtJ/W3i8QhdV3LLhXnMuQQWLMp5/oehMdIM4qQ5dMfBEnKaOYJf5oWByQbO3ZZ+VbanIVeeUDA6VYLl/wEalN8Ko6YS/heKSCgeYqKurgrAFPNJt2VUUrmiWPn/ooYKW36/IIUtIrnC5EhMlUyKtAMzKXMidgN4SWsoFCv/z9iQkkqqZriIBt3QL7RKNQzii7vHl5f8d4QJxVheRNGEIuU/gw3KXkwmR9g3WcI6UVl3jNPjYzmfLTD5JWprFCn/TXQSdsZpQUxtpfUzogDrE9V7av0f88Nld4U1UnyopZZaaqmlllpqqaWWWmqppZZaaqmlllpqqaXWTXnKATWw6yrNolZ/mcD47f393c7X+/vb81gVPv/f7PlyzarHt3c7vlzi83m7XK7X64+N7wfRdnWK4zi039/GpmwnjvH+9rX1/Na00Z32POQQz5SMHlCwoL19fTXtmV4/6+dBjdh6w9uMvuWq89LkhvOP3+0LVuw4zhJr5brueu1vXHeZLBcoXez3Z6mRFuMLgVdel/KKG9b5nL4wvtgNJ66D58rhmt+EvgTmURRDQr7JnTOO3nVu3Sv5u8tb03GTQ55Pp9NZvPR9CDG6fRLXRbwRHeBda7nq6dnE8Wc/hK1LtLw/v4d4PVjxPG+/4rU+YEHKrFYf+M5drc6uE/Ix7bex3g+M7YiV4Ob0rWW+HD8M/fi9EZjQrh6u8H3+8+xY9kbcyffn/qZW4GiHYVg5qviqcHa1883f1o7fWo7rFF/r2/G7NgSYyjW0L++ND8A4dnCmtevS9FXjlccdDuNeYEbGW0yChe7TKjgc9h/AJKHlg9Z+vwuC0D9GcXgOIwbRfuu5/OOLs1yfAiyP1nZ72vF3Yp1oeeXF7+auttvt2vV834+bJUzorOg1+316OG+9X/OPtlsXtIv329CZr0hOhrRwv/AR3/s41+zYj3j5wYZWemLrtZsv/iF9LnF1xKJXu+7GaQMmDFZ8S1YrXIzVcmNHA4gRwNCfBqfz0d8fWoE5Oe7OP5+99CKI65LcAiz+VHRvD3wPAv4q+/U+orvbB4zxHscrx3HDCH8UnHc73xXAiKtEX+48P+TLGMX0byxI+vfOKbTjy3J1IkG1Z+S2292pAMye1jpbAsstRNvW2+8hzXCnnA5gVh8f69U+4W6/3/JPsAijE18TF98tV17g+x5O+OidSbGugIzRDUzobPfH8znY8hnyuX/wjf4on+36sC7ighfh1e4WmLcA42zESeJDigMut/LE6Db+ZrWnk8KTd1pt2yWMvVrtzsHxiAuDNyTKSFlkiy/OPluFDyAQw4q6gdHf7Nhbujh+FJ135wjXH4/p/hAcvQSZ3Y7vMa67x48eXufiGVluz11PLFSSoHt7piUe2+KKIj5F/npHr9uB1R19h0cXV3d5bgOGXrsTZ8R/zIuPtdudff9Iy8NjtFlBrO2CKAjWyV1f4qBd5qZmu87q4+gHxyjIj52LFbGOydps+DX8NT/HruvbzTYMzvrDxdF8b8t3kM8llLZjdHvnkgjAXdpuD97WawXm4tDdO9INw3nT80pLXBJafDMK1zy9dOJTefRYrbuAGY3tS+REJzoM7LFz8uwzMDsImY2XAXOkWx7QqRy9tfjEsEtbpQyA2RaA4bUrruK34oX593s6/rYDGFy72gHTdcgW33CSuuuPjJiw45wBjLNcfazxYARRfkAGpvEN8m8Zg/3aa7NhIBf5EF7Oy8qWtnx120uevm0vMDu+fVjirfbpt4fkqqeXrXrNxcdgq0/vcCMv0O7B6ZQfpwAMHaSAYJAZJGTcwNiA8RRf3lt2eYdK+jQwHt/e05eBSb+FJKYTXn1AUDg+HBm9C5ilWzm7/jdIgPnA09kCjAMJkwPDOmAXSRPzKWD24tXlk+0GZr3sBkZ/vzgO5IZTAIY/EOkHEuUBpDMY4fdjMcdG0mF9gPTauucYVnAcN39onPqngSFjZrWMvgIMgy2+3RzWLll6a4Ye8aTw8m60AuMAGP60lesrB4wrJ2GEbQezPpYj5gvAtFz9+kPKJg7h4rQCA15gvOxCzw/yw+bAhGHAGoisbTKXco/hA8BEURhHcD9ikvGjZqN39VmV5MLK3sSywGy7gaHIAOsU0tKBD8adk220Gr0rsqdhPCcnGdXPvRUYvEsrMO7ey4Hhp8497nxHjhh5YGJn5yXACJeAzU9pYFbLFVx+vU0fxUvXW5E96gVn9oGiMyxw0uE7L/TZH4VdGUauF5D5Gx0BzYGcx0MQ+CFHxTja8z5qljCn/JQCuvTrj62fnW3GTZOkIOe2BRhnw75C+ufB2Y88l61lQQg++eZ4pO88F77R5rhZLx3oIrwL2cUfdFHgoegtcRhnT6IIxxf+aIQ4Q+Jn47OzZvbcRCuv17nblwDjtRq9brDKnRO+n+7Sw/9OMsToduBmwAReh1sdO1vhSyVX2MetjDZkwlefLTahc4chIRmhk1a3GgeH/N0n9xPXhDzn087xSI95UZhG/6Ijh7K8YLMOzvRkQGQTMHwZ40vYrIgJmKDwVJKjFCxP3oqvb85K7nwUeCHJ1RbpdXC9DrmcCoB0BHm0Ics0CUTBfcGnobVdOchxLP0djn5O5AHbnOfG+DcBg0+YP4FwahKnjuMu5PbDGfLSi5yLGeYAis9pA2ZzqgDDPihO5SxBDCK9+eU5ywODU8SF2O4C+EQ5cYIa4uXMj/Q20SoEY0ccxrAvjrvaH9gHCITfG0GuuF5EQWXOOXIKUgRKiZkwDg8HxMMImIBfj9fFzeK9ARg/9PMwJIU7aeXf5slOCiiTqusF5kDA4CToY7ITJ84pCY3H0YaCmJG3XOVPFgTOiuz1y7gVmEMOjOvFjhC1YfFUEbXKP0HxY7S71Y3ArNcU8+0PxX8BGL6ULbF13+ewzKbwkw5g3i627+HeC2CS+x85mwuSjCJlx4u3cnh+4zxT7EAhrAUwgAvUbBFBNW6kgAG8IgsivSSACQiYi926cLn2S0T7d0VgoKrPzZwzMMGBRZ+QML57vgxb0sBQbDTYurGEr/R5YHb1FF7vitvUNZ5IuAPiMibPZsjx81Fz1cPbOw7mO+462IAVH3IuQFxj3Joa8ErAQDu+jYetUS8wh3NEPo/etozxM+LYjn/GBRdSZrM5IryEz9p0Z8noxUfLgYHksAeetDEAmMDbHT0JX+nzwCD0/D4eulrymnYUZRY0SxjgAthH3RntGIG+JfQWxVKPq2XcEoYREkY4GABrtwk8Pza+XoLBRm9RwvjOpTvEPjLeIRph/7oBEQyT+LAPNiTujCZg7DTTxdd83eyrDT/rcJNmG7IFH/9MboYX9RIDYNyMmMA79QEjvA02EJuNqk/UvrzHtseYZOlAWLB27yaFxMwFWgvRDLImo+dRey4pAYaCNxvH/VheCRin5E+5Tm/edzSmeFOw9CgtJlIquzOejnFLLqlgGQZ+dB1gYkTs+bDMSiXcEPYRo9tbd50aV5vg5HcA4+73QR4KcJfxdYDR31cOCxgBDDIAnAcZSe1+BWRsTop3PNwEjJc7+BS63f0hYDjihHyvkwGDx3WLvxv1AuPH1wPm1ArMKXZaY4lfAIZfbV8JGMPG9SPjVRyWql6cFn+nsR7CjiiX9N6VfFxuj5kz8IeBATHxck2Z93UCDHzJjzoKRWBEzvRawIQpMPnii8NvsnNanc3PARNk/n5oX0klGbAE9+weswt5ADBLf8C1MZ7t7bLrMxIwG3F38GBDJUF//Tlg8IBAImbEILbtwZw1ZIB5vxIwUSswSLE43Zbvp4ChcCbC9XJqQ6KCMowoM52kEz+EhBlSNoiqq/FNPzCitoaio9cyep1SjE8SGNhsVHSaVIQAGERX6ufPwJy+B5hzGzABarXO286YbwmYQxcwiK1t96IuCnHpHcUyrgZM7OdlTB+r/RFR2+fRoJrxUQ8wZBk54qlG7DW+XAmY1bpAjCcHDHmFYVbXglAyYgiXRmBS5X9lleQHJ77clRwI5+qgutcIJrYTw8B4Ml7SRdQjihfisJ5/LZV0QTQrB+ZwQgQMXvXz1XbnwKmfjjtRskc6IPrDwBgx1GIKjM95DylgruVWe0mpUQUYerMtHH3OV7RqpU8Ds/Gca3lJuDRhVr63OVJIgPOIY/2awOxSYKhY7w8D4+fAcDbB7gZG3M/oal7SvgqMiDkIp4CrqlBk2OIrfR4YF1mzq9xP7T2yt3m955G0HbS6G5/RfHSNifpUmXHkSAC/wRblovGfBcbJSy2PKPP1ZYDxrheH2W/LwLgMDH6SFsiclkGbr/RpYA5XA+bmLba5EH0lriCVS4eht8FPzvGWmo++ONqYIr0eAyOS5+7ajf6oDRMvd1liPKCCervZ6PWLwCBY9R3A+Phf7IQQ66t9UrC5XOKrnX2xjX5g9rLABIfttVQSnjiuhd8cWTbyZeQnkMt1d6Jl7f1tOv7spGOuuCtqa2/nGNdRpaUaW0/WSzo7AYURkmrT4+aj0a2O7UNQrDJyruQlIXCXH9fbHNF0cUEYVtTpJW0J6FZAdVdzUvT0sU4TIgdv3VVA5VJdTqb1omu51biCJ3GaNWCAPCXvfU5zokGWwBkPFjgVYOipDTkN9iyx3lpTFGVgyAjYyMVhYnvDwCTLBzH1KEINmMBx7We5k8aLTElgtmvKUKPeMUElMQ3gecB1bZIxnwOGmzWQ73kWKUWZC9/1SBshnevHmiVwDsyeusKWh2AdEDSopFifUA5JlQlCT40+CQzeJSBTM2romb3UGmnby0o/J2G095O9WWfAiNqvd60XGBR07rJzaykUiNMm1pabWAaGLV2Oo2jikU2B2VAjCCJ4YQMxnwMm4Oymh3M7nUuXvda4nHXKdkXWRs8x1aYFNWBQsOsjAXT2UfKEEgWSNjAc7GUgGvKf5cY4lIHh0ljHduotrk29myhkkQOGq+wkgEE16mq3PIo6nqTyC1Gnmz5gtq6zQ9GXYztN7bGF86bX2KE0MCvulNXehfnykfYFeR6S403EfA6Y9QYNbbiHO7twxh2tsrbdGYrF+aKECvl1JP63FWCo+ttDrHOH351RxI8qu5XLB/7YIzIBFWWMBgKD9wlQoEnBPJQO5IWZHJNM6glYEKEIxXeGANNvZVAmCf0jRWAa43Y1YDyKULueuC7USklh4nXWOusljcTcaeQ0ZTM7gQHHlJFbfbA5y8Cs3dN2D0PbuAIwCN8jJ7PeOR8+G9Zuovlcl09bxN+yMnpymZedEkbkcOPYp0qFvH04T4yXyuTp93t8HiJxTRIYve2jvjjMqXjp06pd/k/eu5mmyQqtBUCzC5isgIr/06uSRvqzfUaMYyXqNEWB7oZ6grTGehivUDG8Kzb0pBGCxkV97F3AhO6GewWQ7EWV6wqd1SN+Zs/U/34kdcTdicLBRn+mUfl7vI6qMkQB1fHYl63OywQ4ysM0iMZwuuSlM08+oH/EZ+iWMEwMV3lvIilgRIAJr/PhEl56etsrwBTR6QHGWw8FRhe7TySDskaFJUq+gqUogskW+ggai3o/DwwS4LYUMHTMj2UCDIiBlt9FrJHoKqd9kRViIGG+AsxaBhg4kE4fMBh0Q34Q2khyYNgo7ACGsnc7B5rRhhvV0agsC0wp7snArOUlDAywACWObYNxqIidS6DdXdaqICoulo0C5gvABJQXlgCGAnXwo20/eS3sAvR3oW1dFIKI+n3uozVKf793vgyM6IRpBYZaUS7jm/5BUZcYCQdZYES2F8XlaEPxMAylvVG5Asy20PrdBQx+hQlGQ4CJHPhwSa9AdTpRdEAjnxuEhU4uNOhQbcOuMQj/FWAiSWBW1AecSphEyoOY/SHriVyG3Chs/CwwFGuQAIbq5+IYpomzQfOrg1B4NzCoGsfMgs3RxT+7vWu3tu6VgdlKAwObEnMOBgAThK5fsv7L03PQTX1Gj0gmYXa4OeemPNLPAHMQgbrCPCEQg7q+KMsQ4NZuQrdczqbbq+8GZrc/eI4MMAIZiBnH2YY0LwieexRhloXLUpKvc0FjiWtOt3ZDFHGKtaUvaelvc7+Abu6JGnCDvO+r2idOjZZrWO/7jiFIyXyYxILNaktOpzxRxJ6MmELDqhvqSIxiYF/sTIUWbUUi5CWloohPjAa6nBInD023+yy/v8paXsXT5K7Rw9YFjPOxzZvGVkWNiDlpzm7pcIs+N11T5dMuKsZ8MVCIgMEb4Ybs8VVHaoAzENvkwaQPjZph0vOpk7QuqgsMQkqKuE6rDymVdJNOLOPQE9KPITVNh9S/44nnEU8xA+PVWtIpCQ0LzW1Mf9SASfsc+Qd87yqJ2+SoHrWmDQUmkV6H8hLPFLV15pRSnx540W6kgEFryDabVHBIrkFqPCYWu7gBG38AMPuSCWXYbLWkITxuwj7vqPXTyCWMEA30CHcCE1eBofpeqOQgMagrwNAjIGZ3kEYKZYEpzUSMuabNS8R4OzD0WH0kg070XmCOSXjV96nLWfRZ5sGYIJsMEQhr5JPAVKed0Mr7/kVi+LhsLxSrAcOVd6hN3BVnq+XDy0RP15FEmiwwTO25bHMb9qoQ86W7fT5FboEYeEkOXG9RI90DTHp1UmDoi5CtCFo41eOxOH0t8zboyg8AJp+6CmhIIzn2htqgcpVUBwaP2QfzcmrwOMrApI1Pm97RiNxW/U3AiMRw87SJZmCoSgj9w47TN9aRQr2xNDDVKJDxXgYG53AkYlKtRMDw7AkSZwiHDQDm4HVfc5L5gh0/tIcBU+hwtMMkwxCJo37g4q8DVuQwhv1EJtNA1h1dSDt+7gWGeOFjNjs0lemlw4E5l1cOTF7fwmOK3LijoaMGjJgAeSmdXeNpc+hYGphj1asXMuZjLYAhEUy9yFFKDAJ3GwYGmmU9TMJsRKt89+XO1mBg0gunmzQN3ObjoWYDiRJMa9i5SPJ6q90xH7LHYfqwqQCfa3oLwTJYRhfERRAcofBI33rTOuph6hIl7e9B6xz0R8A2P8wKHsImckLRFmNBNi4syfGocyiinWaVoXDQtIlAOJ9PGtfJvyn8IPnh+7gjNbA5ForA63Fmg6uTHPd4TPn2aJ5j4ivpdrRhl5zNEHe17kwNZCNWINZ998N+ey+favtVfze+OkWex8iLAQ4o1YAqRLlXcSgjAeO5UUM/ZhkYn+dIjEfS60YeGCESWIydhHWExmhMGcYtop8lxjaC0zQttnsCdwkYrlWCHaHz6Uic8qirHqYHGCKGOnE2x1LBn4vKcEO02n4OGCh48fBJXfTrVM5oQk2RtCEN5bsFB5/tPlI2tY7/ioSJrljT2wrMOc0tnvY0lvrItr8o5uZmaok5vTkw4rSdKxWBl4E5NwSaoZX804rUTuH9MayHIngG/v5zwMTXamT7hJYiPypGnV60LABDF5WKfmrarwIMZfziqwOTTHTdpZOEQmoHCP0dzzGHdM+GDUC+9WVLq8AQhahEXr7/EDCo8YppSlwxbojZ6xFVbUIlOWnsZxAwwZ8DRvhR5jvsYLcEDBQ9Rza6gcEYATf8HmDCdJzQOa1zgmxPgUmKGXwvlrHnSsCcd7zNwndImFNjKmuM0oEyMF5AZSWQjLBhPgUMTeT4g8AkwzP85cd2uclDq2f2ELQaMG4xKodrfy1gMLBjd06daQ/xj+oYIS5XDpxNGu2hnPZJpnGcvKRdceLe9YDxT+s+YGhrCS8KnDwRe+apNuRVuGnegGbcdY37sN0sjEDwefa1anrT+68Nb1DBE7x1N4UJvn5Uny9GEqYUxnW/CRiMcDK08prG1Ecd+Tkwy+NShpgaMK7z8YPAEDH22XEymyxpqXO3u33GizwwHIu/LjCjcfuQ487CfW+3yUcaov6n3o1RBcbfOPG3AOPUZ+OP0EODcmoxF5GBwd4RS6+fmBowGLho6z8HzM0YU3JXZ68EDGWxDjkwJ2lg2Cm5WptJwot96QxMNCeiQ2d9PiRuCU1/Rlz4WL2uAOZUAIa2iLh8CzCbfUP1P9cSRunscprxjyjvtpeYIjBZq+xPAoM7jgbNSjctJsslc115VOogCbO+JjCj8TbExMphez2J0RnrXZADE50Py48mYM6FOvkr9lZXVFKTDODq0zDPdyJOihRG2EfMnweGiPG3pb0NzrRpyGeAgQ2zX9vXA0Z7O6+W3speSkwqq54VPKVsLxLMVfacoK6SnMIgP+rEjS/mdRrZuA4mj201Kg3UDMThljIkkDGYGw+dFPjLS08oU6Ntag75nPJtdLkWMJtDPoGKTNFWb32MShOMF24c3J0E+7vmw9i7gpuFROn1JAyX0q84q46NWAb04NN4PHedA4MaNnS9VT9AGRie/3oxfg4YiMHQOWEkDLQRjKxkjJ/fI01rwIRXkzCpW90LzIh2VYOR27o3RjcwThmYq01vIKGNcehiDyY0AsCUke1Rw6QQGqmcZfuR3moYjFWRMAzMD0oYbqZe0q5dXGAt9AtNQuwkpgoMMmAfPw0MEeM7p/V1gPGvBYwhSkmPexEKCu1z/658Ypk2FekUCkT8yI2bIr1lYDAHPP5JCcPimaYNUD9PYpyf44aAUTcwzunKgbt+YOja+c75SsDE1wncYds+3t7wePzA7mrYAwexIR7q3McMmnziJfbLiMK8DQ2TCOr1CGVgUCOFrPZYG7xGnwfm5jmynQSYtH0twqT2jl12a8Bsd8talKd/6aOvAQPv1S+ltL4ATIS5VsMve13BR0uXx+giOUdbgVDhFfpi43hL42HaWmE1jEKMV3CXt+d0vi/qFo9O0+Q9mg8TlKcX7uz3dP+C4ibq6Wqc/T5uGOzMCCTFbjhuKzCjt5AK8PciPxDybhontyuSRV5Seqf4gaCNT+zhy2jofDx6hZnO3cCgjfniYHxP0LjnDqr1d537JZ0KO/b47slOLm2pkqHr7N/tSkUi9u3DlkGYsiKKa/2kQ2AbbFFY9nFKGqhpzEdaZjAaidwj8tVUtVHsIgoOy3PTjAoaHV8Sq4ghrWgrWH8XinsXJbuEYIl6R/o2zLZ7QDVFWM8A6ajMkQWGNpyznfPhnFSHBtg86EzFS28jCbc6bdyj1ExywqmUys9R7FqBVYjLQu81AOMevaQviUpu7b7x5bh8qAxffxKYsLDxGkSweF7E1ArabDPboEVsbOkVgvYebf9aNXvgctrR8eOjWnQZHLwP7tc4ctEbjfl4E9M3CEkuiUGh70cyISTD+OQ0lfY1AMMlwK5T3kN52dTfnn5R38lgEDAcwON7zQG85DyQ/+2q6a0Bs+J5rS6f0VJiNZSTDQaGRiUsHW/zdWCoewRVS07jNW4+/xowwBfbKB8KwJzTEVdodDhhiI6N9k0Ua2d72+OS76lvLdyg/pyUfIoLFw80p14bgGHtir3s1vu8b+UjO9EVfYxCBwTtXXP6GjAcjqGQLwcykrooFOm2EVMDJu/eyfdq/MhrqCs7Wou63M3yCsBAn16couX7eWAOtM9sevI4y+0267lefpQXwhC4C3ZUNzAQXnBPXlb6ngCD09qvP1DXdwSRK5rNUZhz4WBnLz9M2twyYJDha97wpxUYLk5NS/Lzk08ufP7lZgOWtl8EhnaFIt5F7xDn11FCH7f1U9SAye7SutC9ktdv5U1V+clvrgMM69Nw+2VgdmIkcCotwUt+rH2he06UUeJJdh37XNfZ8KqRFAh9zxGplmTyGg6Pii8vwJSIPbWG74Vl67ioy9y4MMLcoi5CaTt69vy4pS8Ju5mwUqxs0sfRvvzj5+0aqdu1FkFB3uG0QcKEXr7no7frA4YSwNj/5ogGHLFp5QdSGScYH22dj5iIc6jMmxAD1yoNnMl49nQVdrXebMImozfZ1xibmuDeSQDDxKAGL+K90lzezSR5r/26e5PQbcFkoNmdXnnjnfUhR5dXDgw/V1BJo8bBDZgvFZxW9Ih4lXrq5Coc2YGF/+RS3xw9b0EJmIB3le3Yka0JmMrzUtkUWgCTbaHcYPSGbnmT0B5geIR1iHu0P6Zzew7HbaXZvQRMsYKpfWPN7CIVejeTx2ETdwCD1DMePRlgiBgMpFome8O5OTAffcCcCsBwZ0q2gs8Cw1ucY8bosrrdYhGYQwoMWleo9a4EjEjNxRe7fUe2c+s2oPUrXWvjhkJdXQOYm2eI9k0GDDedrWoDNVJgdo77eWCSqmK/GZjtUGDEyCdnV+3s/DPA4FO8IQbnsAtxbgdGVAiUgEmFcUB1+G2h9gowFWq6gUl8EyjcawDDzjUk5CY1TcTRmyQjA7Nuj8qf8hbf4cCkJS7ywBAxyyTgd01gKjt9yQLD5ZZAGAMbzjs/3R+4CRgqZN+WgIGycjc0VWiqdYwsO7XuW52/Qf0XOTCee7kCMHzZUQe7SbdvgsOwa95qUbNd+wvApCqpyYZBQcZwYHhrcS/ZXu3PA5Mgg9mIVG5xoM2aPWrqOYdpDTEuBBcw4IcnJBlRlIxZGZBJzurgO3hG3/TOGXe8HYNo9a5EtypmZV5bA0kptlDGhrdeQ3c4gNmdgv12tU2d+l1/TZyOyWAIptDFokoqGIERty7XiKEicMgi3rL33LAEMOmtSOzepIiM0uF7Mnm9jwZgQvSQiBEV8BPd4riPfst3dXLPqwjWstjeYo336ADGDxKBlF9uL9/Vy8++zX+2zYZe4PJ4H5g00lHVSXtlXaj/nnf2jnYFh4wlTXEqPo8kJpHrheglBi5dfRs49TN9wEQo8Tnlz2e1tYh/s8/nqG/hsiGA3AiMf4owoRBegzCoJIABMc4SPT8HbLpM+7bsIrE/c40YndxqMp4SCXYuAFL+6lSRxBQpoNOH7bVucqvDpSixCOiPVvLAkHiE5YuR/jxLgHfHPkats2hoV6Nzur98cSZGSflXtobbZk0pNG9n73UCQ70jtCVfhJAL6qZR8XBO2ksLwGTagrZ1iCggfrl048IZV2wplT+P5SudDHVJvxVTNJP5bsj+nIIknN8IDD/L2cPtyVTdGuhmj2jLIszC3KftJ5h7WUlEIg7js5TbnxqBKa10RnQ6ER5PKs+oxJTDBpWEey2aMmmUxUoemKR4kAbak6458USN1j5uAUxy0tkUa3GK+ZnnwOQrFZ6QlT3AiKQi7RaLlDViWjBpRFSBgfEyrzcgeQ69ws3p/QVXOPVz48rTMXl25ly5Dem2606T0Ytt7n0+jGjxlyvTxulAYFF9o3egCUM0C3zlLiuDYihbDd3ilkx1qY9BDXMn2vdo7TSnBhxvlVh0nDO/yPfH6WIMXsjM0meO4w5g7DC5NtE5TR4hW0SrsrVXkwdILc30mEo0GhTmw4h93130hZNCTqLeycbp1O6P1KRE4QxO3eYZzc4nFoYko4mRNipviPTaPPk5f60jVeJE58M7mzqckcWgaoy/syv2nWYPO19xqOx0kvHITdlqrDRTQ287QMIIGWPn6R9cm7jVhgnt5JyGfgo7v/R2LNeZQjNK31JqeFBf5IvZIpt9MvaCYEH1g8zRpperrDowDS+SAQa5mZad7LUiMNc5a6NWpFhbQzpwQYzk34+vc/7vo2EDYp65YCIZKxKmxRTYoWLABhX6+Cqr1nJkyO7kXh/l1/8WjUf/xNL639sc0tzTcDGN77zqxidGfWg6hn3w0mlpo2s2XKqlllpqqaWWWmqppZZaaqmlllpqqaWWWmqppZZaaqn1j6xRljRqTC1qIpckNWieM08tSSddHChdPWlM8aK2jla5U6p9Tr39U5YuhmkabUcfdb91w5nVP4lWvhLZFam9jd76JjhHo/Ucbxr+mA+oaa2XRZfOK+vmdJGu+dSsn6PJvzJ7jzJPjzJtrJbR5tbCshbd75UfT7yyJWuKU7J6T6n6/uY0ffv2d8bHSE/Rav4YBt7ZWrTOkTTpxN6KZzaa0Y8WxZT41JpbVvFa8PuVPo/BfzQdNQ7X7jtHzeKTLO9Lu6CrP238xFZyMFOXuYz82jmtGW7pwjK12jXAx+u+O5pJfzmjI/CbWw25ew1vQv8vXKj6e5WQsOZt74pTmlvDgDHAM31I8fbzxmujmTN+0Sw5zanRBAxdpg5g8MelMxvNF3Sw4vslwGQXgr+ZV4GxGoHRx3y/6BSTp7OBKbrQ+EcvPYF08ae1YhG+cVh8OKsXGWMuzlYgIz7EzBgKjD5LmeMDEN3TegfHfJ6/JF1tF17jo+CYehsw1jBgzOwE+ci4mnWm8TEAvXhy+H8QYvXJOvzWPcAYncCMpkSDlf9LrBowVgMwBl8Wi4FIrmH9g4xmTOSi2AKk859M65fFsgo3rvFRL59WUTjyycyqcqv37hiWNaM/FB9BPC5W7VYLCVOSw9asXYRYXSJmMDD6gsVb/kBP6zcDQm3GtLAI4md4tqi1XYk7OW4Hk0CrAoP/aSVgiqLFGgCMmfzJvHAV32rnKIBZlP5e5x9Nqx+Gz61w9xu1YPGsZnSzIdimY9aM/Cdaw0l23B2D+aDrPB2PyZJhZBeWXgcGa5qshTjRWfPmrrPkwVtY2lWAmfIfwHgx+WPOp00k8NNmkXFlkl3H+rP2usSGGQYMDlusA52+FR6a7HF96wfGSPQB2Ru5JfNWfdkoezLNTglDom6RXhZ+gK2Z1skLX6LFzGQbHm4O/dVUuxkEjM7SG9dWHAV7uSWSv/LeDEx2CUbaWNCtN5/Z3Ep0l9kigAYBowl7W/TFaAYu9bxWpp08ZTNhRsK0TG6lORiYsrkJo5cuiFZzYnRduBNTdl/gOWl1YGo3rOhV4IM0oJYKtUWZGB0yc1YBJvnMxk16NMvqqs3UZuISlTTdtN76avIlars7IyEli0aLMW261GzDFC5BIpibznA0Jf0mdEMj8kOBqfocxtSsvWVyL7Ta7dGHqqQKMFN+tvXmJ7bFFWoERptXjZaR2XiOyfPBxBs5MPMqMCa/rCCFpma3HdhgM420m2HA6PTLih7T5w0fg22Yxaz6/kajkpuR+dL+guHA8J0pRkIaX1H+GMnPxg130hwCDEmYxRWAEcGE8nsnN7F8DK1gIM21dpVUu4yddduJAptrEg5GBzBwC3Bz53rDlShLSs2qXAKz4dnI4xSLhaYJAXgNYN66ojrpxaipY1M4VHr1Ts5/BpjKr5KATuXlYyFI9Dowi0T0j1K3ukagQffOmunSjoPVeRGlgGHtUXd2ptVHug4MiaZmo1xPTVqzzcoZCoyeKv+22KguTCbzpqYDKiYsmVfzTmCsBmCsZltNb/GdU/+l/CtdAFDtBq/HcEgl8adl1zBRIXr9jgipM6eg1EgqMkGfo1/AdANDigZRH60pHmqVLD1NXJ3E3jMQ6ptbzbzigwrRo7c9zUOBGSXmGjkERtPVEdGVmdYgPmeWOQyYxQBg5h3AVKUJewL1V4vDTxuAQYyPQyxmAZiy6pqSezJvvyy1aOk8V9D6GL5V2mOlSacGKPA5m9c+RfI01IApBjjpyTBaxQFrh+miepTPASPUv5U4m9P6E8UXwxrXjSm2FEc1YLqM3kHAlPyAbmBMqxFVs87RyBLXDW4NR5+MFmCYwUXqUfUJmim/kVn1CeqGhbmwuoBpCiAK/VO+SpoQOll0Ht80as/ROLc3jJa3HgzMiKNyHGexmgLqZrPcEJbiTKt84M5Iby0O0wOMJQvM2Jo3yVujrilSYEjt099YerNKymzmxDt/mxq9Nq9RiQmJcLUmDYxQbOPGTOOiCowl0jnzNCQ8NxsmhiT2hpY7kpb2ZWDw+Th9kQeay86h2az8dJHz0Wr3ZzoIGKtDJUlLGD7OvK7DhV5bNAIj8GZd2wzMyJy/lVKgHZmBadk0MVJHrHaHelRSY1ZVq0sqLTUjshgnm7ajzuR4i2f9CWDyMJd476p32hhd0flyVCRMWxq53UuyPmP0VkL7tRtWJthqBiYJteBAeovLWb4sXSUAY853j8tIJ1JGr95Bqx2YXB7UxUQNGERYxeLINsXmqsQk0SmKVicB6+HB53ZmzHlmPpXuqviMM63/cegHZtEAzOIKwJjNTrhAdDZqBiYJ7b2NjZbyBnFZOM1gWW1kF3RQpvuSmp4pR/nlgUnkhtEoJqxR5ZXFMx5Rctiq/amxqBSKNLzms8Dwx6QnilJdpUufAG405UAXpmTspPkvOLHzGQlT/VXySGt106IqHEciraKVQtgcUpq2l42J7F5XDijx0isfeCAwfD61Dy3Kn97GN1WjtxjpTa6AWQ/alde87ksOL28onZ3w28v5wCYO9CQFddP/nJcF0LhMxbxiBxWBWUgDoy+abkSScDaqwGRiX8/VcDswaZFK10dL3KQK+mO6FQOAEbKzwl0SN62lBiqis8nTY42clRcxLg0ixlzMu8KtjQWk3QpTSIby+2js31jzBotu3B0iLOIhir0ab8MwYG6SJLdeSQjWrc6ihMmsBnYRa0bvqPPca0EGzg3o9XzUAGA0Nt5LFoGWJjg6stUtwCSuQEUlWQ0lOvNhwJjFiq40sFUvCa18DJYwZs1o63Cr+QYW/wZ5tdZzbTBUuoAxkmSxXr769buTZKu10g1sAmZkFs1DcVmsjr0oxVNl5b7tyJg1xWGarJRyJIaK0/Rc4jemUKkkqZQAFO8/rT6guCRGvhIzVW8AZsCYJLNUfij0RkVyvCWevpZ/DFHNqQ3JVgsH3cquqT4VFrbe5jEMAEZEQhAXym5Yeo4Va31klTyRkQg/Nz54uNYjSfMsSTSz7WxSQQbC9dO2wJ1lJW5LsoyaQYEDYRM3mneW1npXEzMWA5PVyFPx8bz6cAjNYPR59XxX5u2n1JyZQdiH9pjTwOC8VtOSSEooTZNGbrFpzNfHaPBiK1fDrBZbkw7io5hzIaWa70InME021XzBpWrWNDnHtGrIaAxqaBXDuCbOTSqZ4ruPq6JxAVC33BbXUaiAkm+i1yzMsufyNm2QVFk7gAinmjdNFXfFV85nVqUwT/jU5WdaKK6qISFubink1Jl7tJK8AFcGinJ1vaZbS7X8XKRZd5ySUFjpasxG9SrKQrCpxanOgLmRTmSDmBlr9uwKzpvOsQoMf7aGCMEbl9byZeEUAeVBFp25ax1xvqReLk/zvFnGqFaiL0qFsxLuaTWYn9brJC9cWGbdARfvM7cyG2w2q0mTeV0hT+sqMaldns2y0vVOn2lkMMZ0OcR1IWzMJmssh4GPv6hXoBmFxyc1yUu3gRwuYaznF8y4GQ6M1RQ2gQ6azZInkt8CH6SekKsBkyiTCjBka87zh4QL3/v0PP0N274FYKqV8qY1m1dc3con4ehQ+uf86NebBvAp5laxa6Bap5f51FXGuQLFmo5qEiY5q3m9hLrJk05udAJ008tHprWw5u2nVyqrbb8amplHQPketNY9tlDR9avshgleyZzSbvqByQrE6pclv/ck7w2JPraSUzKrd6aYi9p6m9aOUpDS1tQYtdeklF6n1eucascWH//NqFqoPadUQ6Z0hnrLxZgVDtn4MRreunZfi9H2lhao3gKqt6YDi7ICq3SObdHUxVtDOGBWk73FU12MdcmA+ZR02RSWXFOBkW4aZnUZjUchIwztB81Zcq12jNrrxPvUTtqovaVumhKnVP0c9DmpbaGr9oM+BkWC6GNozUxJvDVKyMdk08/wXlqXfG89cb3jM4lzBPXTlks9EqdVjs0YLQfU+cbhVMeGPmScs3aFQbywtf/yab6jUf8J8qcYXeGtNG30fZ9Du+bR//4bp5ZaaqmlllpqqaWWWmqp9Ves/wHH6Z1rC3MA9QAAAABJRU5ErkJggg==';
