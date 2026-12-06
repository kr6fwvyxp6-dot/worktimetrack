import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dur, dayInfo, createModel, withDefaults, fromV1, parseBackup, mergeList, backupDue, rateFor, hfmt } from '../calc.js';

const st = withDefaults({});
const S = (date, start, end, extra = {}) => ({ id: date + start, date, start, end, ...extra });
// 2026-12-07 on maanantai, 2026-12-05 lauantai.

test('jakson kesto', () => {
  assert.equal(dur(S('2026-12-07', '08:00', '16:00')), 480);
  assert.equal(dur(S('2026-12-07', '08:00', null)), 0);
});

test('yön yli menevä jakso lasketaan alkupäivälle', () => {
  assert.equal(dur(S('2026-12-07', '22:00', '06:00')), 480);
  const m = createModel({ sessions: [S('2026-12-07', '22:00', '06:00')] });
  assert.equal(m.info('2026-12-07').gross, 480);
  assert.equal(m.info('2026-12-08').gross, 0);
});

test('ruokatauko vähennetään, kun töitä vähintään raja', () => {
  const i = dayInfo('2026-12-07', [S('2026-12-07', '08:00', '16:00')], {}, st, 0);
  assert.equal(i.lunch, 30);
  assert.equal(i.net, 450);
  assert.equal(i.target, 450);
  assert.equal(i.diff, 0);
});

test('ruokataukoa ei vähennetä alle rajan', () => {
  const i = dayInfo('2026-12-07', [S('2026-12-07', '08:00', '11:59')], {}, st, 0);
  assert.equal(i.lunch, 0);
  assert.equal(i.net, 239);
  const j = dayInfo('2026-12-07', [S('2026-12-07', '08:00', '12:00')], {}, st, 0);
  assert.equal(j.lunch, 30);
});

test('raja 0 = tauko aina kun töitä, mutta ei enempää kuin tehty', () => {
  const s0 = withDefaults({ lunchAfter: 0 });
  assert.equal(dayInfo('2026-12-07', [S('2026-12-07', '08:00', '08:20')], {}, s0, 0).lunch, 20);
  assert.equal(dayInfo('2026-12-07', [], {}, s0, 0).lunch, 0);
});

test('tauon voi poistaa yksittäiseltä päivältä', () => {
  const i = dayInfo('2026-12-07', [S('2026-12-07', '08:00', '16:00')], { lunch: false }, st, 0);
  assert.equal(i.lunch, 0);
  assert.equal(i.diff, 30);
});

test('viikonloppuna ei tavoitetta, kaikki kertyy saldoon', () => {
  const i = dayInfo('2026-12-05', [S('2026-12-05', '10:00', '12:00')], {}, st, 0);
  assert.equal(i.target, 0);
  assert.equal(i.diff, 120);
});

test('ei tavoitetta -päivä (loma) ei vähennä saldoa', () => {
  assert.equal(dayInfo('2026-12-07', [], { off: true }, st, 0).diff, 0);
  assert.equal(dayInfo('2026-12-07', [], {}, st, 0).diff, -450);
});

test('käynnissä oleva jakso lasketaan nykyhetkeen asti', () => {
  const ts = new Date(2026, 11, 7, 8, 0).getTime();
  const i = dayInfo('2026-12-07', [S('2026-12-07', '08:00', null, { ts })], {}, st, ts + 90 * 60000);
  assert.equal(i.gross, 90);
});

test('saldo kuukauden vaihteen yli ja alkusaldo', () => {
  // 30.11.2026 ma, 1.12. ti, 2.12. ke
  const m = createModel({
    settings: { start: '2026-11-30', open: 10 },
    sessions: [S('2026-11-30', '08:00', '17:00'), S('2026-12-01', '08:00', '15:00')]
  });
  // ma: 540-30-450 = +60, ti: 420-30-450 = -60, ke: tyhjä arkipäivä = -450
  assert.equal(m.saldoUntil('2026-12-01'), 600 + 60);
  assert.equal(m.saldoUntil('2026-12-02'), 600);
  assert.equal(m.saldoUntil('2026-12-03'), 600 - 450);
});

test('ilman alkupäivää seuranta alkaa ensimmäisestä kirjauksesta', () => {
  const m = createModel({ sessions: [S('2026-12-08', '08:00', '16:30')] });
  assert.equal(m.firstDate(), '2026-12-08');
  assert.equal(m.saldoUntil('2026-12-09'), 480 - 450);
});

test('poistetut kirjaukset eivät vaikuta laskentaan', () => {
  const m = createModel({ settings: { start: '2026-12-07' }, sessions: [S('2026-12-07', '08:00', '16:00', { deleted_at: 1 })], drives: [{ id: 'a', date: '2026-12-07', km: 20, deleted_at: 1 }] });
  assert.equal(m.info('2026-12-07').gross, 0);
  assert.equal(m.drives.length, 0);
});

test('saldon muotoilu', () => {
  assert.equal(hfmt(90, true), '+1:30');
  assert.equal(hfmt(-450, true), '−7:30');
  assert.equal(hfmt(0, true), '0:00');
});

test('kilometrikorvaus vuoden mukaan', () => {
  const r = withDefaults({}).rates;
  assert.equal(rateFor('2026-05-01', r), 0.55);
  assert.equal(rateFor('2027-05-01', r), 0.58);
  assert.equal(rateFor('2030-05-01', r), 0.58);
});

test('ensimmäisen version varmuuskopion tuonti', () => {
  const v1 = {
    app: 'tyoaika', version: 1, docs: {
      settings: { u: 5, v: { km: 25, name: 'Testi' } },
      'm-2026-11': { u: 7, v: { sessions: [{ id: 's1', date: '2026-11-30', start: '08:00', end: '16:00' }], drives: [{ id: 'd1', date: '2026-11-30', time: '07:30', type: 'commute', from: 'Koti', to: 'Työ', km: '20', claim: true }], days: { '2026-11-30': { lunch: false } } } },
      'm-2026-12': { u: 0, v: { sessions: [{ id: 's2', date: '2026-12-01', start: '09:00', end: null, ts: 123 }] } },
      roska: { u: 1, v: {} }
    }
  };
  const r = parseBackup(v1);
  assert.equal(r.settings.v.km, 25);
  assert.equal(r.sessions.length, 2);
  assert.equal(r.sessions[0].updated_at, 7);
  assert.ok(r.sessions[1].updated_at > 0);
  assert.equal(r.drives[0].km, 20);
  assert.deepEqual(r.days[0], { date: '2026-11-30', lunch: false, updated_at: 7 });
  const m = createModel({ ...r, settings: r.settings.v });
  assert.equal(m.info('2026-11-30').lunch, 0);
});

test('uuden muodon varmuuskopio', () => {
  const r = parseBackup({ app: 'tyoaika', version: 2, sessions: [{ id: 'x' }], drives: [], days: [], settings: { key: 'settings', v: {} } });
  assert.equal(r.sessions.length, 1);
  assert.throws(() => parseBackup({ app: 'muu' }));
  assert.throws(() => parseBackup({ app: 'tyoaika', version: 99 }));
});

test('tuonti yhdistää: uudempi voittaa, mitään ei poisteta', () => {
  const have = [{ id: 'a', v: 1, updated_at: 10 }, { id: 'b', v: 1, updated_at: 10 }];
  const inc = [{ id: 'a', v: 2, updated_at: 5 }, { id: 'b', v: 2, updated_at: 20 }, { id: 'c', v: 1, updated_at: 1 }];
  assert.deepEqual(mergeList(have, inc).map(r => r.id), ['b', 'c']);
});

test('varmuuskopiomuistutus viikon välein', () => {
  const day = 86400000, now = 100 * day;
  assert.equal(backupDue(0, false, now), false);
  assert.equal(backupDue(0, true, now), true);
  assert.equal(backupDue(now - 6 * day, true, now), false);
  assert.equal(backupDue(now - 7 * day, true, now), true);
});

test('ruokatauko vain arkipäivinä (oletus), asetuksella myös viikonloppuna', () => {
  const sat = [S('2026-12-05', '08:00', '16:00')];
  assert.equal(dayInfo('2026-12-05', sat, {}, st, 0).lunch, 0);
  assert.equal(dayInfo('2026-12-05', sat, {}, st, 0).diff, 480);
  assert.equal(dayInfo('2026-12-05', sat, {}, withDefaults({ lunchWeekdays: false }), 0).lunch, 30);
  assert.equal(dayInfo('2026-12-07', [S('2026-12-07', '08:00', '16:00')], {}, st, 0).lunch, 30);
});

test('joustosaldo nyt sisältää tämän päivän', () => {
  // pe 4.12.: 7:00 työtä − 0:30 tauko − 7:30 tavoite = −1:00. la 5.12.: 1:15 työtä, ei tavoitetta.
  const data = { settings: { start: '2026-12-04' }, sessions: [S('2026-12-04', '08:00', '15:00'), S('2026-12-05', '09:00', '10:15')] };
  const m = createModel(data);
  const n = m.saldoNow('2026-12-05');
  assert.equal(n.base, -60);
  assert.equal(n.today, 75);
  assert.equal(n.total, 15);
});

test('arkipäivän tavoite vähennetään vasta kun päivän työt on tehty', () => {
  const ts = new Date(2026, 11, 7, 8, 0).getTime();
  const running = createModel({ settings: { start: '2026-12-07' }, sessions: [S('2026-12-07', '08:00', null, { ts })] }, () => ts + 60 * 60000);
  assert.equal(running.saldoNow('2026-12-07').total, 0);   // kesken: ei miinusta
  const none = createModel({ settings: { start: '2026-12-07' } });
  assert.equal(none.saldoNow('2026-12-07').total, 0);      // ei vielä leimattu
  const done = createModel({ settings: { start: '2026-12-07' }, sessions: [S('2026-12-07', '08:00', '15:00')] });
  assert.equal(done.saldoNow('2026-12-07').total, -60);    // päivä tehty: 6:30 − 7:30
  const over = createModel({ settings: { start: '2026-12-07' }, sessions: [S('2026-12-07', '08:00', null, { ts })] }, () => ts + 9 * 60 * 60000);
  assert.equal(over.saldoNow('2026-12-07').total, 60);     // kesken mutta yli tavoitteen: 9:00 − 0:30 − 7:30
});

test('osoitteilla ei ole oletusarvoja (työmatkat kirjataan merkinnöillä Koti ja Työpaikka)', () => {
  assert.equal(withDefaults({}).home, '');
  assert.equal(withDefaults({ home: 'Kotikatu 1' }).home, 'Kotikatu 1');
});

test('etä- ja toimistopäivien laskenta', async () => {
  const { dayMode, modeCounts } = await import('../calc.js');
  const r = S('2026-12-07', '08:00', '16:00', { mode: 'remote' });
  const o = S('2026-12-08', '08:00', '16:00', { mode: 'office' });
  assert.equal(dayMode([r]), 'remote');
  assert.equal(dayMode([r, { ...o, date: '2026-12-07' }]), 'office'); // sekapäivä = toimistopäivä
  assert.equal(dayMode([S('2026-12-07', '08:00', '16:00')]), 'office'); // merkitsemätön = toimisto
  assert.equal(dayMode([]), null);
  const m = createModel({ sessions: [r, o, S('2026-12-09', '08:00', '16:00')] });
  const infos = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'].map(d => m.info(d));
  assert.deepEqual(modeCounts(infos), { office: 2, remote: 1 });
});

test('työmatkan kellonajat toimiston aloituksesta ja lopetuksesta', async () => {
  const { commuteTimes } = await import('../calc.js');
  assert.deepEqual(commuteTimes(8 * 60, true, 30), { time: '07:30', end: '08:00' });
  assert.deepEqual(commuteTimes(16 * 60 + 15, false, 30), { time: '16:15', end: '16:45' });
  assert.deepEqual(commuteTimes(10, true, 30), { time: '00:00', end: '00:10' });     // ei edelliselle päivälle
  assert.deepEqual(commuteTimes(1430, false, 30), { time: '23:50', end: '23:59' });  // ei seuraavalle päivälle
  assert.equal(withDefaults({}).commuteMin, 30);
});

test('kilometrikorvauksen vuodet: korvausvuodet, kuluva vuosi ja lisättävä vuosi', async () => {
  const { rateYears } = await import('../calc.js');
  assert.deepEqual(rateYears({ 2026: 0.55, 2027: 0.58 }, 2026), [2026, 2027]);
  assert.deepEqual(rateYears({ 2026: 0.55, 2027: 0.58 }, 2026, 2028), [2026, 2027, 2028]);
  assert.deepEqual(rateYears({ 2026: 0.55 }, 2029), [2026, 2029]);
});
