// Laskenta ja tietomuodot. Puhtaita funktioita ilman selainriippuvuuksia,
// jotta ne voidaan testata Nodella (npm test).

export const pad = n => String(n).padStart(2, '0');
export const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const pd = s => { const [a, b, c] = s.split('-').map(Number); return new Date(a, b - 1, c); };
export const addD = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return ymd(d); };
export const hm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
export const tmin = t => { const [a, b] = t.split(':').map(Number); return a * 60 + b; };
export const num = v => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : 0; };
export const hfmt = (m, sign) => {
  const s = m < 0 ? '−' : (sign && m > 0 ? '+' : '');
  m = Math.abs(Math.round(m));
  return s + Math.floor(m / 60) + ':' + pad(m % 60);
};

export const DEF = {
  name: '', reg: '', home: '', work: '', km: 20, commuteMin: 30, target: 7.5, lunch: 30, lunchAfter: 4, lunchWeekdays: true,
  start: '', open: 0, limit: 80, warn: 70, rates: { 2026: 0.55, 2027: 0.58 }
};
export const withDefaults = v => {
  v = v || {};
  return Object.assign({}, DEF, v, { rates: Object.assign({}, DEF.rates, v.rates || {}) });
};

// Jakson kesto minuutteina. Yön yli menevä jakso (loppu < alku) lasketaan alkupäivälle.
export const dur = s => {
  if (!s.end) return 0;
  let m = tmin(s.end) - tmin(s.start);
  if (m < 0) m += 1440;
  return m;
};

// Yhden päivän luvut. ss = päivän (poistamattomat) jaksot, dm = päivän lisätiedot {lunch:false, off:true}.
export function dayInfo(date, ss, dm, st, nowMs) {
  dm = dm || {};
  let gross = 0;
  for (const s of ss) gross += s.end ? dur(s) : (s.ts ? Math.max(0, (nowMs - s.ts) / 60000) : 0);
  const wd = pd(date).getDay(), weekday = wd >= 1 && wd <= 5;
  // Ruokatauko: ei, jos päivältä poistettu; asetuksella vain arkipäivinä (ma–pe).
  const lunchOn = dm.lunch !== false && (weekday || !st.lunchWeekdays) && gross > 0 && gross >= st.lunchAfter * 60;
  const lunch = lunchOn ? Math.min(st.lunch, gross) : 0;
  const target = (wd >= 1 && wd <= 5 && !dm.off) ? st.target * 60 : 0;
  const net = gross - lunch;
  return { date, ss, gross, lunch, net, target, diff: net - target, off: !!dm.off, lunchOn, weekday, note: dm.note || '' };
}

// Laskentamalli muistissa olevien tietueiden päälle.
// data = { sessions: [], drives: [], days: [], settings: {} }; poistetut (deleted_at) ohitetaan.
export function createModel(data, nowFn = () => Date.now()) {
  const st = withDefaults(data.settings);
  const byDate = new Map();
  for (const s of data.sessions || []) {
    if (s.deleted_at) continue;
    if (!byDate.has(s.date)) byDate.set(s.date, []);
    byDate.get(s.date).push(s);
  }
  for (const a of byDate.values()) a.sort((x, y) => (x.start < y.start ? -1 : x.start > y.start ? 1 : 0));
  const days = new Map();
  for (const d of data.days || []) if (!d.deleted_at) days.set(d.date, d);
  const drives = (data.drives || []).filter(d => !d.deleted_at);

  const sessionsOn = date => byDate.get(date) || [];
  const info = date => dayInfo(date, sessionsOn(date), days.get(date), st, nowFn());
  const firstDate = () => {
    if (st.start) return st.start;
    let f = null;
    for (const d of byDate.keys()) if (!f || d < f) f = d;
    return f;
  };
  // Saldo minuutteina päivän endExcl alkuun mennessä (endExcl ei mukana).
  const saldoUntil = endExcl => {
    const f = firstDate();
    let m = st.open * 60;
    if (!f) return m;
    for (let d = f; d < endExcl; d = addD(d, 1)) m += info(d).diff;
    return m;
  };
  // Joustosaldo nyt: eilisen loppuun mennessä + tämä päivä.
  // Tämä päivä lasketaan mukaan heti, kun saldo on sen ansiosta plussalla (työ jatkuu tai tavoite ylittyy),
  // ja kokonaan, kun päivälle on kirjattu töitä eikä mikään jakso ole käynnissä (päivä on tehty).
  // Ennen ensimmäistä leimausta tämän päivän tavoitetta ei vähennetä.
  const saldoNow = today => {
    const base = saldoUntil(today), i = info(today), f = firstDate();
    if (!f || today < f) return { base, today: 0, total: base, info: i };
    const running = i.ss.some(s => !s.end);
    const t = i.ss.length && !running ? i.diff : Math.max(0, i.diff);
    return { base, today: t, total: base + t, info: i, running };
  };
  return { st, sessionsOn, saldoNow, dayMeta: d => days.get(d) || {}, info, firstDate, saldoUntil, drives };
}

// Asetuksissa näytettävät kilometrikorvausvuodet: vuodet, joille on korvaus, ja kuluva vuosi (+ lisättävä vuosi).
export const rateYears = (rates, year, extra) =>
  [...new Set([year, ...Object.keys(rates).map(Number), ...(extra ? [extra] : [])])].sort((a, b) => a - b);

// Kilometrikorvaus €/km päivän vuodelle; jos vuotta ei ole, viimeisin tiedossa oleva.
export const rateFor = (date, rates) => {
  const ks = Object.keys(rates).sort();
  return rates[date.slice(0, 4)] ?? rates[ks[ks.length - 1]] ?? 0;
};

/* ---------- varmuuskopiot ja tuonti ---------- */

// Ensimmäisen version (prototyypin) varmuuskopio: {app:'tyoaika', version:1, docs:{settings:{u,v}, 'm-YYYY-MM':{u,v:{sessions,drives,days}}}}
// Muutetaan tietueiksi. Tietueen updated_at = dokumentin u (tai fallback).
export function fromV1(docs, fallbackTs = Date.now()) {
  const out = { sessions: [], drives: [], days: [], settings: null };
  for (const [k, doc] of Object.entries(docs || {})) {
    const u = (doc && doc.u) || fallbackTs;
    const v = (doc && doc.v) || {};
    if (k === 'settings') { out.settings = { v: Object.assign({}, v), updated_at: u }; continue; }
    if (!/^m-\d{4}-\d{2}$/.test(k)) continue;
    for (const s of v.sessions || []) if (s && s.id && s.date && s.start) out.sessions.push(Object.assign({}, s, { updated_at: u }));
    for (const d of v.drives || []) if (d && d.id && d.date) out.drives.push(Object.assign({}, d, { km: num(d.km), updated_at: u }));
    for (const [date, dm] of Object.entries(v.days || {})) out.days.push(Object.assign({ date }, dm, { updated_at: u }));
  }
  return out;
}

// Tunnistaa varmuuskopion version ja palauttaa yhtenäisen muodon {sessions, drives, days, settings}.
export function parseBackup(j) {
  if (!j || j.app !== 'tyoaika') throw new Error('not-tyoaika');
  if (j.version === 1 && j.docs) return fromV1(j.docs, j.exported_at || Date.now());
  if (j.version === 2) return {
    sessions: Array.isArray(j.sessions) ? j.sessions : [],
    drives: Array.isArray(j.drives) ? j.drives : [],
    days: Array.isArray(j.days) ? j.days : [],
    settings: j.settings || null
  };
  throw new Error('unknown-version');
}

// Yhdistää tuodut tietueet olemassa oleviin. Uudempi updated_at voittaa; mitään ei poisteta.
// Palauttaa listan tietueista, jotka pitää kirjoittaa.
export function mergeList(existing, incoming, key = 'id') {
  const have = new Map(existing.map(r => [r[key], r]));
  const out = [];
  for (const r of incoming) {
    if (!r || r[key] == null) continue;
    const cur = have.get(r[key]);
    if (!cur || (r.updated_at || 0) > (cur.updated_at || 0)) out.push(r);
  }
  return out;
}

/* ---------- etä- ja toimistotyö ---------- */
// Työjakson mode: 'remote' (etä) tai 'office' (toimisto); vanhoissa jaksoissa ei merkintää.
export const MODE_LABEL = { remote: 'etä', office: 'toimisto' };
// Päivän työmuoto (vain päiville, joilla on töitä): oletuksena toimisto.
// Etäpäivä, kun päivällä on etäjakso eikä yhtään toimistoksi merkittyä jaksoa. Merkitsemätön jakso = toimisto.
export function dayMode(ss) {
  if (!ss.length) return null;
  return ss.some(s => s.mode === 'remote') && !ss.some(s => s.mode === 'office') ? 'remote' : 'office';
}
// Laskee päivät, joilla on töitä: {office, remote}.
export function modeCounts(infos) {
  const c = { office: 0, remote: 0 };
  for (const i of infos) { const m = dayMode(i.ss); if (m) c[m]++; }
  return c;
}

/* ---------- työmatkan kellonajat ---------- */
// Toimiston aloitus kirjaa ajon, joka päättyy aloitushetkeen; lopetus ajon, joka alkaa lopetushetkestä.
// Kesto asetuksista (min). Pysytään saman päivän sisällä (00:00–23:59).
export function commuteTimes(nowMin, out, minutes) {
  const clamp = m => Math.max(0, Math.min(1439, m)), f = m => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
  const d = Math.max(0, Math.round(minutes || 0));
  return out ? { time: f(clamp(nowMin - d)), end: f(clamp(nowMin)) } : { time: f(clamp(nowMin)), end: f(clamp(nowMin + d)) };
}

export const BACKUP_DAYS = 7;
// Pitääkö muistuttaa varmuuskopiosta? Vain jos tietoja on.
export function backupDue(lastBackup, hasData, nowMs, days = BACKUP_DAYS) {
  if (!hasData) return false;
  if (!lastBackup) return true;
  return nowMs - lastBackup >= days * 86400000;
}
