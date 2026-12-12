// Nedlastinger: Standardheftet, Chrome-utvidelsen, Outlook-tillegget og husets egne maler.
// Egne maler er lenker (f.eks. til OneDrive) som admin legger inn; de lagres i meet_settings (settings.downloads).
import * as S from './meetstore.js';
import { $, $$, esc, toast, uid } from './ui.js';
import { popup } from './modal.js';

/** Ctrl/⌘+klikk på Nedlastinger i menyen: det samme i en popup */
export async function openPopup(c) {
  const p = popup({ title: 'Nedlastinger', sub: 'Hefter, maler og tillegg huset bruker', size: 'l', cls: 'dl-pop', body: '<div class="dl-host"></div>' });
  const host = p.body.querySelector('.dl-host');
  await show({ ...c, root: host });
  host.querySelectorAll('a[href^="#/"]').forEach((a) => a.addEventListener('click', () => p.forceClose()));
}

const ext = () => document.documentElement.dataset.hbExt;
export async function show(c) {
  await S.load(c.house.id);
  const isAdmin = c.me.superadmin || (c.me.role === 'admin' && c.me.house_id === c.house.id);
  const draw = () => {
    const own = S.settings().downloads || [];
    c.root.innerHTML = `<div class="mt dl">
      <div class="dp-head"><div><div class="eyebrow">Verktøy</div><h1 class="mt-h1">Nedlastinger</h1><p class="sub" style="margin:0">Hefter, maler og tillegg huset bruker.</p></div></div>
      <div class="dl-grid">
        ${c.meetOn ? `<section class="mt-card dl-card"><span class="dl-ic"><b>PDF</b></span><h2>Standardheftet</h2><p class="muted">De 37 standardene for fontenehus, med husets egne kommentarer. Last ned som PDF, eller skriv ut med kuttemerker.</p>
          <div class="dl-acts"><a class="btn primary or" href="#/dokumenter/standardhefte">Åpne heftet</a></div></section>` : ''}
        <section class="mt-card dl-card"><span class="dl-ic"><b>ZIP</b></span><h2>Fontenehus-utvidelsen</h2><p class="muted">Henter tall fra WinOrg til statistikken og lager innsjekklisten. For Chrome og Edge på PC. Navn forlater aldri WinOrg.</p>
          <p>${ext() ? `<span class="chip done">Installert, versjon ${esc(ext())}</span>` : '<span class="chip wip">Ikke installert i denne nettleseren</span>'}</p>
          <div class="dl-acts"><a class="btn primary or" href="download/fontenehus-utvidelse.zip" download>Last ned</a><a class="btn" href="#/hjelp">Slik installerer du</a></div></section>
        <section class="mt-card dl-card"><span class="dl-ic"><b>XML</b></span><h2>Outlook-tillegget «Legg i Kontor»</h2><p class="muted">Gjør en Teams-invitasjon om til et møte i Kontor. Admin legger det inn for alle i Microsoft 365 › Integrerte apper.</p>
          <div class="dl-acts"><a class="btn" href="outlook/manifest.xml" download>Last ned manifest</a></div></section>
      </div>
      <section class="mt-card"><div class="row"><h2 style="margin:0">Husets maler og dokumenter</h2><span class="spacer"></span>${isAdmin ? '<button class="btn" id="dl-add">+ Legg til</button>' : ''}</div>
        <div class="dl-list">${own.map((x, i) => `<div class="dl-row"><span class="dl-fic">${esc((x.url.split('?')[0].split('.').pop() || 'lenke').slice(0, 4).toUpperCase())}</span><span class="dl-main"><a href="${esc(x.url)}" target="_blank" rel="noopener"><b>${esc(x.name)}</b></a><small class="muted">${esc(x.desc || '')}</small></span>${isAdmin ? `<button class="icon dd-del" data-rm="${i}" aria-label="Fjern">×</button>` : ''}</div>`).join('') || `<p class="muted">Ingen ennå.${isAdmin ? ' Legg inn lenker til maler i OneDrive, f.eks. referatmal, brevmal eller skjemaer.' : ''}</p>`}</div>
        ${isAdmin ? `<div class="dl-add" hidden><input id="dl-n" placeholder="Navn, f.eks. Brevmal" maxlength="100"><input id="dl-d" placeholder="Kort beskrivelse (valgfritt)" maxlength="160"><input id="dl-u" type="url" placeholder="Lenke (https://…)"><button class="btn primary or" id="dl-save">Lagre</button></div>` : ''}
      </section>
    </div>`;
    const add = $('#dl-add'); if (add) add.onclick = () => { $('.dl-add').hidden = false; $('#dl-n').focus(); };
    const sv = $('#dl-save'); if (sv) sv.onclick = () => {
      const name = $('#dl-n').value.trim(), url = $('#dl-u').value.trim();
      if (!name || !/^https?:\/\//.test(url)) return toast('Skriv navn og en lenke som starter med https://');
      S.settings().downloads = [...own, { id: uid(), name, url, desc: $('#dl-d').value.trim() }]; S.saveSettings(); toast('Lagt til'); draw();
    };
    $$('[data-rm]').forEach((b) => b.onclick = () => { if (!confirm('Fjerne lenken?')) return; own.splice(+b.dataset.rm, 1); S.settings().downloads = own; S.saveSettings(); draw(); });
  };
  draw();
}
