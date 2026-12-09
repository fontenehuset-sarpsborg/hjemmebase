// Dokumenter: foreløpig standardheftet (A5, digitalt eller til trykkeri).
import * as S from './meetstore.js';
import * as B from './booklet.js';
import * as P from './meetprint.js';
import { $, $$, esc, toast } from './ui.js';

let mode = 'digital';

export async function show(ctx) {
  await S.load(ctx.house.id);
  const sub = (location.hash.split('/')[2] || '');
  if (sub !== 'standardhefte') return renderList(ctx);
  ctx.root.innerHTML = `<div class="mt">
    <a class="back" href="#/dokumenter">‹ Dokumenter</a>
    <div class="eyebrow">Dokumenter</div><h1 class="mt-h1">Standardheftet</h1>
    <p class="sub" style="margin:4px 0 0">A5-hefte med norsk på venstre side og engelsk på høyre. Lange standarder deles over flere oppslag.</p>
    <div class="bk-toolbar">
      <div class="seg" id="bk-mode"><button type="button" data-m="digital" class="${mode === 'digital' ? 'on' : ''}">Digital A5</button><button type="button" data-m="print" class="${mode === 'print' ? 'on' : ''}">Trykkeri (3 mm utfallende)</button></div>
      <button class="btn primary or" id="bk-print">Lagre som PDF / skriv ut</button>
      <span class="muted" id="bk-info">Lager heftet …</span>
    </div>
    <p class="muted" id="bk-tip"></p>
    <div class="bk-preview" id="bk-prev"></div>
  </div>`;
  let pages = [];
  const draw = async () => {
    $('#bk-info').textContent = 'Lager heftet …';
    const r = await B.buildBooklet({ houseName: ctx.houseName, logoWhite: ctx.logoWhite }, mode);
    pages = r.pages;
    $('#bk-prev').innerHTML = B.spreadsHtml(pages, true);
    const missing = S.getStandards().filter((s) => !s.text || !s.textEn).length;
    $('#bk-info').textContent = `${pages.length} sider${missing ? ` · ${missing} standarder mangler offisiell tekst` : ''}`;
    $('#bk-tip').innerHTML = mode === 'print'
      ? 'Til trykkeri: velg «Lagre som PDF» i utskriftsvinduet, sett marger til <b>Ingen</b> og slå på <b>Bakgrunnsgrafikk</b>. Sidene blir 154 × 216 mm (A5 + 3 mm utfallende), og sideantallet er delelig på 4 – det trykkerier ønsker for hefter med stifting.'
      : 'Digital utgave i A5. Velg «Lagre som PDF», marger <b>Ingen</b> og <b>Bakgrunnsgrafikk</b> på. Fint å dele på e-post eller legge på nettsiden.' + (missing ? ` <a href="#/moter/innstillinger">Legg inn offisiell tekst ›</a>` : '');
  };
  $$('#bk-mode [data-m]').forEach((b) => b.onclick = () => { mode = b.dataset.m; $$('#bk-mode [data-m]').forEach((x) => x.classList.toggle('on', x === b)); draw(); });
  $('#bk-print').onclick = () => { if (!pages.length) return; P.printHtml(`<div class="bk">${pages.join('')}</div>`, `Standardheftet ${mode === 'print' ? 'trykk' : 'digital'}`, B.pageCss(mode)); toast('Velg «Lagre som PDF» og marger «Ingen»'); };
  await draw();
}

function renderList(ctx) {
  ctx.root.innerHTML = `<div class="mt">
    <div class="eyebrow">Huset</div><h1 class="mt-h1">Dokumenter</h1>
    <div class="doc-list"><a class="doc-card" href="#/dokumenter/standardhefte"><span class="doc-ic">📖</span><div><b>Standardheftet</b><span class="muted">De 37 standardene på norsk og engelsk, som A5-hefte – digitalt eller til trykkeri.</span></div><span class="muted">›</span></a></div>
  </div>`;
}
