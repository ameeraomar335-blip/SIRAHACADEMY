// In-memory stand-ins for the Google Apps Script services used by apps-script/Code.gs.
// Lets the backend run under Node with dummy data only: no spreadsheet, Drive, or email is touched.
import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import vm from 'node:vm';

const chain = () => new Proxy(function () {}, { get: (t, k) => (k === 'then' ? undefined : chain()), apply: () => chain() });

class MockRange {
  constructor(sheet, row, col, nr = 1, nc = 1) { Object.assign(this, { sheet, row, col, nr, nc }); }
  getRow() { return this.row; }
  getValues() {
    const out = [];
    for (let r = 0; r < this.nr; r++) {
      const line = [];
      for (let c = 0; c < this.nc; c++) line.push(this.sheet.cell(this.row + r, this.col + c));
      out.push(line);
    }
    return out;
  }
  getValue() { return this.sheet.cell(this.row, this.col); }
  setValues(v) {
    if (v.length !== this.nr || v.some(l => l.length !== this.nc)) throw new Error('setValues: dimensions do not match the range');
    v.forEach((l, r) => l.forEach((x, c) => this.sheet.check(this.row + r, this.col + c, x)));
    v.forEach((l, r) => l.forEach((x, c) => this.sheet.set(this.row + r, this.col + c, x)));
    return this;
  }
  setValue(x) { this.sheet.check(this.row, this.col, x); this.sheet.set(this.row, this.col, x); return this; }
  // Data validation is kept per column (rows 2+), like the dropdowns the backend sets on a whole column.
  setDataValidation(rule) { for (let c = 0; c < this.nc; c++) this.sheet.validations[this.col + c] = rule; return this; }
  clearDataValidations() { for (let c = 0; c < this.nc; c++) delete this.sheet.validations[this.col + c]; return this; }
  getDataValidations() { return Array.from({ length: this.nr }, () => Array.from({ length: this.nc }, (_, c) => this.sheet.validations[this.col + c] || null)); }
  setRichTextValue(rt) { this.sheet.set(this.row, this.col, rt.text); this.sheet.links[`${this.row},${this.col}`] = rt.url; return this; }
  protect() { const p = new MockProtection(this.sheet); this.sheet.protections.push(p); return p; }
}
for (const m of ['setNumberFormat', 'setFontWeight', 'setBackground', 'setFontColor', 'setVerticalAlignment', 'createFilter'])
  MockRange.prototype[m] = function () { return this; };

class MockProtection {
  constructor(sheet) { this.sheet = sheet; this.desc = ''; this.warning = false; }
  setDescription(d) { this.desc = d; return this; }
  getDescription() { return this.desc; }
  setWarningOnly(w) { this.warning = w; return this; }
  remove() { this.sheet.protections = this.sheet.protections.filter(p => p !== this); }
}

class MockSheet {
  constructor(name) { this.name = name; this.rows = []; this.links = {}; this.protections = []; this.filter = null; this.validations = {}; }
  /** Rejects a value the column's dropdown does not allow, as Google Sheets does when invalid data is not allowed. */
  check(r, c, v) {
    const rule = r > 1 && this.validations[c];
    if (rule && !rule.allowInvalid && v !== '' && !rule.values.includes(v))
      throw new Error('The data you entered in cell R' + r + 'C' + c + ' violates the data validation rules set on this cell.');
  }
  getName() { return this.name; }
  cell(r, c) { const row = this.rows[r - 1]; return row && row[c - 1] !== undefined ? row[c - 1] : ''; }
  set(r, c, v) { while (this.rows.length < r) this.rows.push([]); this.rows[r - 1][c - 1] = v; }
  getLastRow() { return this.rows.length; }
  getLastColumn() { return this.rows.reduce((m, r) => Math.max(m, r.length), 0); }
  getMaxRows() { return Math.max(1000, this.rows.length); }
  getRange(row, col, nr, nc) { return new MockRange(this, row, col, nr, nc); }
  getDataRange() { return new MockRange(this, 1, 1, this.rows.length, this.getLastColumn()); }
  appendRow(v) { this.rows.push(v.slice()); return this; }
  getFilter() { return this.filter; }
  getProtections() { return this.protections.slice(); }
  protect() { const p = new MockProtection(this); this.protections.push(p); return p; }
  /** Rows as objects keyed by header (test helper). */
  records() { const [h, ...rest] = this.rows; return rest.map(r => Object.fromEntries(h.map((k, i) => [k, r[i] === undefined ? '' : r[i]]))); }
}
for (const m of ['setFrozenRows', 'setFrozenColumns', 'setRowHeight', 'setColumnWidths', 'setConditionalFormatRules'])
  MockSheet.prototype[m] = function () { return this; };

class MockFile {
  constructor(blob, id) { this.blob = blob; this.id = id; this.access = 'ANYONE_WITH_LINK'; /* worst case until made private */ }
  getId() { return this.id; }
  getName() { return this.blob.name; }
  getUrl() { return 'https://drive.mock/file/' + this.id; }
  setSharing(a) { this.access = a; return this; }
  getSharingAccess() { return this.access; }
}
class MockFolder {
  constructor(drive, name, id) { Object.assign(this, { drive, name, id, files: [], folders: [], access: 'PRIVATE' }); }
  getId() { return this.id; }
  getName() { return this.name; }
  getUrl() { return 'https://drive.mock/folder/' + this.id; }
  isTrashed() { return false; }
  getSharingAccess() { return this.access; }
  createFile(blob) { const f = new MockFile(blob, this.drive.nextId()); this.files.push(f); this.drive.allFiles.push(f); return f; }
  createFolder(name) { const f = this.drive.newFolder(name); this.folders.push(f); return f; }
  getFoldersByName(name) { const list = this.folders.filter(f => f.name === name); return iter(list); }
  getFiles() { return iter(this.files); }
}
const iter = list => { let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; };

class MockBlob {
  constructor(bytes, type, name) { Object.assign(this, { bytes, type, name }); }
  getAs(type) { return new MockBlob(this.bytes, type, this.name); }
  setName(n) { this.name = n; return this; }
  getName() { return this.name; }
  getContentType() { return this.type; }
  getBytes() { return this.bytes; }
}

/** Builds a fresh mock environment and loads Code.gs into it. */
export function loadBackend({ codePath, now, otherSpreadsheets = {} } = {}) {
  const state = { sheets: {}, mail: [], props: {}, cache: new Map(), logs: [], locks: 0 };
  const spreadsheet = {
    getId: () => 'TEST-SPREADSHEET',
    getSheets: () => Object.values(state.sheets),
    getSheetByName: n => state.sheets[n] || null,
    insertSheet: n => (state.sheets[n] = new MockSheet(n)),
    setActiveSheet: () => {}
  };
  let ids = 0;
  const drive = {
    allFiles: [], folders: {},
    nextId: () => 'id' + (++ids),
    newFolder(name) { const f = new MockFolder(drive, name, drive.nextId()); drive.folders[f.id] = f; return f; }
  };
  const ui = { alert: m => state.logs.push(['ui.alert', m]), showModalDialog: () => {}, createMenu: () => chain(), prompt: () => chain(), ButtonSet: {}, Button: {} };

  const toSigned = buf => Array.from(buf, b => (b > 127 ? b - 256 : b)); // Apps Script returns Java (signed) bytes
  const sandbox = {
    console: { log: () => {}, warn: (...a) => state.logs.push(['warn', a.join(' ')]), error: (...a) => state.logs.push(['error', a.join(' ')]) },
    Logger: { log: m => state.logs.push(['log', String(m)]) },
    SpreadsheetApp: {
      openById: id => {
        if (id === 'TEST-SPREADSHEET') return spreadsheet;
        const other = otherSpreadsheets[id];
        if (!other) throw new Error('unexpected spreadsheet ' + id);
        // Read-only stand-in for another spreadsheet (e.g. old Google Form responses): { tabName: rows }
        const tabs = Object.fromEntries(Object.entries(other).map(([n, rows]) => { const sh = new MockSheet(n); sh.rows = rows.map(r => r.slice()); sh.setValues = () => { throw new Error('read-only'); }; return [n, sh]; }));
        return { getId: () => id, getSheetByName: n => tabs[n] || null, getSheets: () => Object.values(tabs), insertSheet: () => { throw new Error('read-only spreadsheet'); } };
      },
      getActiveSpreadsheet: () => spreadsheet,
      getActive: () => spreadsheet,
      getActiveSheet: () => state.activeSheet,
      flush: () => {},
      getUi: () => ui,
      newDataValidation: () => {
        const rule = { type: null, values: [], allowInvalid: true, getCriteriaType: () => rule.type, getCriteriaValues: () => [rule.values, true], getAllowInvalid: () => rule.allowInvalid };
        const b = { requireValueInList: (v) => ((rule.type = 'VALUE_IN_LIST'), (rule.values = v.slice()), b), setAllowInvalid: (x) => ((rule.allowInvalid = x), b), build: () => rule };
        return b;
      },
      DataValidationCriteria: { VALUE_IN_LIST: 'VALUE_IN_LIST' },
      newConditionalFormatRule: () => chain(),
      newRichTextValue: () => { const rt = { text: '', url: '' }; const b = { setText: t => ((rt.text = t), b), setLinkUrl: u => ((rt.url = u), b), build: () => rt }; return b; },
      ProtectionType: { RANGE: 'RANGE', SHEET: 'SHEET' }
    },
    DriveApp: {
      Access: { PRIVATE: 'PRIVATE', ANYONE: 'ANYONE', ANYONE_WITH_LINK: 'ANYONE_WITH_LINK', DOMAIN: 'DOMAIN' },
      Permission: { NONE: 'NONE', VIEW: 'VIEW' },
      createFolder: name => drive.newFolder(name),
      getFolderById: id => { if (!drive.folders[id]) throw new Error('no folder'); return drive.folders[id]; },
      getFileById: id => drive.allFiles.find(f => f.id === id)
    },
    LockService: { getScriptLock: () => ({ waitLock: () => { state.locks++; }, releaseLock: () => { state.locks--; } }) },
    CacheService: { getScriptCache: () => ({ get: k => (state.cache.has(k) ? state.cache.get(k) : null), put: (k, v) => state.cache.set(k, String(v)) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in state.props ? state.props[k] : null), setProperty: (k, v) => { state.props[k] = String(v); } }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, s) => toSigned(createHash(alg).update(String(s), 'utf8').digest()),
      base64EncodeWebSafe: bytes => Buffer.from(bytes.map(b => b & 0xff)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      base64Encode: bytes => Buffer.from(bytes.map(b => b & 0xff)).toString('base64'),
      base64Decode: s => { if (!/^[A-Za-z0-9+/=\s]*$/.test(s)) throw new Error('Could not decode string.'); return toSigned(Buffer.from(s, 'base64')); },
      getUuid: () => randomUUID(),
      newBlob: (bytes, type, name) => new MockBlob(bytes, type, name),
      formatDate: (d, tz, fmt) => d.toISOString().slice(0, 10)
    },
    HtmlService: {
      createHtmlOutput: html => ({ html, getBlob: () => new MockBlob([], 'text/html', 'doc.html'), setWidth() { return this; }, setHeight() { return this; } }),
      createHtmlOutputFromFile: () => { throw new Error('No HTML file named Index'); },
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' }
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: s => ({ content: s, mime: '', setMimeType(m) { this.mime = m; return this; }, getContent() { return this.content; } })
    },
    MailApp: { sendEmail: m => state.mail.push(m), getRemainingDailyQuota: () => 100 },
    GmailApp: { getAliases: () => [], sendEmail: (to, subject, body, o) => state.mail.push(Object.assign({ to, subject }, o)) },
    Session: { getActiveUser: () => ({ getEmail: () => 'admin@example.test' }), getEffectiveUser: () => ({ getEmail: () => 'owner@example.test' }), getScriptTimeZone: () => 'Asia/Kuala_Lumpur' }
  };
  const ctx = vm.createContext(sandbox);
  if (now !== undefined) {
    // Fixed clock inside the sandbox only, so date-based rules are tested deterministically.
    vm.runInContext(`(() => { const RealDate = Date; const fixed = ${Number(now)};
      class FixedDate extends RealDate { constructor(...a) { a.length ? super(...a) : super(fixed); } static now() { return fixed; } }
      globalThis.Date = FixedDate; })();`, ctx);
  }
  vm.runInContext(readFileSync(codePath, 'utf8'), ctx, { filename: 'Code.gs' });
  const run = src => vm.runInContext(src, ctx);
  return { ctx, run, state, drive, sheet: n => state.sheets[n], setActive: (sheetName, row) => {
    const sh = state.sheets[sheetName];
    state.activeSheet = Object.assign(Object.create(sh), { getActiveRange: () => ({ getRow: () => row }) });
  } };
}

export const TINY_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
export const TINY_PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF').toString('base64');
export const TINY_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]).toString('base64');
