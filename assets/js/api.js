/**
 * Sirah Academy · backend API wrapper
 * -----------------------------------
 * Pages call these functions and never talk to Google Apps Script directly.
 * To move to another backend later (e.g. Supabase or a Cloudflare Worker),
 * re-implement these functions with the same inputs/outputs and the pages
 * stay unchanged.
 *
 * Response contract (all functions):
 *   success → { ok: true, ref, status, duplicate?, message? }
 *   failure → throws ApiError with a visitor-safe message
 */

export const API_CONFIG = {
  // Web App URL of the Google Apps Script deployment (public by design; not a secret).
  // The same URL is used by the Journey with Purpose page.
  SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbxZkc6JxAgGz5lqQSUbLFjX-2A0zQ_voISL-GV08HtD1441Ma47K5FClEPIrFGXfca_Jw/exec',
  TIMEOUT_MS: 30000
};

export class ApiError extends Error {}

async function post(body) {
  if (!API_CONFIG.SCRIPT_URL) throw new ApiError('Online registration is not connected yet. Please contact us on WhatsApp.');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), API_CONFIG.TIMEOUT_MS);
  let res;
  try {
    // text/plain avoids a CORS preflight, which Apps Script cannot answer.
    res = await fetch(API_CONFIG.SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      signal: ctrl.signal
    });
  } catch (e) {
    throw new ApiError(e.name === 'AbortError' ? 'The server took too long to respond.' : 'We could not reach the server. Please check your connection.');
  } finally {
    clearTimeout(timer);
  }
  let data;
  try { data = await res.json(); } catch (e) { throw new ApiError('The server sent an unexpected response.'); }
  if (!data || data.ok !== true) throw new ApiError((data && data.error) || 'Your registration could not be completed.');
  return data;
}

/** Random id so a double-click or a retry is recognised by the backend as the same submission. */
export function newSubmissionId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Sembang Sirah registration with a payment slip.
 * @param {object} fields  joinMode, package, sessions, fullName, email, phone, occupation, heardFrom, hopes, consent, website
 * @param {{name:string,type:string,data:string}} receipt  base64 file
 */
export function registerSembang(fields, receipt, submissionId) {
  return post({ action: 'register_sembang', fields, files: { receipt }, meta: { submissionId, page: location.pathname } });
}

/**
 * Nisa' Al-Fajr (and future lightweight event) registration.
 * @param {{fullName:string,email:string,phone:string,country:string,editionId:string,participants:number,consent:boolean,website?:string}} fields
 */
export function registerEvent(fields, submissionId) {
  return post({ action: 'register_event', fields, meta: { submissionId, page: location.pathname } });
}
