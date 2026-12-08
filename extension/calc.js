// Ren beregningslogikk – ingen DOM, ingen navn. Brukes av sidepanelet (og testene).
(function (root) {
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  // Påskedag (gregoriansk, "anonym" algoritme)
  function easter(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, month - 1, day);
  }

  // Norske helligdager (røde dager)
  function holidays(y) {
    const e = easter(y);
    const add = (n) => { const d = new Date(e); d.setDate(d.getDate() + n); return iso(d); };
    return new Set([
      `${y}-01-01`, add(-3), add(-2), add(0), add(1), `${y}-05-01`, `${y}-05-17`,
      add(39), add(49), add(50), `${y}-12-25`, `${y}-12-26`,
    ]);
  }

  function monthEnd(ym) {
    const [y, m] = ym.split('-').map(Number);
    return iso(new Date(y, m, 0));
  }

  // Alle hverdager (man–fre) i måneden, evt. uten helligdager
  function workdays(ym, skipHolidays) {
    const [y, m] = ym.split('-').map(Number);
    const hol = holidays(y);
    const out = [];
    for (let d = new Date(y, m - 1, 1); d.getMonth() === m - 1; d.setDate(d.getDate() + 1)) {
      const wd = d.getDay();
      if (wd === 0 || wd === 6) continue;
      const k = iso(d);
      if (skipHolidays && hol.has(k)) continue;
      out.push(k);
    }
    return out;
  }

  function prevMonth(ym) {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, m - 2, 1);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  }

  // Hvor langt bakover vi må lete. 90 dager trengs bare for "aktive medlemmer".
  function windowStart(ym, need90) {
    if (!need90) return `${ym}-01`;
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, m, 0);
    d.setDate(d.getDate() - 89);
    return iso(d);
  }

  /**
   * attendance: [{date:'YYYY-MM-DD', inn, timer, akt, pid}]  (pid = anonym hash, aldri navn)
   * visits:     [{date, besok, omv, lunsj}]
   */
  function compute({ ym, attendance, visits, activities, skipHolidays }) {
    const days = workdays(ym, skipHolidays);
    const daySet = new Set(days);
    const act = new Set(activities);
    const res = { days: days.length, info: [] };

    // --- Oppmøte ---
    const att = (attendance || []).filter((r) => r.date && r.date.startsWith(ym));
    const counted = att.filter((r) => act.has(r.akt) && daySet.has(r.date));
    const perDay = {};
    const memberDays = new Set();
    let hours = 0;
    for (const r of counted) {
      (perDay[r.date] = perDay[r.date] || new Set()).add(r.pid);
      memberDays.add(r.date + '|' + r.pid);
      hours += r.timer || 0;
    }
    const skippedWeekend = att.filter((r) => act.has(r.akt) && !daySet.has(r.date)).length;
    if (skippedWeekend) res.info.push(`${skippedWeekend} registreringer på helg/helligdag er holdt utenfor.`);

    // --- Besøk / omvisning / lunsj ---
    const vByDay = {};
    let omv = 0, lunsj = 0;
    for (const r of (visits || []).filter((r) => r.date && r.date.startsWith(ym))) {
      const v = (vByDay[r.date] = vByDay[r.date] || { besok: 0, omv: 0, lunsj: 0 });
      v.besok += r.besok; v.omv += r.omv; v.lunsj += r.lunsj;
      omv += r.omv; lunsj += r.lunsj;
    }

    // --- Graf: én rad per hverdag, 0 der ingenting er registrert ---
    const chart = days.map((d) => {
      const m = perDay[d] ? perDay[d].size : 0;
      const b = vByDay[d] ? vByDay[d].besok : 0;
      return { date: d, medlemmer: m, besok: b, total: m + b, open: m > 0 };
    });
    const open = chart.filter((c) => c.open);
    const n = open.length;
    const today = iso(new Date());
    const closed = chart.filter((c) => !c.open && c.date <= today).map((c) => c.date);
    if (attendance && closed.length && closed.length < chart.length) {
      const list = closed.length <= 6 ? ': ' + closed.map(fmtShort).join(', ') : '';
      res.info.push(`${closed.length} hverdag(er) uten medlemsoppmøte – vist som 0 i grafen, ikke med i snittet${list}.`);
    }

    res.chart = chart;
    res.openDays = n;
    res.auto = {
      snitt_medlem: n ? open.reduce((s, c) => s + c.medlemmer, 0) / n : null,
      snitt_besok: n && visits ? open.reduce((s, c) => s + c.besok, 0) / n : null,
      timesnitt: memberDays.size ? hours / memberDays.size : null,
      omvisninger: visits ? omv : null,
      lunsj: visits ? lunsj : null,
    };
    if (!attendance) { res.auto.snitt_medlem = null; res.auto.timesnitt = null; }

    if (n && attendance && visits) {
      const hi = open.reduce((a, c) => (c.total > a.total ? c : a));
      const lo = open.reduce((a, c) => (c.total < a.total ? c : a));
      res.hoyest = { date: hi.date, total: hi.total };
      res.lavest = { date: lo.date, total: lo.total };
    }
    return res;
  }

  // Unike medlemmer (alle aktiviteter) siste 90 dager t.o.m. månedsslutt
  function active90(ym, attendance) {
    const from = windowStart(ym, true), to = monthEnd(ym);
    const s = new Set();
    for (const r of attendance || []) if (r.date >= from && r.date <= to) s.add(r.pid);
    return s.size;
  }

  const MND = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];
  function fmtShort(isoDate) {
    const [, m, d] = isoDate.split('-').map(Number);
    return `${d}. ${MND[m - 1]}`;
  }
  function fmtDate(isoDate) {
    const [y, m, d] = isoDate.split('-');
    return `${d}.${m}.${y}`;
  }


  const toMin = (t) => { const m = /(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
  const DAGER = ['Man', 'Tir', 'Ons', 'Tor', 'Fre'];

  /**
   * Snitt antall medlemmer på huset per ukedag og time.
   * Tilstede i en time = registreringen overlapper timen (inn < slutt && ut > start).
   * Snitt = sum over åpne dager / antall åpne dager av den ukedagen.
   */
  function heatmap({ attendance, from, to, activities, skipHolidays }) {
    const act = new Set(activities);
    const rows = (attendance || []).filter((r) => r.date >= from && r.date <= to && act.has(r.akt));
    const hol = new Set();
    for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) holidays(y).forEach((d) => hol.add(d));
    const iv = [];
    for (const r of rows) {
      const wd = new Date(r.date + 'T12:00').getDay();
      if (wd === 0 || wd === 6 || (skipHolidays && hol.has(r.date))) continue;
      const a = toMin(r.inn);
      if (a == null) continue;
      let b = toMin(r.ut);
      if (b == null || b <= a) b = a + Math.round((r.timer || 0) * 60);
      if (b <= a) b = a + 1;
      iv.push({ date: r.date, wd: wd - 1, pid: r.pid, a, b });
    }
    if (!iv.length) return null;
    const h0 = Math.max(6, Math.floor(Math.min(...iv.map((x) => x.a)) / 60));
    const h1 = Math.min(22, Math.ceil(Math.max(...iv.map((x) => x.b)) / 60));
    const hours = [];
    for (let h = h0; h < h1; h++) hours.push(h);
    // per dato: per time -> sett av pid
    const byDate = {};
    for (const x of iv) {
      const d = (byDate[x.date] = byDate[x.date] || { wd: x.wd, slots: hours.map(() => new Set()) });
      hours.forEach((h, i) => { if (x.a < (h + 1) * 60 && x.b > h * 60) d.slots[i].add(x.pid); });
    }
    const sum = DAGER.map(() => hours.map(() => 0));
    const nDays = DAGER.map(() => 0);
    for (const d of Object.values(byDate)) {
      nDays[d.wd]++;
      d.slots.forEach((set, i) => { sum[d.wd][i] += set.size; });
    }
    const grid = sum.map((row, w) => row.map((v) => (nDays[w] ? v / nDays[w] : null)));
    const totDays = nDays.reduce((a, b) => a + b, 0);
    const alle = hours.map((_, i) => sum.reduce((a, row) => a + row[i], 0) / totDays);
    let peak = { v: -1 };
    grid.forEach((row, w) => row.forEach((v, i) => { if (v != null && v > peak.v) peak = { v, dag: DAGER[w], time: hours[i] }; }));
    return { hours, days: DAGER, grid, alle, nDays, peak, from, to };
  }

  const api = { easter, holidays, workdays, prevMonth, windowStart, monthEnd, compute, active90, heatmap, fmtShort, fmtDate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Calc = api;
})(typeof window !== 'undefined' ? window : globalThis);
