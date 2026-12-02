/* AI-kok — interface. Alles draait in de browser; opslag in localStorage. */
(function () {
  'use strict';
  const D = window.KokData, E = window.KokEngine, ING = E.ING;
  const KEY = 'aikok.v1', TOUR_KEY = 'aikok.tour';
  const vandaag = E.iso(new Date());
  const dagFmt = new Intl.DateTimeFormat('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' });
  const kortFmt = new Intl.DateTimeFormat('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' });
  const pct = x => `${Math.round(x * 100)}%`;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  let uid = Date.now();
  const nieuwId = () => 'x' + (uid++).toString(36);

  // ---------- staat ----------
  let state = laad() || startdata();
  let tab = 'menu';
  let wisselOpen = null; // index van dag met open alternatievenlijst

  function startdata() {
    const s = { locId: D.LOCATIES[0].id, aannames: { ...D.AANNAMES }, loc: {} };
    for (const l of D.LOCATIES) {
      s.loc[l.id] = {
        voorraad: D.VOORRAAD[l.id].map(([ing, gram, dl]) => ({ id: nieuwId(), ing, gram, tht: E.addDays(vandaag, dl) })),
        weggooi: D.WEGGOOI[l.id].map(([w, wat, kg, euro, reden], i) => ({ id: nieuwId(), datum: E.addDays(vandaag, -w * 7 - (i % 3)), wat, kg, euro, reden })),
        menu: null, seed: 1
      };
    }
    return s;
  }
  function laad() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }
  function bewaar() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* privé-modus: geen opslag */ } }
  const LOC = () => D.LOCATIES.find(l => l.id === state.locId);
  const S = () => state.loc[state.locId];
  const ctx = () => ({ voorraad: S().voorraad, vandaag, loc: LOC(), doel: state.aannames.doelPlant });

  function standaardEters(datum) {
    const wd = E.parse(datum).getDay(), l = LOC();
    return l.bewoners - (wd === 0 || wd === 6 ? l.weekendWeg : 0);
  }

  // Zorg dat er een menu is voor de komende 7 dagen (oude dagen vallen af, nieuwe worden ingepland)
  function zorgVoorMenu(forceer) {
    const s = S();
    const oud = Object.fromEntries((s.menu || []).map(d => [d.datum, d]));
    const dagen = [...Array(7)].map((_, i) => {
      const datum = E.addDays(vandaag, i);
      return oud[datum] ? { ...oud[datum] } : { datum, recept: null, vast: false, lunch: null, eters: standaardEters(datum) };
    });
    if (forceer || dagen.some(d => !d.recept)) {
      const tijdelijkVast = dagen.map(d => d.vast || (!forceer && !!d.recept));
      const gepland = E.plan(dagen.map((d, i) => ({ ...d, vast: tijdelijkVast[i] })), ctx(), s.seed);
      s.menu = gepland.map((d, i) => ({ ...d, vast: dagen[i].vast }));
    } else s.menu = dagen;
    bewaar();
  }

  // ---------- render ----------
  function render() {
    const actief = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.k : null;
    const al = E.toewijzen(S().menu, S().voorraad, vandaag, LOC());
    renderMenu(al); renderVoorraad(al); renderBestel(al); renderBesparing(al);
    for (const t of ['menu', 'voorraad', 'bestel', 'besparing']) {
      document.getElementById('view-' + t).hidden = t !== tab;
      const b = document.getElementById('tab-' + t);
      if (t === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    }
    if (actief) { const el = document.querySelector(`[data-k="${actief}"]`); if (el) el.focus(); }
  }

  function balansHtml(dagen) {
    const b = E.weekBalans(dagen), doel = state.aannames.doelPlant;
    const af = Math.abs(b.aandeel - doel);
    const status = af <= 0.05
      ? `<span class="status ok">✓ Binnen het doel (55–65% plantaardig)</span>`
      : b.aandeel < doel
        ? `<span class="status warn">⚠ Te veel dierlijk: kies een plantaardig gerecht</span>`
        : `<span class="status soon">ℹ Meer plantaardig dan het doel</span>`;
    return `
      <div class="head"><div><h2 id="balans-titel">60/40-balans van deze week</h2>
        <p class="muted small">Gemeten op eiwit: hoeveel komt uit plantaardige en hoeveel uit dierlijke producten.</p></div>${status}</div>
      <div class="meter" role="img" aria-label="Eiwit deze week: ${pct(b.aandeel)} plantaardig, ${pct(1 - b.aandeel)} dierlijk. Doel ${pct(doel)} plantaardig.">
        <div class="meter-bar"><div class="seg-p" style="width:${b.aandeel * 100}%"></div><div class="seg-d" style="flex:1"></div></div>
        <div class="meter-target" style="left:${doel * 100}%"><span>doel ${pct(doel)}</span></div>
      </div>
      <div class="meter-legend" aria-hidden="true">
        <span><i class="dot plant"></i> Plantaardig <b>${pct(b.aandeel)}</b></span>
        <span><i class="dot dier"></i> Dierlijk <b>${pct(1 - b.aandeel)}</b></span>
      </div>`;
  }

  function renderMenu(al) {
    const dagen = S().menu, l = LOC();
    const bl = E.bestellijst(al);
    const bestel = bl.regels.reduce((s, r) => s + r.kosten, 0);
    const porties = dagen.reduce((s, d) => s + d.eters, 0);
    const urgentGebruikt = new Set(al.perDag.flatMap(pd => pd.gebruikt.filter(u => u.dl <= E.URGENT_DAGEN).map(u => u.id)));
    const ingKosten = dagen.reduce((s, d) => s + E.receptStats(d.recept).kosten * d.eters, 0);

    const kaarten = dagen.map((d, i) => {
      const r = E.BY_ID[d.recept], st = E.receptStats(d.recept);
      const urgent = [...new Map(al.perDag[i].gebruikt.filter(u => u.dl <= E.URGENT_DAGEN).map(u => [u.ing, u])).values()];
      const redenen = E.uitleg(dagen, i, al, ctx());
      const dieet = E.dieetNotities(d.recept, l, d.eters);
      const soortTxt = { plantaardig: 'Plantaardig', gemengd: 'Half-half', dierlijk: 'Dierlijk' }[st.soort];
      const dotCls = { plantaardig: 'plant', gemengd: 'gemengd', dierlijk: 'dier' }[st.soort];
      const alts = wisselOpen === i ? E.alternatieven(dagen, i, ctx()) : [];
      const datumTxt = (i === 0 ? 'Vandaag · ' : i === 1 ? 'Morgen · ' : '') + dagFmt.format(E.parse(d.datum));
      return `
      <li class="card dag${d.vast ? ' vast' : ''}" aria-labelledby="dag-${i}-t">
        <div class="dag-top">
          <p class="dag-datum">${cap(datumTxt)}</p>
          <span class="badge"><i class="dot ${dotCls}"></i>${soortTxt}</span>
        </div>
        <h3 id="dag-${i}-t">${esc(r.naam)}</h3>
        <div class="dag-meta">
          <span class="stepper" role="group" aria-label="Aantal eters op ${esc(datumTxt)}">
            <button type="button" data-act="eters" data-i="${i}" data-d="-1" data-k="em${i}" aria-label="Eén eter minder">−</button>
            <output aria-live="polite">${d.eters} eters</output>
            <button type="button" data-act="eters" data-i="${i}" data-d="1" data-k="ep${i}" aria-label="Eén eter meer">+</button>
          </span>
          <span>${E.euro(st.kosten)} p.p.</span>
          <span>${r.tijd} min</span>
        </div>
        ${urgent.length ? `<div>${urgent.map(u => `<span class="chip">♻ ${esc(ING[u.ing].naam.toLowerCase())} · ${E.thtTekst(u.dl)}</span>`).join('')}</div>` : ''}
        ${d.lunch ? `<div class="lunch"><span><b>Lunchtip:</b> ${esc(E.BY_ID[d.lunch].naam)}</span>
           <button type="button" class="btn link small" data-act="lunch-weg" data-i="${i}" aria-label="Lunchtip verwijderen">Verwijder</button></div>` : ''}
        <details>
          <summary>Waarom dit gerecht?</summary>
          <ul>${redenen.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
          ${dieet.length ? `<p class="small"><b>Dieetwensen op deze locatie</b></p><ul class="small">${dieet.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
          <p class="small"><b>Bereiding:</b> ${esc(r.bereiding)}</p>
        </details>
        <div class="dag-acties">
          <button type="button" class="btn small" data-act="wissel" data-i="${i}" data-k="w${i}" aria-expanded="${wisselOpen === i}">Ander gerecht</button>
          <button type="button" class="btn small" data-act="vast" data-i="${i}" data-k="v${i}" aria-pressed="${!!d.vast}">${d.vast ? '🔒 Vastgezet' : 'Vastzetten'}</button>
        </div>
        ${wisselOpen === i ? `<div><p class="small muted" id="alts-${i}">Beste alternatieven, met de balans van de week als je kiest:</p>
          <ul class="alts" aria-labelledby="alts-${i}">${alts.map((a, j) => `<li><button type="button" class="btn small" data-act="kies" data-i="${i}" data-r="${a.id}" data-k="a${i}-${j}">
            <span>${esc(E.BY_ID[a.id].naam)}</span><span class="muted">${pct(a.aandeel)} plant.</span></button></li>`).join('')}</ul></div>` : ''}
      </li>`;
    }).join('');

    document.getElementById('view-menu').innerHTML = `
      <div class="head">
        <div><h1 class="sr">Weekmenu</h1><h2>Weekmenu ${esc(l.naam)}</h2>
          <p class="muted">Komende 7 dagen · ${l.bewoners} bewoners · warme maaltijd</p></div>
        <div class="no-print"><button type="button" class="btn primary" data-act="nieuw" data-k="nieuw">↻ Nieuw voorstel</button>
          <p class="small muted" style="margin-top:4px">Vastgezette dagen blijven staan.</p></div>
      </div>
      <div class="card" id="balans">
        ${balansHtml(dagen)}
        <div class="kpis">
          <div class="kpi"><b>${E.euro(ingKosten / porties)}</b><span>ingrediënten per portie</span></div>
          <div class="kpi"><b>${E.euro(bl.uitVoorraad)}</b><span>uit eigen voorraad gebruikt</span></div>
          <div class="kpi"><b>${urgentGebruikt.size}</b><span>bijna-verlopen producten verwerkt</span></div>
          <div class="kpi"><b>${E.euro(bestel)}</b><span>nog te bestellen</span></div>
        </div>
      </div>
      <ol class="dagen" id="dagen">${kaarten}</ol>`;
  }

  function statusChip(dl) {
    if (dl < 0) return `<span class="status bad">⛔ ${E.thtTekst(dl)}</span>`;
    if (dl <= 1) return `<span class="status bad">⚠ ${E.thtTekst(dl)}</span>`;
    if (dl <= E.URGENT_DAGEN) return `<span class="status warn">◷ ${E.thtTekst(dl)}</span>`;
    if (dl <= 7) return `<span class="status soon">${E.thtTekst(dl)}</span>`;
    return `<span class="status ok">✓ ruim houdbaar</span>`;
  }

  function dagOpties() {
    return S().menu.map((d, i) => `<option value="${i}">${cap(kortFmt.format(E.parse(d.datum)))}</option>`).join('');
  }

  function renderVoorraad(al) {
    const s = S(), l = LOC();
    const items = s.voorraad.map(v => ({ ...v, dl: E.dagenTussen(vandaag, v.tht), gepland: al.verbruikt[v.id] || 0 }))
      .sort((a, b) => a.dl - b.dl);
    const risico = items.filter(v => v.dl <= E.URGENT_DAGEN && v.gram - v.gepland > 20);
    const tips = E.suggesties(al, l);
    const ingOpties = Object.entries(ING).sort((a, b) => a[1].naam.localeCompare(b[1].naam))
      .map(([k, i]) => `<option value="${k}">${esc(i.naam)}</option>`).join('');

    document.getElementById('view-voorraad').innerHTML = `
      <h2>Voorraad en restjes</h2>
      <p class="muted">Wat er in de koelkast en kast ligt. De AI-kok plant dit eerst in, wat het eerst vervalt gaat eerst op.</p>
      ${risico.length ? `<div class="alert" role="note"><b>${risico.length} ${risico.length === 1 ? 'product dreigt' : 'producten dreigen'} weggegooid te worden.</b>
        ${risico.map(v => esc(ING[v.ing].naam.toLowerCase())).join(', ')} ${risico.length === 1 ? 'is' : 'zijn'} nog niet (helemaal) ingepland. Bekijk de tips hieronder.</div>`
        : `<div class="card"><span class="status ok">✓ Alles wat binnen ${E.URGENT_DAGEN} dagen vervalt is ingepland.</span></div>`}
      <div class="card" id="tips">
        <h3>Slimme restjes-tips</h3>
        <p class="small muted">Gerechten die de overgebleven, bijna-verlopen producten opmaken. Ook lunch- en broodmaaltijden.</p>
        ${tips.length ? `<ul class="tips">${tips.map((t, j) => {
          const r = E.BY_ID[t.id];
          const isLunch = r.type === 'lunch';
          return `<li class="tip"><b>${esc(r.naam)}</b>
            <span class="badge" style="align-self:start">${isLunch ? 'Lunch / brood' : r.type === 'restje' ? 'Restjesmaaltijd' : 'Warme maaltijd'}</span>
            <div>${t.gebruikt.map(u => `<span class="chip">♻ ${esc(ING[u.ing].naam.toLowerCase())} · ${E.thtTekst(u.dl)}</span>`).join('')}</div>
            <div class="form-row">
              <label class="field"><span>Op welke dag?</span><select id="tipdag-${j}">${dagOpties()}</select></label>
              <button type="button" class="btn small primary" data-act="tip" data-r="${t.id}" data-j="${j}" data-k="tip${j}">${isLunch ? 'Als lunchtip' : 'Op het menu'}</button>
            </div></li>`;
        }).join('')}</ul>` : '<p>Geen tips nodig: er ligt niets meer dat binnenkort vervalt.</p>'}
      </div>
      <div class="cols">
        <div class="card">
          <h3>In voorraad (${items.length})</h3>
          <ul class="rows">${items.map(v => `
            <li class="row">
              <div class="row-main">
                <b>${esc(ING[v.ing].naam)}</b>
                <span class="small muted">${E.fmtGram(v.gram, v.ing)} ${v.gepland ? `· waarvan ${E.fmtGram(Math.min(v.gepland, v.gram), v.ing)} ingepland` : '· nog niet ingepland'}</span>
                <span>${statusChip(v.dl)}</span>
              </div>
              <div class="row-acties">
                <button type="button" class="btn small" data-act="op" data-id="${v.id}" data-k="op${v.id}" aria-label="${esc(ING[v.ing].naam)} is opgebruikt">Opgebruikt</button>
                <button type="button" class="btn small" data-act="weg" data-id="${v.id}" data-k="weg${v.id}" aria-label="${esc(ING[v.ing].naam)} weggegooid">Weggegooid</button>
              </div>
            </li>`).join('')}</ul>
        </div>
        <form class="card" id="form-voorraad">
          <h3>Product toevoegen</h3>
          <p class="small muted">Bijvoorbeeld een restje van vandaag of een levering.</p>
          <div class="form-row" style="flex-direction:column;align-items:stretch">
            <label class="field">Product<select name="ing" required>${ingOpties}</select></label>
            <label class="field">Hoeveelheid (gram of ml)<input name="gram" type="number" inputmode="numeric" min="10" step="10" value="500" required></label>
            <label class="field">Houdbaar tot (THT)<input name="tht" type="date" value="${E.addDays(vandaag, 2)}" required></label>
            <button class="btn primary" type="submit">Toevoegen</button>
          </div>
        </form>
      </div>`;
  }

  function renderBestel(al) {
    const bl = E.bestellijst(al), l = LOC();
    const tot = bl.regels.reduce((s, r) => s + r.kosten, 0);
    const cats = [...new Set(bl.regels.map(r => r.cat))];
    const brood = E.broodAdvies(S().menu, al, state.aannames);
    const eind = E.addDays(vandaag, 6);
    document.getElementById('view-bestel').innerHTML = `
      <div class="head">
        <div><h2>Bestellijst ${esc(l.naam)}</h2>
          <p class="muted">Voor het weekmenu van ${kortFmt.format(E.parse(vandaag))} t/m ${kortFmt.format(E.parse(eind))}, op basis van het aantal eters per dag, min wat er al ligt.</p></div>
        <div class="no-print" style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn ghost" data-act="kopieer" data-k="kop">Kopieer lijst</button>
          <button type="button" class="btn ghost" data-act="print" data-k="prn">Afdrukken</button>
        </div>
      </div>
      <div class="card" id="bestel-lijst">
        <div class="kpis" style="margin-top:0">
          <div class="kpi"><b>${E.euro(tot)}</b><span>te bestellen (${bl.regels.length} producten)</span></div>
          <div class="kpi"><b>${E.euro(bl.uitVoorraad)}</b><span>niet bestellen: ligt al in voorraad</span></div>
        </div>
        <table class="bestel-tabel">
          <thead><tr><th>Product</th><th class="num">Nodig</th><th>Bestellen</th><th class="num">Kosten</th></tr></thead>
          ${cats.map(c => `
            <tbody><tr><th colspan="4" scope="colgroup" style="padding-top:16px;font-size:1rem;color:var(--ink)">${esc(c)}</th></tr>
            ${bl.regels.filter(r => r.cat === c).map(r => `<tr>
              <td><b>${esc(r.naam)}</b></td>
              <td class="num" data-l="Nodig">${E.fmtGram(r.nodig, r.id)}</td>
              <td data-l="Bestel">${r.pakken} × ${esc(r.verpakNaam)}</td>
              <td class="num">${E.euro(r.kosten)}</td></tr>`).join('')}</tbody>`).join('')}
          <tfoot><tr><td colspan="3">Totaal</td><td class="num">${E.euro(tot)}</td></tr></tfoot>
        </table>
        <p class="small muted" style="margin-top:10px">Afgerond op hele verpakkingen. Basisvoorraad (olie, kruiden, bouillon) is niet meegerekend. Vegetarische en halal-porties zijn al verwerkt. In dit prototype wordt niets verstuurd.</p>
      </div>
      <div class="card" id="brood">
        <h3>Brood voor ontbijt en lunch</h3>
        <p class="small muted">Brood wordt op de locaties het vaakst weggegooid. Bestel op basis van het aantal eters.</p>
        <div class="form-row">
          <label class="field" style="max-width:220px">Sneetjes per eter per dag<input type="number" min="1" max="10" value="${state.aannames.sneetjesPerDag}" data-act="sneetjes" data-k="sneetjes"></label>
        </div>
        <p style="margin-top:10px">Deze week ${brood.sneetjes} sneetjes ≈ <b>${brood.nodig.toLocaleString('nl-NL', { maximumFractionDigits: 1 })} broden</b>.
          Nog in huis (niet ingepland): ${brood.inHuis.toLocaleString('nl-NL', { maximumFractionDigits: 1 })}.
          Advies: <b>${brood.bestellen} broden bestellen</b>, verdeeld over 3 leveringen of de helft direct invriezen.</p>
        <p class="small muted">Oud brood? De restjes-tips stellen wentelteefjes, broodpudding of tosti's voor.</p>
      </div>`;
  }

  function renderBesparing(al) {
    const s = S(), l = LOC(), a = state.aannames;
    const weken = [5, 4, 3, 2, 1, 0].map(w => {
      const e = s.weggooi.filter(x => Math.floor(E.dagenTussen(x.datum, vandaag) / 7) === w);
      return { w, kg: e.reduce((t, x) => t + x.kg, 0), euro: e.reduce((t, x) => t + x.euro, 0) };
    });
    const max = Math.max(1, ...weken.map(w => w.euro));
    const recent = weken.slice(4).reduce((t, w) => t + w.euro, 0), eerder = weken.slice(2, 4).reduce((t, w) => t + w.euro, 0);
    const recentKg = weken.slice(4).reduce((t, w) => t + w.kg, 0);
    const daling = eerder ? 1 - recent / eerder : 0;
    const redenen = {};
    for (const x of s.weggooi) redenen[x.reden] = (redenen[x.reden] || 0) + x.euro;
    const totR = Object.values(redenen).reduce((t, x) => t + x, 0) || 1;
    const bl = E.bestellijst(al);
    const porties = s.menu.reduce((t, d) => t + d.eters, 0);
    const vers = bl.regels.reduce((t, r) => t + r.kosten, 0) + bl.uitVoorraad;
    const magnetron = porties * a.prijsMagnetron;
    const wkLabel = w => w === 0 ? 'deze week' : w === 1 ? 'vorige week' : `${w} wk terug`;
    const startIdx = 5 - a.startWeekKok; // index van de eerste week met AI-kok

    document.getElementById('view-besparing').innerHTML = `
      <h2>Verspilling en besparing</h2>
      <p class="muted">Rekenvoorbeeld met verzonnen aannames. Zo laat je per locatie zien of de aanpak werkt.</p>
      <div class="kpis" style="margin-bottom:16px">
        <div class="kpi"><b>${recentKg.toLocaleString('nl-NL', { maximumFractionDigits: 1 })} kg · ${E.euro(recent)}</b><span>weggegooid in de laatste 2 weken</span></div>
        <div class="kpi"><b>${daling > 0 ? '−' : '+'}${pct(Math.abs(daling))}</b><span>t.o.v. de 2 weken daarvoor</span></div>
        <div class="kpi"><b>${E.euro(magnetron - vers)}</b><span>per week goedkoper dan magnetronmaaltijden*</span></div>
        <div class="kpi"><b>${E.euro((magnetron - vers) * 52)}</b><span>per jaar voor ${esc(l.naam)}*</span></div>
      </div>
      <div class="cols">
        <div class="card">
          <h3 id="grafiek-titel">Weggegooid per week (in euro)</h3>
          <div class="chart" role="group" aria-labelledby="grafiek-titel">
            ${weken.map((w, i) => `<div class="bar-wrap">
              <span class="bar-val" aria-hidden="true">${i === 0 || i === weken.length - 1 ? E.euro(w.euro) : ''}</span>
              <div class="bar${i < startIdx ? ' voor' : ''}" tabindex="0" style="height:${Math.max(2, w.euro / max * 100)}%" aria-label="${wkLabel(w.w)}: ${E.euro(w.euro)}, ${w.kg.toLocaleString('nl-NL', { maximumFractionDigits: 1 })} kg"></div>
              <span class="bar-tip" aria-hidden="true">${wkLabel(w.w)}: ${E.euro(w.euro)} · ${w.kg.toLocaleString('nl-NL', { maximumFractionDigits: 1 })} kg</span>
            </div>`).join('')}
            <div class="start-line" style="left:calc(${startIdx / weken.length * 100}% - 1px)"><span>start AI-kok</span></div>
          </div>
          <div class="chart-x" aria-hidden="true">${weken.map(w => `<span>${wkLabel(w.w)}</span>`).join('')}</div>
          <div class="legend-inline"><span><i class="sw" style="background:#9aa39e"></i>Vóór de AI-kok</span><span><i class="sw" style="background:var(--plant)"></i>Met de AI-kok</span></div>
          <details style="margin-top:10px"><summary class="small">Toon als tabel</summary>
            <table><thead><tr><th>Week</th><th class="num">kg</th><th class="num">euro</th></tr></thead>
            <tbody>${weken.map(w => `<tr><td>${wkLabel(w.w)}</td><td class="num">${w.kg.toLocaleString('nl-NL', { maximumFractionDigits: 1 })}</td><td class="num">${E.euro(w.euro)}</td></tr>`).join('')}</tbody></table>
          </details>
          <h3 style="margin-top:18px">Waarom weggegooid? (6 weken)</h3>
          ${Object.entries(redenen).sort((x, y) => y[1] - x[1]).map(([r, e]) => `
            <div class="hbar"><span>${esc(cap(r))}</span><div class="hbar-track"><div class="hbar-fill" style="width:${e / totR * 100}%"></div></div><span class="num">${E.euro(e)}</span></div>`).join('')}
        </div>
        <div>
          <form class="card" id="form-weggooi">
            <h3>Weggegooid registreren</h3>
            <p class="small muted">Kort bijhouden is genoeg. Ook bordresten tellen mee.</p>
            <div class="form-row" style="flex-direction:column;align-items:stretch">
              <label class="field">Wat<input name="wat" required maxlength="60" placeholder="bijv. brood, rijst, soep"></label>
              <label class="field">Gewicht in kg<input name="kg" type="number" min="0.1" step="0.1" value="0.5" required></label>
              <label class="field">Geschatte waarde in euro<input name="euro" type="number" min="0" step="0.1" value="2" required></label>
              <label class="field">Reden<select name="reden">
                <option>over datum</option><option>te veel bereid</option><option>bordrest</option><option>te veel besteld</option></select></label>
              <button class="btn primary" type="submit">Registreren</button>
            </div>
          </form>
          <div class="card">
            <h3>Aannames</h3>
            <label class="field">Prijs magnetronmaaltijd per portie (€)
              <input type="number" min="1" max="20" step="0.25" value="${a.prijsMagnetron}" data-act="magnetron" data-k="magnetron"></label>
            <p class="small" style="margin-top:10px">*Deze week ${porties} porties: magnetron ${E.euro(magnetron)} tegenover vers ${E.euro(vers)} aan ingrediënten
              (bestelling plus gebruikte voorraad). <b>Zonder de uren van de kok</b>: die moeten in een echte businesscase wel meetellen.</p>
          </div>
          <details class="card">
            <summary><b>Hoe denkt de AI-kok?</b></summary>
            <p class="small" style="margin-top:8px">Dit prototype gebruikt geen taalmodel en geen internet. Een rekenregel geeft elk mogelijk weekmenu punten:</p>
            <ul class="small">
              <li>pluspunten voor het opmaken van voorraad, het meest voor wat binnen ${E.URGENT_DAGEN} dagen vervalt en voor bereide restjes;</li>
              <li>minpunten als het eiwit verder dan een paar procent van 60% plantaardig afwijkt;</li>
              <li>minpunten voor twee dagen achter elkaar hetzelfde, voor dieetaanpassingen en voor dure gerechten.</li>
            </ul>
            <p class="small">Daarna probeert hij steeds een gerecht te vervangen of twee dagen te ruilen, zolang het menu beter wordt. Bij elk gerecht staat waarom het gekozen is. De kok beslist altijd zelf.</p>
          </details>
        </div>
      </div>`;
  }

  // ---------- acties ----------
  let toastT;
  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3200);
  }

  function setTab(t, focus) {
    tab = t; wisselOpen = null; render();
    if (focus) document.getElementById('main').focus();
    window.scrollTo({ top: 0 });
  }

  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-act], [data-tab]');
    if (!b) return;
    if (b.dataset.tab) { setTab(b.dataset.tab, true); return; }
    const s = S(), i = Number(b.dataset.i);
    switch (b.dataset.act) {
      case 'nieuw':
        s.seed = (s.seed || 1) + 1; wisselOpen = null; zorgVoorMenu(true); render();
        toast(`Nieuw voorstel: ${pct(E.weekBalans(s.menu).aandeel)} plantaardig.`); break;
      case 'eters':
        s.menu[i].eters = Math.max(1, Math.min(LOC().bewoners + 4, s.menu[i].eters + Number(b.dataset.d))); bewaar(); render(); break;
      case 'wissel': wisselOpen = wisselOpen === i ? null : i; render(); break;
      case 'kies':
        s.menu[i].recept = b.dataset.r; s.menu[i].vast = true; wisselOpen = null; bewaar(); render();
        document.querySelector(`[data-k="w${i}"]`).focus();
        toast(`${E.BY_ID[b.dataset.r].naam} staat vast op het menu.`); break;
      case 'vast': s.menu[i].vast = !s.menu[i].vast; bewaar(); render(); break;
      case 'lunch-weg': s.menu[i].lunch = null; bewaar(); render(); toast('Lunchtip verwijderd.'); break;
      case 'tip': {
        const dag = Number(document.getElementById('tipdag-' + b.dataset.j).value);
        const r = E.BY_ID[b.dataset.r];
        if (r.type === 'lunch') s.menu[dag].lunch = r.id; else { s.menu[dag].recept = r.id; s.menu[dag].vast = true; }
        bewaar(); render();
        toast(`${r.naam} ingepland op ${kortFmt.format(E.parse(s.menu[dag].datum))}.`); break;
      }
      case 'op': case 'weg': {
        const v = s.voorraad.find(x => x.id === b.dataset.id);
        s.voorraad = s.voorraad.filter(x => x.id !== b.dataset.id);
        if (b.dataset.act === 'weg') {
          s.weggooi.push({ id: nieuwId(), datum: vandaag, wat: ING[v.ing].naam, kg: Math.round(v.gram / 100) / 10, euro: Math.round(v.gram / 1000 * ING[v.ing].prijs * 100) / 100, reden: 'over datum' });
          toast(`${ING[v.ing].naam} geregistreerd als weggegooid (zie Besparing).`);
        } else toast(`${ING[v.ing].naam} afgeboekt.`);
        bewaar(); render();
        const eerste = document.querySelector('#view-voorraad .row button'); if (eerste) eerste.focus();
        break;
      }
      case 'kopieer': {
        const bl = E.bestellijst(E.toewijzen(s.menu, s.voorraad, vandaag, LOC()));
        const txt = `Bestellijst ${LOC().naam} (${vandaag})\n` + bl.regels.map(r => `- ${r.pakken} × ${r.verpakNaam} ${r.naam}`).join('\n');
        (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject())
          .then(() => toast('Bestellijst gekopieerd.'), () => toast('Kopiëren lukt niet in deze browser.'));
        break;
      }
      case 'print': window.print(); break;
      case 'tour': startTour(); break;
      case 'tour-next': tourStap(tourI + 1); break;
      case 'tour-prev': tourStap(tourI - 1); break;
      case 'tour-close': stopTour(); break;
      case 'reset':
        state = startdata(); D.LOCATIES.forEach(l => { state.locId = l.id; zorgVoorMenu(true); });
        state.locId = D.LOCATIES[0].id; bewaar(); vulLocaties(); render(); toast('Voorbeelddata hersteld.'); break;
    }
  });

  document.addEventListener('change', ev => {
    const t = ev.target;
    if (t.id === 'locatie') { state.locId = t.value; wisselOpen = null; zorgVoorMenu(false); render(); toast(`Woonlocatie ${LOC().naam}.`); }
    else if (t.dataset.act === 'sneetjes') { state.aannames.sneetjesPerDag = Math.max(1, Math.min(10, Number(t.value) || 4)); bewaar(); render(); }
    else if (t.dataset.act === 'magnetron') { state.aannames.prijsMagnetron = Math.max(1, Number(t.value) || 5); bewaar(); render(); }
  });

  document.addEventListener('submit', ev => {
    ev.preventDefault();
    const f = ev.target, s = S(), d = new FormData(f);
    if (f.id === 'form-voorraad') {
      s.voorraad.push({ id: nieuwId(), ing: d.get('ing'), gram: Number(d.get('gram')), tht: d.get('tht') });
      toast(`${ING[d.get('ing')].naam} toegevoegd. Bekijk de tips of klik op "Nieuw voorstel" bij Weekmenu.`);
    } else if (f.id === 'form-weggooi') {
      s.weggooi.push({ id: nieuwId(), datum: vandaag, wat: String(d.get('wat')).slice(0, 60), kg: Number(d.get('kg')), euro: Number(d.get('euro')), reden: d.get('reden') });
      toast('Geregistreerd. De grafiek is bijgewerkt.');
    }
    bewaar(); render();
  });

  // ---------- rondleiding ----------
  const STAPPEN = [
    { tab: 'menu', sel: '#balans', titel: '1. Weekmenu met 60/40-balans',
      tekst: 'De AI-kok stelt een menu voor 7 dagen voor. Hij maakt eerst op wat bijna over datum is en houdt het eiwit op 60% plantaardig en 40% dierlijk. Bij elk gerecht lees je onder "Waarom dit gerecht?" de redenen en de dieetwensen. Met "Ander gerecht" of "Vastzetten" blijft de kok de baas.' },
    { tab: 'voorraad', sel: '#tips', titel: '2. Restjes slim inzetten',
      tekst: 'Voer restjes en bijna-verlopen producten in. De AI-kok stelt gerechten voor die ze opmaken, ook voor brood en lunch: van restje rijst maak je nasi, van oud brood wentelteefjes. Met één klik staat het op het menu.' },
    { tab: 'bestel', sel: '#bestel-lijst', titel: '3. Bestellen op maat',
      tekst: 'De bestellijst rekent met het aantal eters per dag (bijvoorbeeld minder in het weekend) en trekt de voorraad eraf. Zo bestel je niet te veel. Onder "Besparing" zie je wat er nog wordt weggegooid en wat vers koken scheelt.' }
  ];
  let tourI = 0, tourTerug = null;
  const tourEl = document.getElementById('tour');
  function startTour() { tourTerug = document.activeElement; tourEl.hidden = false; tourStap(0); }
  function stopTour() {
    tourEl.hidden = true; localStorage.setItem(TOUR_KEY, '1');
    setTab('menu'); if (tourTerug && tourTerug.focus) tourTerug.focus();
  }
  function tourStap(n) {
    if (n >= STAPPEN.length) { stopTour(); toast('Rondleiding klaar. Via "Rondleiding" kun je hem opnieuw bekijken.'); return; }
    tourI = Math.max(0, n);
    const st = STAPPEN[tourI];
    if (tab !== st.tab) { tab = st.tab; wisselOpen = null; render(); }
    document.getElementById('tour-step').textContent = `Stap ${tourI + 1} van ${STAPPEN.length}`;
    document.getElementById('tour-title').textContent = st.titel;
    document.getElementById('tour-text').textContent = st.tekst;
    tourEl.querySelector('[data-act="tour-prev"]').disabled = tourI === 0;
    tourEl.querySelector('[data-act="tour-next"]').textContent = tourI === STAPPEN.length - 1 ? 'Klaar' : 'Volgende';
    const doel = document.querySelector(st.sel);
    const kop = document.querySelector('.top').offsetHeight;
    window.scrollTo({ top: Math.max(0, doel.getBoundingClientRect().top + window.scrollY - kop - 16) });
    requestAnimationFrame(() => plaatsTour(doel));
    tourEl.querySelector('.tour-card').focus();
  }
  function plaatsTour(doel) {
    const r = doel.getBoundingClientRect(), spot = tourEl.querySelector('.tour-spot'), kaart = tourEl.querySelector('.tour-card');
    const h = Math.min(r.height, window.innerHeight * 0.5);
    Object.assign(spot.style, { left: r.left - 6 + 'px', top: r.top - 6 + 'px', width: r.width + 12 + 'px', height: h + 12 + 'px' });
    const onder = r.top + h + 20;
    const kh = kaart.offsetHeight;
    kaart.style.left = Math.max(12, Math.min(r.left, window.innerWidth - kaart.offsetWidth - 12)) + 'px';
    kaart.style.top = (onder + kh < window.innerHeight ? onder : Math.max(12, window.innerHeight - kh - 12)) + 'px';
  }
  document.addEventListener('keydown', ev => {
    if (tourEl.hidden) return;
    if (ev.key === 'Escape') stopTour();
    if (ev.key === 'Tab') { // focus binnen de rondleiding houden
      const f = [...tourEl.querySelectorAll('button:not([disabled])')];
      const i = f.indexOf(document.activeElement);
      if (ev.shiftKey && i <= 0) { ev.preventDefault(); f[f.length - 1].focus(); }
      else if (!ev.shiftKey && i === f.length - 1) { ev.preventDefault(); f[0].focus(); }
    }
  });
  window.addEventListener('resize', () => { if (!tourEl.hidden) plaatsTour(document.querySelector(STAPPEN[tourI].sel)); });

  // ---------- start ----------
  function vulLocaties() {
    const sel = document.getElementById('locatie');
    sel.innerHTML = D.LOCATIES.map(l => `<option value="${l.id}">${esc(l.naam)} (${l.bewoners} bewoners)</option>`).join('');
    sel.value = state.locId;
  }
  vulLocaties();
  zorgVoorMenu(false);
  render();
  if (!localStorage.getItem(TOUR_KEY)) setTimeout(startTour, 400);
})();
