// Winorg Innsjekkliste: legger en knapp på Medlemmer-siden, leser alle rader i tabellen
// (blar gjennom alle sider), sorterer på etternavn og åpner en utskriftsvisning.
(function () {
  const BTN_ID = 'wi-print-btn';
  const OVERLAY_ID = 'wi-overlay';

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const clean = s => (s || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

  // ---------- Finn tabellen ----------
  function findGrid() {
    // Tabellen har id som slutter på _LIST_MEDLEMMER (f.eks. FONTENE_LIST_MEDLEMMER)
    return document.querySelector('table[id$="_LIST_MEDLEMMER"]');
  }

  function parseSummary(grid) {
    const el = document.querySelector('#' + CSS.escape(grid.id) + '_DXPagerTop .dxp-summary')
      || grid.querySelector('.dxp-summary') || document.querySelector('.dxp-summary');
    const m = el && el.textContent.match(/(\d+)\s*-\s*(\d+)\s+av\s+(\d+)/i);
    return m ? { from: +m[1], to: +m[2], total: +m[3], text: clean(el.textContent) } : null;
  }

  function pagerButton(grid, kind) { // kind: 'PBN' (neste) eller 'PBP' (forrige)
    return document.getElementById(grid.id + '_DXPagerTop_' + kind)
      || document.getElementById(grid.id + '_DXPagerBottom_' + kind);
  }
  const isDisabled = el => !el || el.classList.contains('dxp-disabledButton');

  // ---------- Les rader på gjeldende side ----------
  function readRows(grid) {
    const head = document.getElementById(grid.id + '_DXHeadersRow0');
    if (!head) throw new Error('Fant ikke kolonneoverskriftene.');
    const labels = [...head.children].map(td => clean(td.textContent).toLowerCase());
    const iFirst = labels.indexOf('fornavn');
    const iLast = labels.indexOf('etternavn');
    if (iFirst < 0 || iLast < 0) {
      throw new Error('Kolonnene «Fornavn» og «Etternavn» må være synlige i tabellen.');
    }
    const iId = labels.indexOf('id');
    const rows = [...grid.querySelectorAll('tr[id*="_DXDataRow"]')];
    return rows.map(tr => {
      const c = tr.children;
      return {
        id: iId >= 0 ? clean(c[iId] && c[iId].textContent) : '',
        first: clean(c[iFirst] && c[iFirst].textContent),
        last: clean(c[iLast] && c[iLast].textContent),
      };
    }).filter(m => m.first || m.last);
  }

  // ---------- Bla gjennom alle sider ----------
  async function clickAndWait(grid, btn) {
    const before = parseSummary(grid);
    const firstRowBefore = (grid.querySelector('tr[id*="_DXDataRow"]') || {}).textContent;
    btn.click();
    for (let i = 0; i < 150; i++) { // maks ca. 15 sekunder
      await sleep(100);
      const now = parseSummary(grid);
      const firstRow = (findGrid().querySelector('tr[id*="_DXDataRow"]') || {}).textContent;
      if ((now && before && now.text !== before.text) || (firstRow && firstRow !== firstRowBefore)) {
        await sleep(150); // la tabellen ferdigstilles
        return;
      }
    }
    throw new Error('Winorg svarte ikke da jeg skulle bla til neste side.');
  }

  async function collectAll(setStatus) {
    let grid = findGrid();
    if (!grid) throw new Error('Fant ikke medlemstabellen på denne siden.');

    let summary = parseSummary(grid);
    if (!summary) { // ingen pager: alt vises på én side
      const rows = readRows(grid);
      return { members: rows, expected: rows.length };
    }

    // Husk hvilken side brukeren sto på, og start på side 1
    let stepsBack = 0;
    while (!isDisabled(pagerButton(grid, 'PBP'))) {
      await clickAndWait(grid, pagerButton(grid, 'PBP'));
      grid = findGrid();
      if (++stepsBack > 200) break;
    }

    const all = [];
    let guard = 0;
    for (;;) {
      grid = findGrid();
      summary = parseSummary(grid);
      all.push(...readRows(grid));
      setStatus(`Leser medlemmer… ${all.length} av ${summary.total}`);
      const next = pagerButton(grid, 'PBN');
      if (isDisabled(next) || ++guard > 200) break;
      await clickAndWait(grid, next);
    }
    const expected = parseSummary(findGrid()).total;

    // Tilbake til siden brukeren sto på
    for (let i = 0; i < guard - stepsBack; i++) {
      const prev = pagerButton(findGrid(), 'PBP');
      if (isDisabled(prev)) break;
      await clickAndWait(findGrid(), prev);
    }

    // Fjern eventuelle duplikater (samme ID) i tilfelle raden flytter seg mens vi blar
    const seen = new Set();
    const unique = all.filter(m => {
      const k = m.id || (m.first + '|' + m.last);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    return { members: unique, expected };
  }

  // ---------- Grensesnitt ----------
  // Norsk rekkefølge der Æ, Ø, Å kommer sist, men «Aa» fortsatt sorteres som «Aa».
  function sortKey(s) {
    return s.toLowerCase().replace(/æ/g, '{a').replace(/ø/g, '{b').replace(/å/g, '{c')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  function sortMembers(list, by) {
    const cmp = (a, b) => { const x = sortKey(a), y = sortKey(b); return x < y ? -1 : x > y ? 1 : 0; };
    return list.slice().sort(by === 'last'
      ? (a, b) => cmp(a.last, b.last) || cmp(a.first, b.first)
      : (a, b) => cmp(a.first, b.first) || cmp(a.last, b.last));
  }

  // ---------- Lagrede lister (medarbeidere, vikar/praksis) ----------
  const DEFAULTS = {
    // tomme som standard: navnene skrives inn i utvidelsen og lagres bare i nettleseren (regel 4: ingen navn i repoet)
    staff: [],
    guests: [],
  };
  const store = () => (chrome.storage && (chrome.storage.sync || chrome.storage.local));
  function loadLists() {
    return new Promise(resolve => {
      try {
        store().get({ wiLists: DEFAULTS }, r => resolve(Object.assign({}, DEFAULTS, r && r.wiLists)));
      } catch (e) { resolve(Object.assign({}, DEFAULTS)); }
    });
  }
  function saveLists(lists) {
    return new Promise(resolve => {
      try { store().set({ wiLists: lists }, () => resolve()); } catch (e) { resolve(); }
    });
  }
  const parseLines = t => t.split('\n').map(x => x.trim()).filter(Boolean);

  const pad = n => String(n).padStart(2, '0');
  const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  // «Fredag 20.11.26»
  function dayDateText(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    if (!y) return '';
    const dt = new Date(y, m - 1, d);
    const day = dt.toLocaleDateString('nb-NO', { weekday: 'long' });
    return `${day.charAt(0).toUpperCase()}${day.slice(1)} ${pad(d)}.${pad(m)}.${String(y).slice(-2)}`;
  }

  function el(tag, props = {}, ...kids) {
    const e = document.createElement(tag);
    Object.assign(e, props);
    if (props.style) e.setAttribute('style', props.style);
    kids.forEach(k => e.append(k));
    return e;
  }

  async function openPreview(members, warning) {
    closeOverlay();
    let lists = await loadLists();
    const overlay = el('div', { id: OVERLAY_ID, style: 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;font-family:Arial,sans-serif' });
    const box = el('div', { style: 'background:#fff;border-radius:8px;width:min(900px,95vw);height:92vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 10px 40px rgba(0,0,0,.4);position:relative' });

    const bar = el('div', { style: 'display:flex;gap:14px;align-items:center;padding:10px 14px;border-bottom:1px solid #ddd;flex-wrap:wrap' });
    const dateInput = el('input', { type: 'date', value: isoDate(new Date()), style: 'padding:4px 6px' });
    const sortSel = el('select', { style: 'padding:4px' });
    sortSel.append(el('option', { value: 'first', textContent: 'Fornavn' }), el('option', { value: 'last', textContent: 'Etternavn' }));
    const extra = el('input', { type: 'checkbox' });
    const editBtn = el('button', { textContent: '✎ Rediger besøksark', style: 'border:1px solid #bbb;background:#fff;border-radius:4px;padding:7px 12px;font-size:13px;cursor:pointer' });
    const printBtn = el('button', { textContent: 'Skriv ut', style: 'margin-left:auto;background:#ee7b30;color:#fff;border:0;border-radius:4px;padding:8px 18px;font-size:14px;cursor:pointer' });
    const closeBtn = el('button', { textContent: 'Lukk', style: 'border:1px solid #bbb;background:#fff;border-radius:4px;padding:8px 14px;font-size:14px;cursor:pointer' });
    bar.append(
      el('label', { style: 'font-size:13px' }, 'Dato: ', dateInput),
      el('label', { style: 'font-size:13px' }, 'Sorter på: ', sortSel),
      el('label', { style: 'font-size:13px' }, extra, ' Ekstra besøksside'),
      editBtn, printBtn, closeBtn);
    const note = el('div', { textContent: `${members.length} medlemmer. Skriv ut tosidig (bla på langsiden): besøksside og lunsjliste er enkeltark, medlemslisten er tosidig.`, style: 'padding:6px 14px;font-size:12px;color:#555;border-bottom:1px solid #eee' });
    if (warning) box.append(el('div', { textContent: warning, style: 'background:#fff3cd;color:#664d03;padding:8px 14px;font-size:13px' }));

    const frame = el('iframe', { style: 'flex:1;border:0;background:#888', title: 'Forhåndsvisning' });
    box.append(bar, note, frame);
    overlay.append(box);
    document.body.append(overlay);

    const render = () => {
      frame.srcdoc = window.buildPrintDocument({
        members: sortMembers(members, sortSel.value),
        dateText: dayDateText(dateInput.value),
        extraVisit: extra.checked ? 1 : 0,
        staff: lists.staff, guests: lists.guests,
      });
    };
    render();
    dateInput.addEventListener('input', render);
    sortSel.addEventListener('change', render);
    extra.addEventListener('change', render);
    printBtn.addEventListener('click', () => { frame.contentWindow.focus(); frame.contentWindow.print(); });
    closeBtn.addEventListener('click', closeOverlay);
    overlay.addEventListener('click', e => { if (e.target === overlay) closeOverlay(); });
    editBtn.addEventListener('click', () => openEditor(box, lists, async next => { lists = next; await saveLists(next); render(); }));
  }

  function openEditor(box, lists, onSave) {
    const MAX = 23 - 3 - 4; // plass på besøkssiden: 23 linjer minus overskrifter minus minst 4 besøksrader
    const ta = v => el('textarea', { value: v.join('\n'), rows: 9, style: 'width:100%;box-sizing:border-box;padding:6px;font:14px Arial' });
    const staff = ta(lists.staff), guests = ta(lists.guests);
    const count = el('div', { style: 'font-size:12px;color:#555;margin:6px 0' });
    const upd = () => {
      const n = parseLines(staff.value).length + parseLines(guests.value).length;
      count.textContent = `${n} navn (maks ${MAX} for at det skal bli plass til besøkende på siden)`;
      count.style.color = n > MAX ? '#b00020' : '#555';
      save.disabled = n > MAX;
    };
    const save = el('button', { textContent: 'Lagre', style: 'background:#ee7b30;color:#fff;border:0;border-radius:4px;padding:8px 18px;font-size:14px;cursor:pointer' });
    const cancel = el('button', { textContent: 'Avbryt', style: 'border:1px solid #bbb;background:#fff;border-radius:4px;padding:8px 14px;font-size:14px;cursor:pointer' });
    const reset = el('button', { textContent: 'Tilbakestill', style: 'border:1px solid #bbb;background:#fff;border-radius:4px;padding:8px 14px;font-size:14px;cursor:pointer;margin-right:auto' });
    const panel = el('div', { style: 'position:absolute;inset:0;background:rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center' });
    const card = el('div', { style: 'background:#fff;border-radius:8px;padding:18px;width:min(560px,92%);box-shadow:0 6px 30px rgba(0,0,0,.4)' },
      el('h3', { textContent: 'Rediger besøksark', style: 'margin:0 0 4px;font:bold 17px Arial' }),
      el('div', { textContent: 'Ett navn per linje. Listene lagres i nettleseren og brukes på alle utskrifter.', style: 'font-size:12px;color:#555;margin-bottom:10px' }),
      el('div', { style: 'display:flex;gap:14px' },
        el('div', { style: 'flex:1' }, el('b', { textContent: 'Medarbeidere', style: 'font-size:13px' }), staff),
        el('div', { style: 'flex:1' }, el('b', { textContent: 'Vikar / Praksis', style: 'font-size:13px' }), guests)),
      count,
      el('div', { style: 'display:flex;gap:10px;margin-top:8px' }, reset, cancel, save));
    panel.append(card);
    box.append(panel);
    upd();
    staff.addEventListener('input', upd); guests.addEventListener('input', upd);
    reset.addEventListener('click', () => { staff.value = DEFAULTS.staff.join('\n'); guests.value = DEFAULTS.guests.join('\n'); upd(); });
    cancel.addEventListener('click', () => panel.remove());
    save.addEventListener('click', async () => {
      await onSave({ staff: parseLines(staff.value), guests: parseLines(guests.value) });
      panel.remove();
    });
  }

  function closeOverlay() {
    const o = document.getElementById(OVERLAY_ID);
    if (o) o.remove();
  }

  async function onClick(btn) {
    const label = btn.innerHTML;
    btn.disabled = true;
    const setStatus = t => { btn.textContent = t; };
    try {
      setStatus('Leser medlemmer…');
      const res = await collectAll(setStatus);
      const members = res.members;
      let warning = '';
      const expected = res.expected;
      if (expected && expected !== members.length) {
        warning = `Obs: Winorg melder ${expected} medlemmer, men jeg fant ${members.length}. Sjekk listen før utskrift.`;
      }
      await openPreview(members, warning);
    } catch (e) {
      alert('Kunne ikke lage innsjekkliste: ' + e.message);
    } finally {
      btn.disabled = false;
      btn.innerHTML = label;
    }
  }

  // Knappen legges til høyre for «Eksporter» og bruker WinOrg sin egen knappestil.
  // Finnes ikke «Eksporter» (andre skjermstørrelser/oppsett), brukes en flytende knapp nede til høyre.
  function ensureButton() {
    const grid = findGrid();
    const existing = document.getElementById(BTN_ID);
    if (!grid) { if (existing) existing.remove(); return; }
    const exportBtn = document.getElementById('wo-grid-action-excel-dropdown-' + grid.id)
      || [...document.querySelectorAll('button')].find((b) => /^\s*Eksporter\s*$/.test(b.textContent) && b.offsetParent);
    const anchor = exportBtn && (exportBtn.closest('.wos-btn-group') || exportBtn);
    if (existing && (!anchor || existing.dataset.inline === '1')) return;
    if (existing) existing.remove();
    const btn = el('button', { id: BTN_ID, type: 'button' });
    if (anchor) {
      btn.className = 'btn wos-btn btn-default ms-2';
      btn.dataset.inline = '1';
      btn.innerHTML = '<i class="fas fa-print pe-1"></i>Innsjekkliste';
      btn.style.verticalAlign = 'top';
      anchor.insertAdjacentElement('afterend', btn);
    } else {
      btn.textContent = '🖨 Skriv ut innsjekkliste';
      btn.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:2147483000;background:#ee7b30;color:#fff;border:0;border-radius:6px;padding:12px 18px;font:bold 14px Arial,sans-serif;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.35)';
      document.body.append(btn);
    }
    btn.addEventListener('click', () => onClick(btn));
  }

  // Startet fra Kontor (kalenderen): lag lista av seg selv når Medlemmer-tabellen er klar
  let autoDone = false, hintShown = false;
  async function autoFromKontor() {
    if (autoDone || !chrome.storage) return;
    const { hb_checkin_at: at } = await chrome.storage.local.get('hb_checkin_at');
    if (!at || Date.now() - at > 3 * 60e3) return;
    const btn = document.getElementById(BTN_ID);
    if (!btn) {
      if (!hintShown) {
        hintShown = true;
        const h = el('div', {}); h.textContent = 'Kontor: Gå til Medlemmer, så lages innsjekklista av seg selv.';
        h.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483000;background:#1d1d1b;color:#fff;border-radius:8px;padding:10px 16px;font:14px Arial,sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.35)';
        document.body.append(h); setTimeout(() => h.remove(), 12000);
      }
      return;
    }
    autoDone = true;
    await chrome.storage.local.remove('hb_checkin_at');
    try { await chrome.storage.local.set({ hb_members_url: location.href }); } catch (_) { /* */ }
    onClick(btn);
  }
  let savedUrl = '';
  function tick() {
    ensureButton();
    if (document.getElementById(BTN_ID) && chrome.storage && savedUrl !== location.href) { savedUrl = location.href; chrome.storage.local.set({ hb_members_url: location.href }).catch(() => {}); }
    autoFromKontor().catch(() => {});
  }
  tick();
  setInterval(tick, 1500);
})();
