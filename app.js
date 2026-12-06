import {
  pad, ymd, pd, addD, hm, tmin, num, hfmt, withDefaults, dur, createModel, rateFor, rateYears, MODE_LABEL, dayMode, modeCounts,
  parseBackup, fromV1, mergeList, backupDue, commuteTimes
} from './calc.js';
import * as store from './store.js';

const APP_VERSION = '2.5.0';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const fi = (n, d = 1) => n.toLocaleString('fi-FI', { minimumFractionDigits: d, maximumFractionDigits: d });
const WD = ['su', 'ma', 'ti', 'ke', 'to', 'pe', 'la'];
const MON = ['Tammikuu', 'Helmikuu', 'Maaliskuu', 'Huhtikuu', 'Toukokuu', 'Kesäkuu', 'Heinäkuu', 'Elokuu', 'Syyskuu', 'Lokakuu', 'Marraskuu', 'Joulukuu'];
const fdate = s => { const d = pd(s); return WD[d.getDay()] + ' ' + d.getDate() + '.' + (d.getMonth() + 1) + '.'; };
const fdateY = s => { const d = pd(s); return d.getDate() + '.' + (d.getMonth() + 1) + '.' + d.getFullYear(); };
const fstamp = ms => { const d = new Date(ms); return d.getDate() + '.' + (d.getMonth() + 1) + '.' + d.getFullYear() + ' klo ' + d.getHours() + '.' + pad(d.getMinutes()); };
const today = () => ymd(new Date());

/* ---------- tila muistissa; IndexedDB on totuus ---------- */
const data = { sessions: [], drives: [], days: [], settings: null };
let meta = { key: 'meta', lastBackup: 0, migratedLS: false };
let model = createModel(data);
const KEY = { sessions: 'id', drives: 'id', days: 'date' };
let saveState = { ok: true, at: 0, err: null, loaded: false, dbError: null };
let persisted = null;

const S = () => model.st;
function rebuild() { model = createModel({ sessions: data.sessions, drives: data.drives, days: data.days, settings: data.settings?.v }); }
function upsertMem(s, rec) {
  if (s === 'kv') { if (rec.key === 'settings') data.settings = rec; else if (rec.key === 'meta') meta = rec; return; }
  const arr = data[s], k = KEY[s], i = arr.findIndex(r => r[k] === rec[k]);
  if (i >= 0) arr[i] = rec; else arr.push(rec);
}
// Kirjoittaa tietueet: päivittää muistin heti ja odottaa, että IndexedDB vahvistaa tallennuksen.
function write(writes) {
  const now = Date.now();
  for (const w of writes) { w[1] = Object.assign({}, w[1], { updated_at: now }); upsertMem(w[0], w[1]); }
  rebuild(); render();
  return store.putMany(writes)
    .then(() => { saveState.ok = true; saveState.at = Date.now(); saveState.err = null; })
    .catch(e => { saveState.ok = false; saveState.err = e; console.error(e); })
    .finally(showSync);
}
const writeMeta = () => store.put('kv', meta).catch(e => console.error(e));
function setS(patch) { write([['kv', { key: 'settings', v: Object.assign({}, data.settings?.v || {}, patch) }]]); }
const softDel = (s, rec) => write([[s, Object.assign({}, rec, { deleted_at: Date.now() })]]);
const restore = (s, rec) => { const r = Object.assign({}, rec); delete r.deleted_at; return write([[s, r]]); };
const hasData = () => data.sessions.length + data.drives.length > 0;

// Saldo-osio näkyy vain Kello- ja Päivät-sivuilla, ellei tallennuksessa ole ongelmaa (silloin aina).
function heroVisibility() {
  const problem = saveState.dbError || !saveState.ok;
  document.body.classList.toggle('nohero', !problem && !['kello', 'paivat'].includes(view));
}
function showSync() {
  heroVisibility();
  const el = $('sync');
  if (saveState.dbError) { el.className = 'sync bad'; el.textContent = 'Tallennus ei ole käytettävissä tässä selaimessa. Tiedot eivät säily!'; }
  else if (!saveState.ok) { el.className = 'sync bad'; el.textContent = 'Viimeisin tallennus epäonnistui. Ota varmuuskopio heti ja avaa sovellus uudelleen.'; }
  else if (!saveState.loaded) { el.className = 'sync'; el.textContent = 'Ladataan…'; }
  else { el.className = 'sync'; el.textContent = 'Tallennettu tähän puhelimeen' + (saveState.at ? ' ' + fstamp(saveState.at).split(' ').slice(1).join(' ') : ''); }
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  $('storeInfo').textContent = 'Tiedot tallentuvat vain tämän laitteen sovellusmuistiin (IndexedDB). ' +
    (persisted === true ? 'Pysyvä tallennus on myönnetty, joten selain ei siivoa tietoja automaattisesti. ' : persisted === false ? 'Selain ei myöntänyt pysyvää tallennusta: ota varmuuskopio säännöllisesti. ' : '') +
    (standalone ? '' : 'Avaa sovellus aina Koti-valikon kuvakkeesta: Safarin välilehdellä on eri tiedot kuin Koti-valikon sovelluksella. ') +
    'Jos poistat sovelluksen Koti-valikosta, sen tiedot poistuvat, joten ota varmuuskopio ensin.';
  $('bkInfo').textContent = meta.lastBackup ? 'Viimeisin varmuuskopio ' + fstamp(meta.lastBackup) : 'Varmuuskopiota ei ole vielä otettu.';
  const due = backupDue(meta.lastBackup, hasData(), Date.now());
  if (due) {
    const days = meta.lastBackup ? Math.floor((Date.now() - meta.lastBackup) / 86400000) : 0;
    $('bkAlert').innerHTML = '<div class="bk"><span>' + (meta.lastBackup ? 'Varmuuskopiosta on ' + days + ' päivää.' : 'Varmuuskopiota ei ole vielä otettu.') + '</span><button id="bkNow">Ota varmuuskopio</button></div>';
    $('bkNow').onclick = doBackup;
  } else $('bkAlert').innerHTML = '';
}

/* ---------- render ---------- */
let view = 'kello', mCur = today().slice(0, 7), aCur = mCur;
function render() {
  const st = S(), t = today(), sn = model.saldoNow(t), ti = sn.info, after = sn.total;
  $('saldo').textContent = hfmt(sn.total, true) + ' h';
  $('saldoSub').textContent = Math.round(sn.today) ? 'sis. tämän päivän ' + hfmt(sn.today, true) + ' h'
    : sn.running && ti.target > ti.net ? 'tavoitteeseen ' + hfmt(ti.target - ti.net) + ' h' : '';
  const pct = Math.max(0, Math.min(100, after / (st.limit * 60) * 100));
  $('meterBar').style.width = pct + '%'; $('limitLab').textContent = fi(st.limit, 0) + ' h';
  $('meter').className = 'meter' + (after >= st.limit * 60 ? ' bad' : after >= st.warn * 60 ? ' warn' : '');
  $('alert').innerHTML = after >= st.limit * 60 ? '<div class="alert bad">Joustoraja ' + fi(st.limit, 0) + ' h on täynnä. Pidä vapaata viimeistään nyt.</div>' : after >= st.warn * 60 ? '<div class="alert warn">Saldo lähestyy rajaa: ' + hfmt(st.limit * 60 - after) + ' h jäljellä. Suunnittele vapaapäivä.</div>' : '';
  const run = ti.ss.find(s => !s.end);
  const running = runningSession();
  $('starts').hidden = !!running; $('punch').hidden = !running;
  if (running) $('punchS').textContent = (running.mode === 'office' ? 'toimistotyö' : running.mode === 'remote' ? 'etätyö' : 'työ') + ' alkoi klo ' + running.start + (running.date !== t ? ' (' + fdate(running.date) + ')' : '') + (running.mode === 'office' ? ' · ajo kotiin kirjataan' : '');
  $('todayTxt').innerHTML = 'Tänään <b>' + hfmt(ti.net) + '</b>' + (ti.target ? ' / ' + hfmt(ti.target) + ' h' : ' h, ei tavoitetta') + (ti.lunch ? ' <span class="muted">(tauko −' + ti.lunch + ' min)</span>' : '');
  $('todayBar').style.width = (ti.target ? Math.min(100, ti.net / ti.target * 100) : 0) + '%';
  const kmT = fi(st.km, 0) + ' km'; document.querySelectorAll('.cmKm').forEach(e => e.textContent = kmT);
  const items = [...ti.ss.map(s => ({ t: s.start, h: (s.mode === 'office' ? 'Toimisto ' : s.mode === 'remote' ? 'Etä ' : 'Työ ') + esc(s.start) + '–' + (s.end ? esc(s.end) : '…'), r: s.end ? hfmt(dur(s)) : 'käynnissä' })),
    ...model.drives.filter(d => d.date === t).map(d => ({ t: d.time || '', h: esc(d.from) + ' → ' + esc(d.to), r: fi(d.km, 0) + ' km' }))].sort((a, b) => a.t < b.t ? -1 : 1);
  $('todayList').innerHTML = items.length ? items.map(i => '<li><span class="muted nowrap">' + esc(i.t) + '</span><span class="g">' + i.h + '</span><span class="r">' + i.r + '</span></li>').join('') : '<li class="empty">Ei vielä kirjauksia tänään.</li>';
  if (view === 'paivat') renderDays(); if (view === 'ajot') renderDrives(); if (view === 'raportit') renderReport(); if (view === 'asetukset') renderTrash();
}
function monthDays(k) {
  const [y, m] = k.split('-').map(Number); const n = new Date(y, m, 0).getDate(), t = today(), out = [];
  for (let i = n; i >= 1; i--) { const d = k + '-' + pad(i); if (d <= t || model.sessionsOn(d).length) out.push(d); }
  return out;
}
function renderDays() {
  const [y, m] = mCur.split('-').map(Number); $('mTitle').textContent = MON[m - 1] + ' ' + y;
  const f = model.firstDate() || today(); let net = 0, diff = 0;
  const rows = monthDays(mCur).map(d => {
    const i = model.info(d); const counts = d >= f && d < today(); if (d >= f) { net += i.net; } if (counts) diff += i.diff;
    const we = !i.target && !i.ss.length;
    return '<li class="tap' + (we ? ' we' : '') + '" data-d="' + d + '"><span class="g">' + fdate(d) + (dayMode(i.ss) ? ' <span class="muted">· ' + MODE_LABEL[dayMode(i.ss)] + '</span>' : '') + (i.off ? ' <span class="muted">· ei tavoitetta</span>' : '') + (i.ss.some(s => !s.end) ? ' <span class="muted">· käynnissä</span>' : '') + '</span><span class="r">' + (i.ss.length ? hfmt(i.net) : '–') + '</span><span class="r ' + (d < f ? '' : i.diff > 0 ? 'pos' : i.diff < 0 ? 'neg' : '') + '" style="width:64px">' + (d < f || (!i.ss.length && !i.target) ? '' : hfmt(i.diff, true)) + '</span></li>';
  });
  $('dayList').innerHTML = rows.join('') || '<li class="empty">Ei päiviä.</li>';
  $('mSum').textContent = 'Tehty ' + hfmt(net) + ' h · saldon muutos ' + hfmt(diff, true) + ' h (ilman tätä päivää)';
}
function renderDrives() {
  const [y, m] = aCur.split('-').map(Number); $('aTitle').textContent = MON[m - 1] + ' ' + y;
  const ds = model.drives.filter(d => d.date.slice(0, 7) === aCur).sort((a, b) => (b.date + b.time) < (a.date + a.time) ? -1 : 1);
  let c = 0, o = 0; ds.forEach(d => d.type === 'commute' ? c += d.km : o += d.km);
  renderActive();
  $('aSum').textContent = 'Työmatkat ' + fi(c, 0) + ' km · muut ajot ' + fi(o, 0) + ' km';
  $('driveList').innerHTML = ds.length ? ds.map(d => '<li class="tap" data-id="' + esc(d.id) + '"><span class="muted nowrap">' + fdate(d.date) + '<br>' + dTimes(d) + '</span><span class="g">' + esc(d.from) + ' → ' + esc(d.to) + '<br><span class="muted">' + esc(d.purpose) + '</span></span><span class="r">' + (d.active ? 'käynnissä' : fi(d.km, 0) + ' km') + '</span></li>').join('') : '<li class="empty">Ei ajoja tässä kuussa.</li>';
}
// Pysyvä poisto IndexedDB:stä ja muistista. Vain jo poistetuiksi merkityille kirjauksille.
async function purge(dels) {
  dels = dels.filter(([s, k]) => data[s].some(r => r.id === k && r.deleted_at));
  try { await store.delMany(dels); }
  catch (e) { console.error(e); toast('Poisto ei onnistunut'); return; }
  for (const [s, k] of dels) data[s] = data[s].filter(r => r.id !== k);
  rebuild(); render();
}
function renderTrash() {
  const items = [...data.sessions.filter(s => s.deleted_at).map(s => ({ s: 'sessions', r: s, t: 'Työjakso ' + fdate(s.date) + ' ' + esc(s.start) + '–' + esc(s.end || '…') })),
    ...data.drives.filter(d => d.deleted_at).map(d => ({ s: 'drives', r: d, t: 'Ajo ' + fdate(d.date) + ' ' + esc(d.from) + ' → ' + esc(d.to) + ', ' + fi(d.km, 0) + ' km' }))]
    .sort((a, b) => b.r.deleted_at - a.r.deleted_at).slice(0, 30);
  $('trashList').innerHTML = items.length ? items.map((x, i) => '<li style="flex-wrap:wrap"><span class="g" style="flex:1 1 100%">' + x.t + '<br><span class="muted">poistettu ' + fstamp(x.r.deleted_at) + '</span></span><button data-tr="' + i + '" style="flex:1">Palauta</button><button data-purge="' + i + '" style="flex:1;color:var(--bad)">Poista</button></li>').join('') : '<li class="empty">Ei poistettuja kirjauksia.</li>';
  $('trashList').querySelectorAll('[data-tr]').forEach(b => b.onclick = () => { const x = items[+b.dataset.tr]; restore(x.s, x.r); toast('Kirjaus palautettu'); });
  // Pysyvä poisto vaatii toisen napautuksen eikä sitä voi perua.
  $('trashList').querySelectorAll('[data-purge]').forEach(b => { let armed = false; b.onclick = () => {
    if (!armed) { armed = true; b.textContent = 'Poista pysyvästi?'; return; }
    const x = items[+b.dataset.purge]; purge([[x.s, x.r.id]]).then(() => toast('Kirjaus poistettu pysyvästi'));
  }; });
  const all = [...data.sessions.filter(s => s.deleted_at).map(s => ['sessions', s.id]), ...data.drives.filter(d => d.deleted_at).map(d => ['drives', d.id])];
  const btn = $('trashAll'); btn.hidden = !all.length; btn.textContent = 'Poista kaikki pysyvästi (' + all.length + ')';
  let armedAll = false;
  btn.onclick = () => {
    if (!armedAll) { armedAll = true; btn.textContent = 'Vahvista: poista ' + all.length + ' kirjausta pysyvästi'; return; }
    purge(all).then(() => toast(all.length + ' kirjausta poistettu pysyvästi'));
  };
}

/* ---------- toiminnot ---------- */
let undoFn = null, toastTimer = null;
function toast(t, u, label = 'Peru') { $('toastT').textContent = t; undoFn = u; $('toastU').hidden = !u; $('toastU').textContent = label; $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 5000); }
$('toastU').onclick = () => { if (undoFn) undoFn(); undoFn = null; $('toast').classList.remove('on'); render(); };
const runningSession = () => data.sessions.find(x => !x.end && !x.deleted_at);
const commute = (now, out) => ({ id: rid(), date: ymd(now), ...commuteTimes(now.getHours() * 60 + now.getMinutes(), out, S().commuteMin), type: 'commute', from: out ? 'Koti' : 'Työpaikka', to: out ? 'Työpaikka' : 'Koti', purpose: 'Asunnon ja työpaikan välinen matka', km: num(S().km), claim: false });
const gone = r => Object.assign({}, r, { deleted_at: Date.now() });
// Työn aloitus: etätyö tai toimisto. Toimisto kirjaa samalla ajon kotoa töihin (yksi tallennus, Peru perii molemmat).
function startWork(mode) {
  if (runningSession()) return;
  const now = new Date(), s = { id: rid(), date: ymd(now), start: hm(now), end: null, ts: now.getTime(), mode };
  if (mode === 'office') {
    const x = commute(now, true);
    write([['sessions', s], ['drives', x]]);
    toast('Toimistotyö alkoi klo ' + s.start + ', ajo ' + fi(x.km, 0) + ' km', () => write([['sessions', gone(s)], ['drives', gone(x)]]));
  } else {
    write([['sessions', s]]);
    toast('Etätyö alkoi klo ' + s.start, () => softDel('sessions', s));
  }
}
$('pRemote').onclick = () => startWork('remote');
$('pOffice').onclick = () => startWork('office');
$('punch').onclick = () => {
  const now = new Date(), r = runningSession(); if (!r) return;
  const n = Object.assign({}, r, { end: hm(now) }); delete n.ts;
  if (r.mode === 'office') {
    const x = commute(now, false);
    write([['sessions', n], ['drives', x]]);
    toast('Työ päättyi klo ' + n.end + ', ajo kotiin ' + fi(x.km, 0) + ' km', () => write([['sessions', r], ['drives', gone(x)]]));
  } else {
    write([['sessions', n]]);
    toast('Työ päättyi klo ' + n.end, () => write([['sessions', r]]));
  }
};
document.querySelectorAll('[data-cm]').forEach(b => b.onclick = () => {
  const out = b.dataset.cm === 'out', x = commute(new Date(), out);
  write([['drives', x]]);
  toast((out ? 'Koti → Työ' : 'Työ → Koti') + ' kirjattu, ' + fi(x.km, 0) + ' km', () => softDel('drives', x));
});
$('tabs').onclick = e => {
  const b = e.target.closest('button'); if (!b) return; view = b.dataset.v;
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + view));
  if (view === 'asetukset') fillSettings(); heroVisibility(); render(); window.scrollTo(0, 0);
};
const shiftM = (k, n) => { const [y, m] = k.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
$('mPrev').onclick = () => { mCur = shiftM(mCur, -1); renderDays(); }; $('mNext').onclick = () => { mCur = shiftM(mCur, 1); renderDays(); };
$('aPrev').onclick = () => { aCur = shiftM(aCur, -1); renderDrives(); }; $('aNext').onclick = () => { aCur = shiftM(aCur, 1); renderDrives(); };
$('addDate').value = today(); $('addDay').onclick = () => { if ($('addDate').value) openDay($('addDate').value); };
$('dayList').onclick = e => { const li = e.target.closest('[data-d]'); if (li) openDay(li.dataset.d); };

/* ---------- päivän muokkaus ---------- */
let edDate = null;
function openDay(d) { edDate = d; drawDay(); $('sheet').classList.add('on'); }
function closeSheet() { $('sheet').classList.remove('on'); edDate = null; render(); }
$('sheet').onclick = e => { if (e.target === $('sheet')) closeSheet(); };
function drawDay() {
  const d = edDate, i = model.info(d), st = S();
  $('sheetBody').innerHTML = '<div class="row" style="margin-bottom:8px"><h2 style="margin:0">' + fdate(d) + pd(d).getFullYear() + '</h2><button id="edClose" style="flex:0 0 auto">Valmis</button></div>' +
    '<p class="muted">Tehty ' + hfmt(i.net) + ' h · tavoite ' + hfmt(i.target) + ' h · erotus <b class="' + (i.diff >= 0 ? 'pos' : 'neg') + '">' + hfmt(i.diff, true) + '</b></p>' +
    i.ss.map(s => '<div class="sess" data-id="' + esc(s.id) + '"><input type="time" data-f="start" value="' + esc(s.start) + '" aria-label="Alku"><span>–</span><input type="time" data-f="end" value="' + esc(s.end || '') + '" aria-label="Loppu"><button data-del aria-label="Poista jakso">✕</button></div>').join('') +
    '<button id="edAdd" style="width:100%">+ Lisää työjakso</button>' +
    (i.ss.length ? '<label class="chk"><input type="checkbox" id="edRemote" ' + (dayMode(i.ss) === 'remote' ? 'checked' : '') + '> Etäpäivä (muuten toimistopäivä)</label>' : '') +
    (i.weekday || !st.lunchWeekdays
      ? '<label class="chk"><input type="checkbox" id="edLunch" ' + (model.dayMeta(d).lunch !== false ? 'checked' : '') + '> Vähennä ruokatauko ' + st.lunch + ' min' + (st.lunchAfter > 0 ? ' (kun töitä ≥ ' + fi(st.lunchAfter, 1) + ' h)' : '') + '</label>'
      : '<p class="muted">Viikonloppuna ruokataukoa ei vähennetä.</p>') +
    '<label class="chk"><input type="checkbox" id="edOff" ' + (i.off ? 'checked' : '') + '> Ei tavoitetta tälle päivälle (loma, sairaus, arkipyhä)</label>' +
    '<p class="muted">Joustovapaapäivänä jätä tämä pois päältä, jolloin päivän 7,5 h vähennetään saldosta.</p>';
  const save = w => { write(w); drawDay(); };
  $('edClose').onclick = closeSheet;
  $('edAdd').onclick = () => {
    const last = i.ss[i.ss.length - 1], st0 = last?.end || '08:00', e0 = last?.end ? Math.min(tmin(st0) + 60, 1439) : tmin('16:00');
    save([['sessions', { id: rid(), date: d, start: st0, end: pad(Math.floor(e0 / 60)) + ':' + pad(e0 % 60) }]]);
  };
  $('sheetBody').querySelectorAll('.sess').forEach(row => {
    const s = data.sessions.find(x => x.id === row.dataset.id);
    row.querySelectorAll('input').forEach(inp => inp.onchange = () => {
      const v = inp.value, n = Object.assign({}, s);
      if (inp.dataset.f === 'start') { if (!v) return; n.start = v; if (!n.end) n.ts = pd(d).getTime() + tmin(v) * 60000; }
      else { n.end = v || null; if (v) delete n.ts; else n.ts = pd(d).getTime() + tmin(n.start) * 60000; }
      save([['sessions', n]]);
    });
    let armed = false;
    row.querySelector('[data-del]').onclick = e => {
      if (!armed) { armed = true; e.currentTarget.textContent = 'Poista?'; e.currentTarget.style.width = 'auto'; return; }
      softDel('sessions', s); drawDay();
      toast('Työjakso poistettu', () => { restore('sessions', s); if (edDate) drawDay(); });
    };
  });
  // Etäpäivä-ruutu: merkitsee päivän kaikki jaksot etä- tai toimistotyöksi. Ajoja ei lisätä eikä poisteta.
  if ($('edRemote')) $('edRemote').onchange = e => { const m = e.target.checked ? 'remote' : 'office'; save(i.ss.map(s => ['sessions', Object.assign({}, data.sessions.find(x => x.id === s.id), { mode: m })])); };
  const dm = patch => Object.assign({ date: d }, model.dayMeta(d), patch);
  if ($('edLunch')) $('edLunch').onchange = e => { const o = dm(); if (e.target.checked) delete o.lunch; else o.lunch = false; save([['days', o]]); };
  $('edOff').onchange = e => { const o = dm(); if (e.target.checked) o.off = true; else delete o.off; save([['days', o]]); };
}

/* ---------- ajot ---------- */
// Ajo voi olla käynnissä (active: true): aloitettu lähtiessä, päätetään perillä mittarilukemalla.
let editDrive = null;
const activeDrive = () => data.drives.find(d => d.active && !d.deleted_at);
function resetDF() {
  editDrive = null; $('df').reset(); $('dDate').value = today(); $('dTime').value = hm(new Date()); $('dEnd').value = ''; $('dClaim').checked = true;
  $('dfTitle').textContent = 'Uusi ajo'; $('dCancel').hidden = true; $('dfHint').hidden = false; $('dStart').hidden = !!activeDrive();
}
resetDF();
const odo = () => { const a = num($('dO1').value), b = num($('dO2').value); if (a && b > a) $('dKm').value = String(b - a); };
$('dO1').oninput = odo; $('dO2').oninput = odo;
$('dCancel').onclick = resetDF;
const formDrive = () => Object.assign({}, editDrive || {}, { id: editDrive?.id || rid(), date: $('dDate').value, time: $('dTime').value, end: $('dEnd').value, type: editDrive?.type || 'other', from: $('dFrom').value.trim(), to: $('dTo').value.trim(), purpose: $('dPurp').value.trim(), odo1: $('dO1').value.trim(), odo2: $('dO2').value.trim(), km: num($('dKm').value), claim: $('dClaim').checked });
$('df').onsubmit = e => {
  e.preventDefault();
  const x = formDrive();
  if (!x.date || !x.km) { $('dKm').focus(); toast('Anna kilometrit tai mittarilukemat'); return; }
  delete x.active;
  const was = editDrive;
  write([['drives', x]]); aCur = x.date.slice(0, 7);
  toast(was ? 'Ajo päivitetty' : 'Ajo tallennettu, ' + fi(x.km, 0) + ' km', was ? () => write([['drives', was]]) : () => softDel('drives', x));
  resetDF(); render();
};
$('dStart').onclick = () => {
  if (activeDrive() || !$('df').reportValidity()) return;
  const x = Object.assign(formDrive(), { active: true, end: '', odo2: '', km: 0 });
  if (!x.time) x.time = hm(new Date());
  write([['drives', x]]); aCur = x.date.slice(0, 7);
  toast('Ajo aloitettu klo ' + x.time, () => softDel('drives', x));
  resetDF(); render(); window.scrollTo(0, 0);
};
function renderActive() {
  const d = activeDrive(), box = $('activeDrive');
  $('dStart').hidden = !!d || !!editDrive;
  if (!d) { box.innerHTML = ''; return; }
  box.innerHTML = '<div style="background:var(--field);border-radius:16px;padding:14px 14px 16px;margin-bottom:18px"><h2 style="margin:0 0 4px">Ajo käynnissä</h2>' +
    '<p style="margin:0">' + esc(d.from) + ' → ' + esc(d.to) + '<br><span class="muted" style="color:inherit;opacity:.8">' + esc(d.purpose) + ' · alkoi ' + fdate(d.date) + ' klo ' + esc(d.time) + (d.odo1 ? ' · mittari ' + esc(d.odo1) : '') + '</span></p>' +
    '<div class="row"><div><label for="aO2" style="color:inherit">Mittari lopussa</label><input id="aO2" inputmode="numeric"></div><div><label for="aKm" style="color:inherit">Kilometrit</label><input id="aKm" inputmode="decimal"></div></div>' +
    '<div class="btns" style="margin-top:12px"><button id="aFinish">Päätä ajo</button><button id="aDrop" style="background:var(--bg);color:var(--bad)">Peru ajo</button></div></div>';
  $('aO2').oninput = () => { const a = num(d.odo1), b = num($('aO2').value); if (a && b > a) $('aKm').value = String(b - a); };
  $('aFinish').onclick = () => {
    const km = num($('aKm').value);
    if (!km) { $('aKm').focus(); toast('Anna mittarilukema tai kilometrit'); return; }
    const now = new Date(), n = Object.assign({}, d, { end: hm(now), odo2: $('aO2').value.trim(), km });
    delete n.active;
    write([['drives', n]]);
    toast('Ajo päätetty klo ' + n.end + ', ' + fi(km, 0) + ' km', () => write([['drives', d]]));
  };
  let armed = false;
  $('aDrop').onclick = () => {
    if (!armed) { armed = true; $('aDrop').textContent = 'Vahvista: peru ajo'; return; }
    softDel('drives', d); toast('Ajo peruttu', () => restore('drives', d));
  };
}
const dTimes = d => esc(d.time || '') + (d.end ? '–' + esc(d.end) : '');
$('driveList').onclick = e => {
  const li = e.target.closest('[data-id]'); if (!li) return; const d = model.drives.find(x => x.id === li.dataset.id); if (!d) return;
  if (d.active) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  $('sheetBody').innerHTML = '<div class="row" style="margin-bottom:8px"><h2 style="margin:0">' + fdate(d.date) + ' ' + dTimes(d) + '</h2><button id="xc" style="flex:0 0 auto">Sulje</button></div><p>' + esc(d.from) + ' → ' + esc(d.to) + '<br><span class="muted">' + esc(d.purpose) + ' · ' + fi(d.km, 0) + ' km' + (d.claim ? ' · matkalaskulle' : '') + '</span></p><div class="btns"><button id="xe">Muokkaa</button><button id="xd" style="background:var(--card);color:var(--bad)">Poista ajo</button></div>';
  $('sheet').classList.add('on'); $('xc').onclick = closeSheet;
  $('xe').onclick = () => { editDrive = d; $('dDate').value = d.date; $('dTime').value = d.time || ''; $('dEnd').value = d.end || ''; $('dFrom').value = d.from; $('dTo').value = d.to; $('dPurp').value = d.purpose; $('dO1').value = d.odo1 || ''; $('dO2').value = d.odo2 || ''; $('dKm').value = String(d.km); $('dClaim').checked = d.claim !== false; $('dfTitle').textContent = 'Muokkaa ajoa'; $('dfHint').hidden = true; $('dStart').hidden = true; $('dCancel').hidden = false; closeSheet(); $('df').scrollIntoView({ behavior: 'smooth' }); };
  let armed = false;
  $('xd').onclick = () => {
    if (!armed) { armed = true; $('xd').textContent = 'Vahvista poisto'; return; }
    softDel('drives', d); closeSheet(); toast('Ajo poistettu', () => restore('drives', d));
  };
};

/* ---------- asetukset ---------- */
const SF = { sName: 'name', sReg: 'reg', sHome: 'home', sWork: 'work', sKm: 'km', sCmin: 'commuteMin', sTarget: 'target', sLunch: 'lunch', sLunchAfter: 'lunchAfter', sStart: 'start', sOpen: 'open', sLimit: 'limit', sWarn: 'warn' };
const NUMF = ['km', 'commuteMin', 'target', 'lunch', 'lunchAfter', 'open', 'limit', 'warn'];
let rateExtra = null;
function fillSettings() {
  const st = S(); $('sLunchWd').checked = st.lunchWeekdays !== false; for (const [id, k] of Object.entries(SF)) $(id).value = NUMF.includes(k) ? String(st[k]).replace('.', ',') : st[k];
  const ys = rateYears(st.rates, new Date().getFullYear(), rateExtra);
  $('rates').innerHTML = '<label>Kilometrikorvaus €/km vuosittain</label><div class="row" style="flex-wrap:wrap">' + ys.map(v => '<div style="flex:1 1 100px"><span class="muted">' + v + '</span><input data-y="' + v + '" inputmode="decimal" value="' + esc(st.rates[v] != null ? String(st.rates[v]).replace('.', ',') : '') + '"></div>').join('') + '</div><button type="button" id="rateAdd" style="margin-top:8px">+ Lisää vuosi ' + (ys[ys.length - 1] + 1) + '</button><p class="muted">Tyhjennä kenttä, jos vuotta ei tarvita. Verohallinnon verovapaa enimmäismäärä oli 0,55 €/km vuonna 2026 ja on 0,58 €/km vuonna 2027. Käytä työnantajasi hyväksymää määrää.</p>';
  $('rateAdd').onclick = () => { rateExtra = ys[ys.length - 1] + 1; fillSettings(); const i = $('rates').querySelector('[data-y="' + rateExtra + '"]'); if (i) i.focus(); };
  $('rates').querySelectorAll('input').forEach(i => i.onchange = () => { const r = Object.assign({}, S().rates); if (i.value.trim() === '') delete r[i.dataset.y]; else r[i.dataset.y] = num(i.value); setS({ rates: r }); });
  $('appVer').textContent = 'Työaika ja ajot, versio ' + APP_VERSION;
}
for (const [id, k] of Object.entries(SF)) $(id).onchange = () => { const v = $(id).value; setS({ [k]: NUMF.includes(k) ? num(v) : v.trim() }); };
$('sLunchWd').onchange = e => setS({ lunchWeekdays: e.target.checked });
$('sf').onsubmit = e => e.preventDefault();

/* ---------- tiedostojen tallennus: jakovalikko (iPhone) tai lataus ---------- */
// Palauttaa 'shared', 'downloaded' tai 'cancelled'.
async function deliver(filename, bytes, type) {
  const file = new File([bytes], filename, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared'; }
    catch (e) {
      if (e && e.name === 'AbortError') return 'cancelled';
      // iOS vaatii jakoon tuoreen napautuksen, jos tiedoston muodostus kesti: tarjotaan erillinen nappi.
      return new Promise(ok => {
        $('sheetBody').innerHTML = '<h2>Tiedosto valmis</h2><p class="muted">' + esc(filename) + '</p><div class="btns"><button id="shGo">Tallenna tai jaa</button><button id="shNo" style="background:var(--card);color:var(--ink)">Peru</button></div>';
        $('sheet').classList.add('on');
        $('shNo').onclick = () => { closeSheet(); ok('cancelled'); };
        $('shGo').onclick = async () => {
          try { await navigator.share({ files: [file] }); closeSheet(); ok('shared'); }
          catch (e2) { closeSheet(); if (e2 && e2.name === 'AbortError') ok('cancelled'); else { download(file); ok('downloaded'); } }
        };
      });
    }
  }
  download(file); return 'downloaded';
}
function download(file) {
  const url = URL.createObjectURL(file), a = document.createElement('a');
  a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/* ---------- raportit ---------- */
function preset(p) {
  const d = new Date(), y = d.getFullYear(), m = d.getMonth(); let a, b;
  if (p === 'm0') { a = new Date(y, m, 1); b = new Date(y, m + 1, 0); } else if (p === 'm1') { a = new Date(y, m - 1, 1); b = new Date(y, m, 0); } else if (p === 'y0') { a = new Date(y, 0, 1); b = new Date(y, 11, 31); } else { a = new Date(y - 1, 0, 1); b = new Date(y - 1, 11, 31); }
  $('rFrom').value = ymd(a); $('rTo').value = ymd(b);
}
preset('m0');
$('presets').onclick = e => { const b = e.target.closest('button'); if (!b) return; document.querySelectorAll('#presets button').forEach(x => x.classList.toggle('on', x === b)); preset(b.dataset.p); renderReport(); };
$('rFrom').onchange = $('rTo').onchange = () => { document.querySelectorAll('#presets button').forEach(x => x.classList.remove('on')); renderReport(); };
const rate = d => rateFor(d, S().rates);
function range() { const a = $('rFrom').value, b = $('rTo').value; return a && b && a <= b ? [a, b] : null; }
function collect() {
  const r = range(); if (!r) return null; const [a, b] = r, f = model.firstDate(), days = [], drives = [];
  for (let d = a; d <= b; d = addD(d, 1)) { const i = model.info(d); if (i.ss.length || (f && d >= f && d <= today())) days.push(i); }
  for (const x of model.drives) if (!x.active && x.date >= a && x.date <= b) drives.push(x);
  drives.sort((x, y) => (x.date + x.time) < (y.date + y.time) ? -1 : 1); return { a, b, days, drives };
}
function renderReport() {
  const c = collect(); if (!c) { $('rStats').innerHTML = '<div><b>–</b><span>Tarkista päivämäärät</span></div>'; return; }
  const f = model.firstDate(); let net = 0, diff = 0, ck = 0, ok = 0, eur = 0;
  c.days.forEach(i => { net += i.net; if (f && i.date >= f && i.date < today()) diff += i.diff; });
  c.drives.forEach(x => { x.type === 'commute' ? ck += x.km : ok += x.km; if (x.claim !== false) eur += x.km * rate(x.date); });
  const mc = modeCounts(c.days);
  $('rStats').innerHTML = [[mc.remote + ' pv', 'Etäpäivät'], [mc.office + ' pv', 'Toimistopäivät'], [hfmt(net) + ' h', 'Tehty työaika'], [hfmt(diff, true) + ' h', 'Saldon muutos'], [fi(ck, 0) + ' km', 'Työmatkat koti–työ'], [fi(ok, 0) + ' km', 'Muut ajot'], [fi(eur, 2) + ' €', 'Matkalaskulle'], [fi(ck + ok, 0) + ' km', 'Ajot yhteensä']].map(([v, l]) => '<div><b>' + v + '</b><span>' + l + '</span></div>').join('');
}
const libs = {};
function lib(url, g) { return libs[url] ??= new Promise((ok, no) => { if (window[g]) return ok(); const s = document.createElement('script'); s.src = url; s.onload = () => ok(); s.onerror = () => { delete libs[url]; no(new Error('lib')); }; document.head.appendChild(s); }); }
const XURL = 'vendor/xlsx.full.min.js', PURL = 'vendor/jspdf.umd.min.js';
setTimeout(() => { lib(XURL, 'XLSX').catch(() => { }); lib(PURL, 'jspdf').catch(() => { }); }, 1500);
async function saveFile(filename, bytes, type) {
  const msg = $('xMsg');
  try {
    const r = await deliver(filename, bytes, type);
    msg.textContent = r === 'cancelled' ? 'Tallennus peruttiin.' : filename + ' valmis.';
  } catch (e) { msg.textContent = 'Tallennus ei onnistunut (' + (e?.name || 'virhe') + ').'; }
}
const fname = (t, c) => t + ' ' + c.a + '_' + c.b;
$('xXlsx').onclick = async () => {
  const c = collect(); if (!c) return; $('xMsg').textContent = 'Muodostetaan…';
  try { await lib(XURL, 'XLSX'); } catch (e) { $('xMsg').textContent = 'Excel-kirjasto ei latautunut. Avaa sovellus kerran verkkoyhteydellä.'; return; }
  const st = S(), f = model.firstDate(); let run = model.saldoUntil(c.a);
  const w = [['Päivä', 'Viikonpäivä', 'Etä/toimisto', 'Jaksot', 'Brutto h', 'Ruokatauko min', 'Työaika h', 'Tavoite h', 'Erotus h', 'Saldo h', 'Ei tavoitetta']];
  c.days.forEach(i => {
    const counts = f && i.date >= f && i.date < today(); if (counts) run += i.diff;
    w.push([fdateY(i.date), WD[pd(i.date).getDay()], MODE_LABEL[dayMode(i.ss)] || '', i.ss.map(s => s.start + '–' + (s.end || '')).join(', '), +(i.gross / 60).toFixed(2), Math.round(i.lunch), +(i.net / 60).toFixed(2), +(i.target / 60).toFixed(2), counts ? +(i.diff / 60).toFixed(2) : '', counts ? +(run / 60).toFixed(2) : '', i.off ? 'x' : '']);
  });
  const a = [['Päivä', 'Klo alku', 'Klo loppu', 'Tyyppi', 'Lähtö', 'Määränpää', 'Tarkoitus', 'Mittari alku', 'Mittari loppu', 'km', 'Matkalaskulle', '€/km', '€']];
  c.drives.forEach(x => { const rr = rate(x.date), cl = x.claim !== false; a.push([fdateY(x.date), x.time || '', x.end || '', x.type === 'commute' ? 'Koti–työ' : 'Muu ajo', x.from, x.to, x.purpose, x.odo1 || '', x.odo2 || '', x.km, cl ? 'kyllä' : 'ei', cl ? rr : '', cl ? +(x.km * rr).toFixed(2) : '']); });
  const wb = XLSX.utils.book_new(), s1 = XLSX.utils.aoa_to_sheet(w), s2 = XLSX.utils.aoa_to_sheet(a);
  s1['!cols'] = [{ wch: 11 }, { wch: 6 }, { wch: 10 }, { wch: 26 }, { wch: 9 }, { wch: 9 }, { wch: 9 }, { wch: 9 }, { wch: 9 }, { wch: 9 }, { wch: 10 }];
  s2['!cols'] = [{ wch: 11 }, { wch: 6 }, { wch: 6 }, { wch: 9 }, { wch: 22 }, { wch: 22 }, { wch: 30 }, { wch: 10 }, { wch: 10 }, { wch: 7 }, { wch: 10 }, { wch: 6 }, { wch: 8 }];
  XLSX.utils.book_append_sheet(wb, s1, 'Työaika'); XLSX.utils.book_append_sheet(wb, s2, 'Ajot');
  const metaSheet = XLSX.utils.aoa_to_sheet([['Nimi', st.name], ['Ajanjakso', fdateY(c.a) + ' – ' + fdateY(c.b)], ['Rekisterinumero', st.reg], ['Kotiosoite', st.home], ['Työpaikan osoite', st.work], ['Joustosaldo jakson lopussa h', +(run / 60).toFixed(2)], ['Etäpäivät', modeCounts(c.days).remote], ['Toimistopäivät', modeCounts(c.days).office]]);
  XLSX.utils.book_append_sheet(wb, metaSheet, 'Tiedot');
  await saveFile(fname('Tyoaika ja ajot', c) + '.xlsx', XLSX.write(wb, { type: 'array', bookType: 'xlsx' }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
};
async function pdf(kind) {
  const c = collect(); if (!c) return; $('xMsg').textContent = 'Muodostetaan…';
  try { await lib(PURL, 'jspdf'); } catch (e) { $('xMsg').textContent = 'PDF-kirjasto ei latautunut. Avaa sovellus kerran verkkoyhteydellä.'; return; }
  const st = S(), { jsPDF } = window.jspdf, doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
  const claim = kind === 'claim', rows = c.drives.filter(x => claim ? x.claim !== false : true);
  const title = claim ? 'Matkalasku – kilometrikorvaukset' : 'Ajopäiväkirja';
  const cols = claim ? [['Päivä', 24], ['Klo', 14], ['Lähtö', 56], ['Määränpää', 56], ['Tarkoitus', 60], ['km', 16, 1], ['€/km', 18, 1], ['€', 20, 1]]
    : [['Päivä', 22], ['Alku', 12], ['Loppu', 13], ['Lähtö', 46], ['Määränpää', 46], ['Tarkoitus', 58], ['Mittari alku', 22, 1], ['Mittari loppu', 24, 1], ['km', 16, 1]];
  const L = 14, W = 269; let y = 0, page = 1;
  const head = () => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text(title, L, 16); doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
    doc.text('Nimi: ' + (st.name || '________________') + '     Rekisterinumero: ' + (st.reg || '________') + '     Ajanjakso: ' + fdateY(c.a) + ' – ' + fdateY(c.b), L, 23);
    y = 32;
    if (!claim && (st.home || st.work)) { doc.text('Koti: ' + (st.home || '–') + '     Työpaikka: ' + (st.work || '–'), L, 29); y = 37; } doc.setFont('helvetica', 'bold'); let x = L; cols.forEach(([h, w, r]) => { r ? doc.text(h, x + w - 1, y, { align: 'right' }) : doc.text(h, x + 1, y); x += w; });
    doc.setDrawColor(0); doc.line(L, y + 2, L + W, y + 2); y += 8; doc.setFont('helvetica', 'normal');
  };
  const cut = (t, w) => { t = String(t ?? ''); while (t && doc.getTextWidth(t) > w - 2) t = t.slice(0, -1); return t; };
  head(); let km = 0, eur = 0, ck = 0, ok = 0;
  rows.forEach(x => {
    if (y > 190) { doc.setFontSize(8); doc.text('Sivu ' + page, L + W, 203, { align: 'right' }); doc.addPage(); page++; doc.setFontSize(10); head(); }
    const rr = rate(x.date), e = x.km * rr; km += x.km; eur += e; x.type === 'commute' ? ck += x.km : ok += x.km;
    const v = claim ? [fdateY(x.date), x.time || '', x.from, x.to, x.purpose, fi(x.km, 0), fi(rr, 2), fi(e, 2)] : [fdateY(x.date), x.time || '', x.end || '', x.from, x.to, x.purpose, x.odo1 || '', x.odo2 || '', fi(x.km, 0)];
    let cx = L; cols.forEach(([h, w, r], i) => { const t = cut(v[i], w); r ? doc.text(t, cx + w - 1, y, { align: 'right' }) : doc.text(t, cx + 1, y); cx += w; });
    doc.setDrawColor(220); doc.line(L, y + 2, L + W, y + 2); y += 6.5;
  });
  if (!rows.length) { doc.text('Ei ajoja valitulla ajanjaksolla.', L, y); y += 8; }
  if (y > 165) { doc.addPage(); page++; y = 20; }
  y += 4; doc.setFont('helvetica', 'bold'); doc.setDrawColor(0); doc.line(L, y - 4, L + W, y - 4);
  doc.text('Asunnon ja työpaikan väliset matkat: ' + fi(ck, 0) + ' km', L, y); doc.text('Muut ajot: ' + fi(ok, 0) + ' km', L + 110, y);
  doc.text('Yhteensä: ' + fi(km, 0) + ' km' + (claim ? '   Korvaus yhteensä: ' + fi(eur, 2) + ' EUR' : ''), L + W, y, { align: 'right' });
  doc.setFont('helvetica', 'normal'); y += 22; if (!claim) { doc.line(L, y, L + 80, y); doc.text('Päiväys ja allekirjoitus', L, y + 5); }
  doc.setFontSize(8); doc.text('Sivu ' + page, L + W, 203, { align: 'right' });
  await saveFile(fname(claim ? 'Matkalasku' : 'Ajopaivakirja', c) + '.pdf', doc.output('arraybuffer'), 'application/pdf');
}
$('xLog').onclick = () => pdf('log'); $('xClaim').onclick = () => pdf('claim');

/* ---------- varmuuskopio ---------- */
function backupJson() {
  return JSON.stringify({ app: 'tyoaika', version: 2, exported_at: Date.now(), settings: data.settings, sessions: data.sessions, drives: data.drives, days: data.days }, null, 1);
}
async function doBackup() {
  const d = new Date(), name = 'tyoaika-varmuuskopio-' + ymd(d) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + '.json';
  let r;
  try { r = await deliver(name, backupJson(), 'application/json'); }
  catch (e) { toast('Varmuuskopion tallennus ei onnistunut'); return; }
  if (r === 'cancelled') { toast('Varmuuskopio peruttiin'); return; }
  meta = Object.assign({}, meta, { lastBackup: Date.now() }); await writeMeta(); showSync();
  toast('Varmuuskopio tallennettu');
}
$('bkOut').onclick = doBackup;

// Yhdistää tuodut tiedot: mitään ei poisteta, uudempi muutos voittaa.
async function mergeIn(inc) {
  const w = [];
  for (const r of mergeList(data.sessions, inc.sessions || [], 'id')) w.push(['sessions', r]);
  for (const r of mergeList(data.drives, inc.drives || [], 'id')) w.push(['drives', r]);
  for (const r of mergeList(data.days, inc.days || [], 'date')) w.push(['days', r]);
  if (inc.settings && inc.settings.v && (!data.settings || (inc.settings.updated_at || 0) > (data.settings.updated_at || 0)))
    w.push(['kv', { key: 'settings', v: inc.settings.v, updated_at: inc.settings.updated_at || Date.now() }]);
  if (!w.length) return 0;
  await store.putMany(w); // säilytetään tuotujen tietueiden omat updated_at-ajat
  for (const [s, r] of w) upsertMem(s, r);
  rebuild(); saveState.ok = true; saveState.at = Date.now(); render(); showSync();
  return w.length;
}
$('bkIn').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const inc = parseBackup(JSON.parse(await f.text()));
    const n = await mergeIn(inc);
    fillSettings(); toast(n ? 'Tuotu ' + n + ' uutta tai muuttunutta tietuetta' : 'Ei uusia tietoja, kaikki oli jo tallessa');
  } catch (err) { console.error(err); toast('Tiedosto ei ole tämän sovelluksen varmuuskopio'); }
  e.target.value = '';
};

/* ---------- käynnistys ---------- */
async function init() {
  try {
    const [ss, dr, dy, kv] = await Promise.all(store.STORES.map(s => store.getAll(s)));
    data.sessions = ss; data.drives = dr; data.days = dy;
    for (const r of kv) { if (r.key === 'settings') data.settings = r; if (r.key === 'meta') meta = r; }
    rebuild(); saveState.loaded = true;
  } catch (e) { console.error(e); saveState.dbError = e; showSync(); render(); return; }
  // Ensimmäisen version tiedot samalta laitteelta ja osoitteesta (localStorage), jos niitä on. Alkuperäistä ei poisteta.
  if (!meta.migratedLS) {
    try {
      const raw = localStorage.getItem('tyoaika-v1');
      if (raw) { const n = await mergeIn(fromV1(JSON.parse(raw))); if (n) toast('Aiemman version tiedot tuotu'); }
      meta = Object.assign({}, meta, { migratedLS: true }); await writeMeta();
    } catch (e) { console.error(e); }
  }
  try {
    if (navigator.storage?.persist) { persisted = await navigator.storage.persisted(); if (!persisted) persisted = await navigator.storage.persist(); }
  } catch (e) { }
  render(); showSync();
}
render(); showSync(); init();
setInterval(() => { if (!document.hidden && !edDate) render(); }, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); showSync(); } });

// Service worker: sovellus toimii ilman verkkoa. Uusi versio otetaan käyttöön, kun käyttäjä painaa Päivitä
// (tai viimeistään seuraavalla käynnistyksellä). Päivitys vaihtaa vain koodin, tallennetut tiedot säilyvät.
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(reg => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => { }); });
  }).catch(e => console.error(e));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) toast('Sovelluksesta on uusi versio', () => location.reload(), 'Päivitä');
  });
}
