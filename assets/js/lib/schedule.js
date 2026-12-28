/** Dated items across all programmes, worked out from the data and the current time. */
import { timeStatus, localParts } from './util.js';
import { SEMBANG, NAF_EDITIONS, JOURNEY, RAMADAN } from '../data/programmes.js';

/** Every dated item that has not finished yet, soonest first. */
export function upcomingEvents(t) {
  return [
    ...SEMBANG.sessions.map((s) => ({ ...s, programmeId: 'sembang-sirah', programme: 'Sembang Sirah', title: `Session ${s.no}: ${s.title}`, where: 'Komunal Cafe, Bukit Rimau, Shah Alam', time: SEMBANG.timeText, url: '/programmes/sembang-sirah/', linkLabel: 'Details' })),
    ...NAF_EDITIONS.filter((e) => e.start).map((e) => ({ ...e, programmeId: 'nisa-al-fajr', programme: "Nisa' Al-Fajr", title: `Qiyam night · ${e.country}`, where: e.venue, time: e.timeText, url: '/programmes/nisa-al-fajr/?country=' + e.country.toLowerCase(), linkLabel: 'Details' })),
    { start: JOURNEY.start, end: JOURNEY.end, programmeId: 'journey-with-purpose', programme: 'Journey with Purpose', title: 'Egypt, Madinah & Makkah (10 days)', where: JOURNEY.where, url: '/journeys/journey-with-purpose/', linkLabel: 'View journey' }
  ].filter((e) => ['upcoming', 'ongoing'].includes(timeStatus(e, t)))
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}

/** Calendar days (Malaysia time) from `t` until an ISO date; 0 = today or already passed. */
const MYT = 8 * 3600000;
const dayNo = (ms) => Math.floor((ms + MYT) / 86400000);
export function daysUntil(iso, t) {
  return Math.max(0, dayNo(Date.parse(iso)) - dayNo(t));
}

/** Friendly label for the next date of a programme, e.g. "Next: Thu 31 Dec · in 4 days". */
export function nextFor(programmeId, t) {
  const e = upcomingEvents(t).find((x) => x.programmeId === programmeId);
  if (!e) return null;
  if (timeStatus(e, t) === 'ongoing') return { label: 'Happening now', event: e };
  const d = localParts(e.start);
  const n = daysUntil(e.start, t);
  const when = n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;
  return { label: `Next: ${d.dow} ${d.day} ${d.mon} ${d.year} · ${when}`, event: e };
}

/** Days until the expected start of Ramadan, or null once it has begun. */
export function ramadanCountdown(t) {
  const n = daysUntil(RAMADAN.expected, t);
  return Date.parse(RAMADAN.expected) > t ? n : null;
}
