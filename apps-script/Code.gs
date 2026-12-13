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
  REPLY_TO: 'sereneglobalsolution@gmail.com',   // balasan peserta pergi ke sini          // cth. 'ameera@gmail.com, nabihah@gmail.com' — kosong = tiada notifikasi admin
  SEND_CONFIRMATION: true,   // hantar e-mel pengesahan kepada peserta
  WHATSAPP: '601149557037',
  SITE_URL: 'https://sirahacademy-journeywithpurpose.vercel.app',
  BALANCE_DUE: '10 January 2027',
  BANK: 'Maybank · SERENE GLOBAL SOLUTIONS · 5127 8125 4559',
  MAX_FILE_MB: 10,
  CANCELLED_STATUS: 'Batal'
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
  ['Peserta lain', 'groupNames']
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
        { htmlBody: o.htmlBody, name: o.name, from: CONFIG.FROM_ALIAS, replyTo: replyTo });
      return;
    }
  } catch (e) { console.warn('Alias send failed, falling back: ' + e); }
  MailApp.sendEmail({ to: o.to, subject: o.subject, htmlBody: o.htmlBody, name: o.name, replyTo: replyTo });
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
