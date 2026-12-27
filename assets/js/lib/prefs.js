/**
 * Personalisation preferences, stored only in this browser (localStorage) and never sent anywhere.
 * Holds non-sensitive choices only: what the visitor is looking for and their country.
 * The first name comes from the Journey with Purpose welcome screen ("ss27-name"), if the visitor typed one.
 */
const KEY = 'sa-pref';
const SEEKING = ['learn', 'worship', 'travel', 'abroad'];
const COUNTRIES = ['Malaysia', 'Egypt', 'Türkiye'];

const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode: ignore */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
};

/** @returns {{seeking?: string, country?: string}} */
export function getPref() {
  try {
    const p = JSON.parse(store.get(KEY) || '{}');
    return {
      seeking: SEEKING.includes(p.seeking) ? p.seeking : undefined,
      country: COUNTRIES.includes(p.country) ? p.country : undefined
    };
  } catch (e) { return {}; }
}

export function setPref(patch) {
  const next = { ...getPref(), ...patch };
  store.set(KEY, JSON.stringify({ seeking: next.seeking, country: next.country }));
  return next;
}

export function clearPref() { store.del(KEY); }

/** First name the visitor chose to share on the Journey page, cleaned for display. */
export function getName() {
  const raw = (store.get('ss27-name') || '').trim();
  const first = raw.split(/\s+/)[0] || '';
  return /^[\p{L}'’-]{1,24}$/u.test(first) ? first : '';
}
