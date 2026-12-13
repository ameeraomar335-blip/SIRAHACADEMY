/**
 * Journey with Purpose · Sirah Academy
 * Backend pendaftaran: simpan ke Google Sheets + fail ke Google Drive.
 *
 * Cara guna ringkas:
 *  1. Tampal kod ini dalam Apps Script (fail Code.gs), dan fail Index.html sebagai fail HTML bernama "Index".
 *  2. Jalankan fungsi setup() sekali untuk beri kebenaran dan sediakan Sheet.
 *  3. Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone).
 */

const CONFIG = {
  SHEET_ID: '',               // kosong = guna Google Sheet tempat skrip ini dipasang
  SHEET_NAME: 'Pendaftaran',
  FOLDER_ID: '',              // kosong = setup() cipta folder Drive baharu secara automatik
  FOLDER_NAME: 'Journey with Purpose - Registrations',
  QR_FILE_ID: '',            // ID fail gambar QR dalam Drive (lihat panduan). Kosong = tiada QR dipaparkan.
  TOTAL_SEATS: 20,
  PRICE: 13899,
  DEPOSIT: 5000,
  REF_PREFIX: 'SS27-',
  ADMIN_EMAILS: 'sereneglobalsolution@gmail.com',
  FROM_ALIAS: 'sereneglobalsolution@gmail.com', // dihantar sebagai alamat ini jika ia alias 'Send mail as' dalam Gmail
  REPLY_TO: 'sereneglobalsolution@gmail.com',   // balasan peserta pergi ke sini
  SEND_CONFIRMATION: true,   // hantar e-mel pengesahan kepada peserta
  WHATSAPP: '601149557037',
  SITE_URL: 'https://sirahacademy-journeywithpurpose.vercel.app',
  BALANCE_DUE: '10 January 2027',
  BANK: 'Maybank · SERENE GLOBAL SOLUTIONS · 5127 8125 4559',
  MAX_FILE_MB: 10,
  CANCELLED_STATUS: 'Batal',
  // Maklumat syarikat pada invois (baris kosong tidak dipaparkan)
  COMPANY: {
    name: 'SERENE GLOBAL SOLUTIONS',
    regNo: '',               // cth. 'SSM: 202301234567 (1234567-A)'
    address: '',             // alamat penuh syarikat
    phone: '+60 11-4955 7037',
    email: 'sereneglobalsolution@gmail.com'
  },
  INVOICE_PREFIX: 'INV-',
  PACKAGE_NAME: 'Journey with Purpose: Egypt, Madinah & Makkah',
  TRAVEL_DATES: '1 – 10 February 2027'
};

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
  ['Folder peserta', '_folder'],
  ['Catatan admin', '_note'],
  ['Bilangan peserta', 'groupSize'],
  ['Peserta lain', 'groupNames'],
  ['Jumlah disahkan (RM)', '_verified'],
  ['Rekod bayaran', '_payments'],
  ['No. invois', '_invoiceNo'],
  ['Invois (PDF)', '_invoicePdf'],
  ['Invois dihantar', '_invoiceSent'],
  ['WhatsApp', '_wa']
];

const FILE_KEYS = { passport: 'Salinan pasport', photo: 'Gambar pasport', vaccine: 'Sijil meningitis', receipt: 'Resit bayaran' };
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
  try {
    const data = JSON.parse(e.postData.contents);
    return json_(submitRegistration(data));
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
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

function submitRegistration(payload) {
  const f = (payload && payload.fields) || {};
  const files = (payload && payload.files) || {};

  // Semakan asas
  const required = ['fullName', 'gender', 'icNo', 'dob', 'phone', 'email', 'address', 'passportNo', 'passportIssue', 'passportExpiry',
    'umrahBefore', 'emName', 'emRelation', 'emPhone', 'payType', 'amountPaid', 'payDate'];
  const missing = required.filter(k => !String(f[k] || '').trim());
  if (missing.length) return { ok: false, error: 'Some details are missing: ' + missing.join(', ') };
  if (!files.passport || !files.photo || !files.receipt) return { ok: false, error: 'Required documents have not been uploaded.' };
  const yes = v => v === 'Yes' || v === 'Ya';
  if (!yes(f.agreeTerms) || !yes(f.agreePdpa)) return { ok: false, error: 'Please agree to the terms and the data consent.' };

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = getSheet_();
    const row = sh.getLastRow() + 1;
    const ref = CONFIG.REF_PREFIX + String(row - 1).padStart(3, '0');
    const tz = Session.getScriptTimeZone();

    // Folder peserta
    const parent = folder_();
    const safeName = String(f.fullName).replace(/[\\/:*?"<>|]/g, '').slice(0, 60);
    const folder = parent.createFolder(ref + ' - ' + safeName);

    const links = {};
    Object.keys(FILE_KEYS).forEach(k => {
      const file = files[k];
      if (!file || !file.data) return;
      const type = String(file.type || '');
      if (ALLOWED_TYPES.indexOf(type) === -1) throw new Error('File type not allowed: ' + type);
      const bytes = Utilities.base64Decode(file.data);
      if (bytes.length > CONFIG.MAX_FILE_MB * 1024 * 1024) throw new Error(FILE_KEYS[k] + ' is larger than ' + CONFIG.MAX_FILE_MB + 'MB.');
      const ext = type === 'application/pdf' ? '.pdf' : type === 'image/png' ? '.png' : type === 'image/webp' ? '.webp' : '.jpg';
      const blob = Utilities.newBlob(bytes, type, FILE_KEYS[k] + ' - ' + safeName + ext);
      links[k] = folder.createFile(blob).getUrl();
    });

    const paid = Number(String(f.amountPaid).replace(/[^\d.]/g, '')) || 0;
    const values = {
      _ts: new Date(),
      _ref: ref,
      _status: 'Menunggu semakan',
      _balance: Math.max(0, CONFIG.PRICE - paid),
      _f_passport: links.passport || '',
      _f_photo: links.photo || '',
      _f_vaccine: links.vaccine || 'Akan dihantar kemudian',
      _f_receipt: links.receipt || '',
      _folder: folder.getUrl(),
      _note: ''
    };

    const rowValues = COLUMNS.map(([, key]) => {
      if (key in values) return values[key];
      return clean_(f[key]);
    });

    sh.getRange(row, 1, 1, COLUMNS.length).setNumberFormat('@');
    sh.getRange(row, 1, 1, COLUMNS.length).setValues([rowValues]);
    sh.getRange(row, colIndex_('_ts')).setNumberFormat('dd/mm/yyyy hh:mm');
    sh.getRange(row, colIndex_('_balance')).setNumberFormat('#,##0');
    SpreadsheetApp.flush();

    const info = { ref, f, paid, balance: values._balance, folderUrl: folder.getUrl(), links };
    try { if (CONFIG.SEND_CONFIRMATION && f.email) sendConfirmation_(info); } catch (e) { console.warn('Emel peserta gagal: ' + e); }
    try { if (CONFIG.ADMIN_EMAILS) sendAdmin_(info); } catch (e) { console.warn('Emel admin gagal: ' + e); }

    return { ok: true, ref: ref };
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- Sheet helpers ---------------- */

function getSheet_() {
  const ss = SpreadsheetApp.openById(sheetId_());
  let sh = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sh) sh = ss.insertSheet(CONFIG.SHEET_NAME);
  const headers = COLUMNS.map(c => c[0]);
  if (sh.getLastRow() > 0 && sh.getLastColumn() < headers.length) {
    // Tambah lajur baharu (cth. Bilangan peserta) pada Sheet sedia ada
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
    const rng = sh.getRange(2, statusCol, 999, 1);
    sh.setConditionalFormatRules([
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Menunggu semakan').setBackground('#FFF1D6').setRanges([rng]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Deposit disahkan').setBackground('#E3F1E8').setRanges([rng]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Bayaran penuh disahkan').setBackground('#C9E6D3').setRanges([rng]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Batal').setBackground('#F6D5DC').setRanges([rng]).build()
    ]);
    sh.setColumnWidths(1, headers.length, 150);
  }
  return sh;
}

function colIndex_(key) {
  return COLUMNS.findIndex(c => c[1] === key) + 1;
}

function clean_(v) {
  if (v === undefined || v === null) return '';
  let s = String(v).trim().slice(0, 2000);
  if (/^[=+\-@]/.test(s)) s = "'" + s; // elak formula injection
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
    '<p><a href="' + i.links.receipt + '">Lihat resit</a> · <a href="' + i.folderUrl + '">Buka folder peserta</a> · ' +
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
        { htmlBody: o.htmlBody, name: o.name, from: CONFIG.FROM_ALIAS, replyTo: replyTo, attachments: o.attachments || [] });
      return;
    }
  } catch (e) { console.warn('Alias send failed, falling back: ' + e); }
  const m = { to: o.to, subject: o.subject, htmlBody: o.htmlBody, name: o.name, replyTo: replyTo };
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
  Logger.log('Folder dokumen peserta: ' + folder.getUrl());
  MailApp.getRemainingDailyQuota();
  Logger.log('Hantar sebagai: ' + Session.getEffectiveUser().getEmail() + ' | Alias tersedia: ' + JSON.stringify(GmailApp.getAliases()));
  Logger.log('Sheet sedia: ' + sh.getName() + ' | Folder: ' + folder.getName());
  Logger.log('Maklumat awam: ' + JSON.stringify(getPublicInfo()).slice(0, 200));
}


/* =====================================================================
 *  SEMAKAN BAYARAN & INVOIS
 *  Menu "✦ Sirah Academy" dalam Google Sheet:
 *   1. Klik mana-mana sel pada baris peserta
 *   2. ✦ Sirah Academy → Semak & sahkan bayaran
 *   3. Semak resit → Sahkan & hantar invois → Hantar WhatsApp
 * ===================================================================== */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('✦ Sirah Academy')
    .addItem('Semak & sahkan bayaran', 'openVerify')
    .addItem('Hantar semula invois terakhir', 'resendInvoice')
    .addItem('Buka WhatsApp peserta', 'openWhatsApp')
    .addToUi();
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
    return { date: p[0], amount: num_(p[1]), kind: p[2] || '', invoice: p[3] || '' };
  });
}

/* ---------- Dialog semakan ---------- */

function openVerify() {
  let ctx;
  try { ctx = selectedRow_(); } catch (e) { SpreadsheetApp.getUi().alert(e.message); return; }
  const d = rowData_(ctx.sh, ctx.row);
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
    ${history.length ? '<ul class="hist">' + history.map(h => '<li>' + esc(h.date) + ' · ' + money_(h.amount) + ' · ' + esc(h.kind) + (h.invoice ? ' · ' + esc(h.invoice) : '') + '</li>').join('') + '</ul>' : ''}
    <div>${link(d._f_receipt, '🧾 Lihat resit')}${link(d._folder, '📁 Folder peserta')}${link(d._invoicePdf, '📄 Invois terakhir')}</div>
  </div>
  <div id="form">
    <label>Jenis bayaran yang disahkan</label>
    <select id="kind">${kinds.map(k => '<option' + (k === preKind ? ' selected' : '') + '>' + k + '</option>').join('')}</select>
    <label>Jumlah diterima dalam bank (RM)</label>
    <input id="amt" inputmode="decimal" value="${suggested}">
    <label>Tarikh diterima</label>
    <input id="date" type="date" value="${Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd')}">
    <label>Catatan admin (tidak dihantar kepada peserta)</label>
    <textarea id="note" rows="2"></textarea>
    <button class="btn" id="go" onclick="go()">✓ Sahkan & hantar invois</button>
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
    b.disabled=true;b.textContent='Menjana invois & menghantar e-mel…';document.getElementById('err').textContent='';
    google.script.run.withSuccessHandler(function(r){
      wa=r.waUrl;
      document.getElementById('form').style.display='none';document.getElementById('done').style.display='block';
      document.getElementById('doneTxt').innerHTML='<b>✓ '+r.invoiceNo+' dihantar</b> ke '+r.email+'<br>Status: <b>'+r.status+'</b><br>Jumlah disahkan: <b>'+r.verified+'</b> · Baki: <b>'+r.balance+'</b><br><a class="lnk" href="'+r.pdfUrl+'" target="_blank">📄 Lihat invois</a>';
    }).withFailureHandler(function(e){b.disabled=false;b.textContent='✓ Sahkan & hantar invois';document.getElementById('err').textContent='Gagal: '+(e.message||e)}).confirmPayment(${ctx.row},{
      kind:document.getElementById('kind').value, amount:amt, date:document.getElementById('date').value, note:document.getElementById('note').value
    });
  }
  document.getElementById('waBtn').onclick=function(){window.open(wa,'_blank')};
  </script></body></html>`;
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(440).setHeight(640), 'Semak & sahkan bayaran');
}

/* ---------- Sahkan bayaran, jana invois, e-mel ---------- */

function confirmPayment(row, p) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = getSheet_();
    const d = rowData_(sh, row);
    if (!d._ref) throw new Error('Baris ini tiada no. rujukan.');
    const amount = num_(p.amount);
    if (amount <= 0) throw new Error('Jumlah tidak sah.');
    const tz = Session.getScriptTimeZone();
    const dateStr = p.date || Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');

    const history = parsePayments_(d._payments);
    const invoiceNo = CONFIG.INVOICE_PREFIX + String(d._ref).replace(CONFIG.REF_PREFIX, 'SS27-') + '-' + (history.length + 1);
    history.push({ date: dateStr, amount: amount, kind: p.kind, invoice: invoiceNo });
    const verified = history.reduce((s, h) => s + h.amount, 0);
    const balance = Math.max(0, CONFIG.PRICE - verified);
    const status = balance <= 0 ? 'Bayaran penuh disahkan' : 'Deposit disahkan';

    // PDF invois
    const pdf = invoicePdf_(d, { invoiceNo, history, verified, balance, issued: dateStr });
    let folder;
    try { folder = DriveApp.getFolderById(String(d._folder).match(/folders\/([\w-]+)/)[1]); } catch (e) { folder = folder_(); }
    const file = folder.createFile(pdf);

    // E-mel kepada peserta
    sendInvoiceEmail_(d, { invoiceNo, amount, verified, balance, kind: p.kind }, pdf);

    // WhatsApp
    const name = d.preferredName || d.fullName;
    const waText = 'Assalamualaikum ' + name + ' 🌷\n\n' +
      'Alhamdulillah, we have received your ' + String(p.kind).toLowerCase() + ' of ' + money_(amount) + ' for Journey with Purpose (' + d._ref + '). ✅\n\n' +
      'Your invoice ' + invoiceNo + ' has been emailed to ' + d.email + '.\n' +
      (balance > 0 ? 'Balance remaining: ' + money_(balance) + ', due by ' + CONFIG.BALANCE_DUE + '.\n' : 'Your package is now fully paid. Thank you!\n') +
      '\nWe look forward to journeying with you, insya-Allah. 🤍\n— Sirah Academy';
    const waUrl = 'https://wa.me/' + waNumber_(d.phone) + '?text=' + encodeURIComponent(waText);

    // Kemas kini Sheet
    const payTxt = history.map(h => [h.date, money_(h.amount), h.kind, h.invoice].join(' | ')).join('\n');
    setCell_(sh, row, '_status', status);
    setCell_(sh, row, '_verified', verified, '#,##0.##');
    setCell_(sh, row, '_balance', balance, '#,##0.##');
    setCell_(sh, row, '_payments', payTxt, '@');
    setCell_(sh, row, '_invoiceNo', invoiceNo, '@');
    sh.getRange(row, colIndex_('_invoicePdf')).setRichTextValue(SpreadsheetApp.newRichTextValue().setText('📄 ' + invoiceNo).setLinkUrl(file.getUrl()).build());
    setCell_(sh, row, '_invoiceSent', new Date(), 'dd/mm/yyyy hh:mm');
    sh.getRange(row, colIndex_('_wa')).setRichTextValue(SpreadsheetApp.newRichTextValue().setText('💬 WhatsApp').setLinkUrl(waUrl).build());
    if (p.note) {
      const prev = String(d._note || '');
      setCell_(sh, row, '_note', (prev ? prev + '\n' : '') + dateStr + ': ' + p.note, '@');
    }
    SpreadsheetApp.flush();

    return { invoiceNo, pdfUrl: file.getUrl(), waUrl, email: d.email, status, verified: money_(verified), balance: money_(balance) };
  } finally {
    lock.releaseLock();
  }
}

function sendInvoiceEmail_(d, x, pdf) {
  const name = d.preferredName || d.fullName;
  const html =
    '<div style="font-family:Georgia,serif;max-width:560px;margin:auto;background:#FBF5EE;border:1px solid #D9B76E;border-radius:18px;overflow:hidden">' +
    '<div style="background:#7B1832;color:#FFF4E8;padding:24px;text-align:center">' +
    '<div style="letter-spacing:4px;font-size:12px;color:#D9B76E">SIRAH ACADEMY</div>' +
    '<div style="font-size:26px;margin-top:6px">Payment received</div></div>' +
    '<div style="padding:26px;color:#3B2A2C;font-family:Arial,sans-serif;font-size:15px;line-height:1.6">' +
    '<p>Assalamualaikum ' + esc_(name) + ',</p>' +
    '<p>Alhamdulillah, we have received and verified your ' + esc_(String(x.kind).toLowerCase()) + ' for <b>' + esc_(CONFIG.PACKAGE_NAME) + '</b>. Your invoice is attached to this email.</p>' +
    '<table style="width:100%;font-size:14px;border-collapse:collapse">' +
    row_('Invoice no.', x.invoiceNo) + row_('Reference', d._ref) + row_('Amount received', money_(x.amount)) +
    row_('Total paid', money_(x.verified)) + row_('Balance', money_(x.balance)) + '</table>' +
    (x.balance > 0
      ? '<p style="background:#FFF4E8;border-radius:10px;padding:12px 14px">Your balance of <b>' + money_(x.balance) + '</b> is due by <b>' + CONFIG.BALANCE_DUE + '</b>.<br>' + CONFIG.BANK + '<br>Please share your payment slip with Ameera on WhatsApp once paid.</p>'
      : '<p style="background:#E9F5EE;border-radius:10px;padding:12px 14px"><b>Your package is now fully paid.</b> Jazakallahu khairan. We will share the briefing details and packing list soon.</p>') +
    '<p style="font-style:italic;color:#7B1832">We look forward to journeying with you, insya-Allah.</p>' +
    '<p>— Ustazah Nabihah &amp; the Sirah Academy team</p></div></div>';
  sendMail_({ to: d.email, subject: 'Invoice ' + x.invoiceNo + ' · Journey with Purpose', htmlBody: html, name: 'Sirah Academy', attachments: [pdf] });
}

function invoicePdf_(d, x) {
  const C = CONFIG.COMPANY, e = esc_;
  const paidFull = x.balance <= 0;
  const lines = [C.regNo, C.address, [C.phone, C.email].filter(Boolean).join(' · ')].filter(Boolean).map(e).join('<br>');
  const html = `<html><head><style>
  body{font-family:Arial,Helvetica,sans-serif;color:#2E2224;font-size:11pt;margin:0}
  .top{background:#7B1832;color:#FFF4E8;padding:26px 34px}
  .top table{width:100%}.top td{color:#FFF4E8}.co{font-size:15pt;font-weight:bold;letter-spacing:1px;color:#fff}
  .co small{display:block;font-size:9pt;font-weight:normal;color:#F1DDAE;letter-spacing:0;margin-top:4px;line-height:1.5}
  .inv{text-align:right;vertical-align:top;color:#FFF4E8}.inv b{font-size:22pt;letter-spacing:3px;color:#F1DDAE}.inv span{color:#FFF4E8}
  .wrap{padding:24px 34px}
  .meta{width:100%;margin-bottom:18px}.meta td{vertical-align:top;font-size:10pt;line-height:1.6}
  .lbl{color:#B8893B;font-size:8.5pt;letter-spacing:1.5px;text-transform:uppercase;font-weight:bold}
  table.items{width:100%;border-collapse:collapse;margin-top:6px}
  .items th{background:#FBF1E6;color:#7B1832;text-align:left;font-size:9pt;letter-spacing:1px;text-transform:uppercase;padding:9px 10px;border-bottom:2px solid #D9B76E}
  .items td{padding:10px;border-bottom:1px solid #EEE2D3;font-size:10.5pt;vertical-align:top}
  .r{text-align:right;white-space:nowrap}.w{width:130px}.items th.r{text-align:right}.muted{color:#7D6A6B;font-size:9pt}
  .tot{width:55%;margin-left:45%;border-collapse:collapse;margin-top:14px}
  .tot td{padding:7px 10px;font-size:10.5pt}.tot tr.big td{background:#7B1832;color:#fff;font-weight:bold;font-size:12pt}
  .stamp{display:inline-block;border:2px solid ${paidFull ? '#2F6B4F' : '#B8893B'};color:${paidFull ? '#2F6B4F' : '#8A6324'};padding:6px 14px;border-radius:6px;font-weight:bold;letter-spacing:2px;font-size:10pt;margin-top:4px}
  .box{background:#FBF5EE;border:1px solid #EBD9AE;border-radius:8px;padding:12px 14px;margin-top:18px;font-size:9.5pt;line-height:1.6}
  .foot{margin-top:22px;font-size:8.5pt;color:#7D6A6B;text-align:center}
  </style></head><body>
  <div class="top"><table><tr>
    <td><div class="co">${e(C.name)}<small>${lines}</small></div></td>
    <td class="inv"><b>INVOICE</b><br><span style="font-size:10pt">${e(x.invoiceNo)}</span></td>
  </tr></table></div>
  <div class="wrap">
    <table class="meta"><tr>
      <td style="width:50%"><div class="lbl">Bill to</div><b>${e(d.fullName)}</b><br>${e(d.address).replace(/\n/g, '<br>')}<br>${e(d.phone)}<br>${e(d.email)}</td>
      <td style="width:50%" class="r"><div class="lbl">Invoice date</div>${e(niceDate_(x.issued))}<br><div class="lbl" style="margin-top:8px">Booking reference</div>${e(d._ref)}<br><span class="stamp">${paidFull ? 'PAID IN FULL' : 'DEPOSIT RECEIVED'}</span></td>
    </tr></table>
    <table class="items">
      <tr><th>Description</th><th class="r" style="width:50px">Qty</th><th class="r w">Amount</th></tr>
      <tr><td><b>${e(CONFIG.PACKAGE_NAME)}</b><br><span class="muted">${e(CONFIG.TRAVEL_DATES)} · Package per person · Flights, hotels, full board, umrah visa, transport and 5 exclusive sessions with Ustazah Nabihah</span></td><td class="r">1</td><td class="r">${money_(CONFIG.PRICE)}</td></tr>
    </table>
    <table class="items" style="margin-top:16px">
      <tr><th>Payments received</th><th>Type</th><th class="r w">Amount</th></tr>
      ${x.history.map(h => `<tr><td>${e(niceDate_(h.date))}<br><span class="muted">${e(h.invoice)}</span></td><td>${e(h.kind)}</td><td class="r">${money_(h.amount)}</td></tr>`).join('')}
    </table>
    <table class="tot">
      <tr><td>Package total</td><td class="r">${money_(CONFIG.PRICE)}</td></tr>
      <tr><td>Total paid</td><td class="r">${money_(x.verified)}</td></tr>
      <tr class="big"><td>Balance due</td><td class="r">${money_(x.balance)}</td></tr>
    </table>
    <div class="box">${paidFull
      ? '<b>Thank you.</b> Your package has been paid in full. We look forward to journeying with you, insya-Allah.'
      : '<b>Balance due by ' + e(CONFIG.BALANCE_DUE) + '.</b><br>Please transfer to ' + e(CONFIG.BANK) + ', then share your payment slip with Ameera on WhatsApp (+60 11-4955 7037).'}
      <br><span class="muted">Cancellation charges apply as per the cancellation policy agreed at registration.</span></div>
    <div class="foot">Journey with Purpose · Sirah Academy × Egypt Malaya Tours<br>This is a computer-generated invoice. No signature is required.</div>
  </div></body></html>`;
  return HtmlService.createHtmlOutput(html).getBlob().getAs('application/pdf').setName(x.invoiceNo + ' - ' + String(d.fullName).slice(0, 50) + '.pdf');
}

/* ---------- Butang lain ---------- */

function resendInvoice() {
  let ctx;
  try { ctx = selectedRow_(); } catch (e) { SpreadsheetApp.getUi().alert(e.message); return; }
  const d = rowData_(ctx.sh, ctx.row);
  const history = parsePayments_(d._payments);
  if (!history.length) { SpreadsheetApp.getUi().alert('Peserta ini belum ada invois. Guna "Semak & sahkan bayaran" dahulu.'); return; }
  const last = history[history.length - 1];
  const verified = num_(d._verified), balance = Math.max(0, CONFIG.PRICE - verified);
  const pdf = invoicePdf_(d, { invoiceNo: last.invoice, history, verified, balance, issued: last.date });
  sendInvoiceEmail_(d, { invoiceNo: last.invoice, amount: last.amount, verified, balance, kind: last.kind }, pdf);
  SpreadsheetApp.getUi().alert('Invois ' + last.invoice + ' dihantar semula ke ' + d.email + '.');
}

function openWhatsApp() {
  let ctx;
  try { ctx = selectedRow_(); } catch (e) { SpreadsheetApp.getUi().alert(e.message); return; }
  const d = rowData_(ctx.sh, ctx.row);
  const rt = ctx.sh.getRange(ctx.row, colIndex_('_wa')).getRichTextValue();
  const url = (rt && rt.getLinkUrl()) || ('https://wa.me/' + waNumber_(d.phone));
  const html = '<base target="_top"><div style="font-family:Arial;padding:10px;text-align:center"><p>WhatsApp <b>' + esc_(d.fullName) + '</b></p>' +
    '<a href="' + esc_(url) + '" target="_blank" onclick="setTimeout(function(){google.script.host.close()},500)" style="display:inline-block;padding:12px 20px;background:#1F8F4E;color:#fff;border-radius:999px;text-decoration:none;font-weight:bold">💬 Buka WhatsApp</a></div>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(320).setHeight(150), 'WhatsApp');
}
