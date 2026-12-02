/* Cijferwijzer – interface */
(function () {
  'use strict';

  var CW = window.Cijferwijzer, F = CW.fmt;
  var data = CW.genereer();
  var signalen = CW.analyseer(data);
  var stat = signalen.statistiek;
  var LAATSTE = CW.MAANDEN[23];

  var STATUS = [
    { id: 'nieuw', label: 'Nieuw', kleur: '#c9d1ce' },
    { id: 'onderzoek', label: 'In onderzoek', kleur: '#8c74bd' },
    { id: 'verklaard', label: 'Verklaard', kleur: '#2f6b45' },
    { id: 'fout', label: 'Fout gevonden', kleur: '#9b2c25' },
    { id: 'geenactie', label: 'Geen actie nodig', kleur: '#7f8d93' }
  ];
  var CATEGORIEEN = ['Seizoen of timing', 'Eenmalige gebeurtenis', 'Echte ontwikkeling (volume of prijs)', 'Boekingsfout (periode, kostenplaats of dubbel)', 'Ontbrekende boeking', 'Anders'];
  var PRIO = { hoog: 'Hoog', midden: 'Midden', laag: 'Laag' };
  function statusLabel(id) { for (var i = 0; i < STATUS.length; i++) if (STATUS[i].id === id) return STATUS[i].label; return id; }

  /* ---------- opslag (alleen lokaal in de browser) ---------- */
  var OPSLAG = 'cijferwijzer.v1';
  function standaard() {
    var st = { duiding: {}, tourGezien: false };
    var b = signalen.filter(function (s) { return s.soort === 'budget'; })[0];
    if (b) st.duiding[b.id] = {
      status: 'verklaard', categorie: 'Echte ontwikkeling (volume of prijs)',
      toelichting: '(Voorbeeld) Sinds januari is de zorgzwaarte op twee groepen hoger; de extra inzet is afgestemd met de regiomanager. Het budget wordt bij de volgende prognose bijgesteld.',
      controles: [true, true, true, true],
      historie: [{ datum: '2026-11-18T10:12:00', status: 'onderzoek' }, { datum: '2026-11-24T15:40:00', status: 'verklaard' }]
    };
    return st;
  }
  function laad() {
    try { var r = JSON.parse(localStorage.getItem(OPSLAG)); if (r && r.duiding) return r; } catch (e) { /* geen opslag */ }
    return standaard();
  }
  var state = laad();
  function bewaar() { try { localStorage.setItem(OPSLAG, JSON.stringify(state)); } catch (e) { /* privémodus */ } }
  function duiding(id) { return state.duiding[id] || { status: 'nieuw', categorie: '', toelichting: '', controles: [], historie: [] }; }
  function isOpen(id) { var s = duiding(id).status; return s === 'nieuw' || s === 'onderzoek'; }

  /* ---------- hulpjes ---------- */
  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function smal() { return window.matchMedia('(max-width: 880px)').matches; }
  function gbNaam(gb) { return CW.GROOTBOEK[gb].naam; }
  function lcf(t) { return t.charAt(0).toLowerCase() + t.slice(1); }
  function kpNamen(s) { return s.kps.map(CW.kpNaam).join(' en '); }
  function zoek(id) { for (var i = 0; i < signalen.length; i++) if (signalen[i].id === id) return signalen[i]; }
  function reeks(id) { for (var i = 0; i < data.reeksen.length; i++) if (data.reeksen[i].id === id) return data.reeksen[i]; }
  function datumTijd(iso) { var d = new Date(iso); return d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' }) + ', ' + d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' }); }

  var huidig = null;
  var werkvlak = $('#werkvlak'), lijst = $('#signaal-lijst'), detail = $('#detail-paneel');
  $('#analyse-maand').textContent = LAATSTE.lang;

  /* ---------- filters ---------- */
  var fStatus = $('#f-status'), fKp = $('#f-kp'), fSoort = $('#f-soort');
  CW.KOSTENPLAATSEN.forEach(function (kp) { var o = document.createElement('option'); o.value = kp.code; o.textContent = kp.naam; fKp.appendChild(o); });
  [fStatus, fKp, fSoort].forEach(function (el) { el.addEventListener('change', function () { renderLijst(); }); });
  function gefilterd() {
    return signalen.filter(function (s) {
      var st = duiding(s.id).status;
      if (fStatus.value === 'open' && !isOpen(s.id)) return false;
      if (fStatus.value !== 'open' && fStatus.value !== 'alle' && st !== fStatus.value) return false;
      if (fKp.value !== 'alle' && s.kps.indexOf(fKp.value) < 0) return false;
      if (fSoort.value !== 'alle' && s.soort !== fSoort.value) return false;
      return true;
    });
  }

  /* ---------- samenvatting ---------- */
  function renderSamenvatting() {
    var open = signalen.filter(function (s) { return isOpen(s.id); });
    var hoog = open.filter(function (s) { return s.prioriteit === 'hoog'; });
    var bedrag = open.reduce(function (t, s) { return t + Math.abs(s.impact); }, 0);
    var klaar = signalen.length - open.length;
    $('#samenvatting').innerHTML =
      kpi(open.length, 'signalen open') + kpi(hoog.length, 'met hoge prioriteit') +
      kpi(F.euro(bedrag), 'betrokken bedrag (open)') + kpi(klaar + ' / ' + signalen.length, 'uitgezocht') +
      '<p class="toelichting">Gecontroleerd: ' + stat.reeksen + ' combinaties van kostenplaats en grootboekrekening en ' +
      stat.boekingen.toLocaleString('nl-NL') + ' boekingen (november 2024 t/m oktober 2026). Alleen wat opvalt, staat in de lijst.</p>';
  }
  function kpi(w, l) { return '<div class="kpi"><span class="waarde">' + esc(w) + '</span><span class="label">' + esc(l) + '</span></div>'; }

  /* ---------- lijst ---------- */
  function renderLijst() {
    var items = gefilterd();
    $('#lijst-telling').textContent = items.length + (items.length === 1 ? ' signaal' : ' signalen');
    if (!items.length) {
      lijst.innerHTML = '<li class="leeg">Geen signalen bij deze filters. Kies bijvoorbeeld status “Alle”.</li>';
      return;
    }
    lijst.innerHTML = items.map(function (s) {
      var d = duiding(s.id);
      return '<li><button type="button" class="kaart prio-' + s.prioriteit + '" data-id="' + esc(s.id) + '"' + (s.id === huidig ? ' aria-current="true"' : '') + '>' +
        '<span class="kaart-boven">' +
          '<span class="label-chip prio ' + s.prioriteit + '">Prioriteit ' + PRIO[s.prioriteit].toLowerCase() + '</span>' +
          '<span class="label-chip soort">' + esc(s.soortLabel) + '</span>' +
          '<span class="label-chip status s-' + d.status + '">' + esc(statusLabel(d.status)) + '</span>' +
        '</span>' +
        '<span class="kaart-titel">' + esc(s.titel) + '</span>' +
        '<span class="kaart-meta">' + esc(kpNamen(s)) + ' · ' + esc(s.periode) + '</span>' +
        '<span class="kaart-bedrag">' + esc(s.impactLabel) + ': <strong>' + esc(F.euroTeken(s.impact)) + '</strong></span>' +
        '</button></li>';
    }).join('');
  }
  lijst.addEventListener('click', function (e) {
    var b = e.target.closest('.kaart'); if (!b) return;
    kies(b.getAttribute('data-id'), { focus: true });
  });

  function kies(id, opt) {
    opt = opt || {};
    huidig = id;
    renderLijst();
    renderDetail();
    if (smal()) { werkvlak.classList.add('toon-detail'); window.scrollTo(0, werkvlak.offsetTop - 8); }
    if (opt.focus) { var h = $('#detail-titel'); if (h) h.focus({ preventScroll: !smal() }); }
  }
  function terugNaarLijst() {
    werkvlak.classList.remove('toon-detail');
    var k = huidig && lijst.querySelector('[data-id="' + huidig + '"]');
    if (k) { k.focus(); k.scrollIntoView({ block: 'center' }); }
  }

  /* ---------- grafiek (SVG, zonder bibliotheek) ---------- */
  function niceMax(v) {
    var exp = Math.pow(10, Math.floor(Math.log10(v / 4))), stap = v / 4 / exp;
    stap = stap <= 1 ? 1 : stap <= 2 ? 2 : stap <= 2.5 ? 2.5 : stap <= 5 ? 5 : 10;
    return { max: stap * exp * 4, stap: stap * exp };
  }
  function kortBedrag(v) {
    if (v >= 1e6) return '€ ' + F.komma(v / 1e6, 1) + ' mln';
    if (v >= 1000) return '€ ' + Math.round(v / 1000) + 'k';
    return '€ ' + Math.round(v);
  }
  function grafiek(s) {
    var rs = s.reeksIds.map(reeks), lijnen;
    if (s.soort === 'verschuiving') lijnen = rs.map(function (r, k) { return { naam: CW.kpNaam(r.kp), w: r.werkelijk, cls: k ? 'lijn-b' : 'lijn-a', kleur: k ? '#b5651d' : '#1f5f74', punten: true }; });
    else lijnen = [
      { naam: 'Budget', w: rs[0].budget, cls: 'lijn-budget', kleur: '#7f8d93' },
      { naam: 'Werkelijk', w: rs[0].werkelijk, cls: 'lijn-werkelijk', kleur: '#1f5f74', punten: true }];
    var W = 680, H = 270, ml = 62, mr = 14, mt = 14, mb = 34, n = 24;
    var alle = []; lijnen.forEach(function (l) { alle = alle.concat(l.w); });
    var schaal = niceMax(Math.max.apply(null, alle) * 1.05);
    function x(i) { return ml + i * (W - ml - mr) / (n - 1); }
    function y(v) { return mt + (H - mt - mb) * (1 - v / schaal.max); }
    var stapX = (W - ml - mr) / (n - 1);
    var band = s.maanden.length ? [Math.min.apply(null, s.maanden), Math.max.apply(null, s.maanden)] : [s.bandVan, s.bandTot];
    var out = '';
    out += '<rect class="band" x="' + (x(band[0]) - stapX / 2) + '" y="' + mt + '" width="' + ((band[1] - band[0] + 1) * stapX) + '" height="' + (H - mt - mb) + '"/>';
    for (var t = 0; t <= 4; t++) {
      var v = schaal.stap * t;
      out += '<line class="raster" x1="' + ml + '" x2="' + (W - mr) + '" y1="' + y(v) + '" y2="' + y(v) + '"/>';
      out += '<g class="as"><text x="' + (ml - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + kortBedrag(v) + '</text></g>';
    }
    for (var i = 2; i < n; i += 3) out += '<g class="as"><text x="' + x(i) + '" y="' + (H - 12) + '" text-anchor="middle">' + CW.MAANDEN[i].kort + '</text></g>';
    lijnen.forEach(function (l) {
      out += '<path class="' + l.cls + '" d="' + l.w.map(function (v, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); }).join('') + '"/>';
      if (l.punten) s.maanden.forEach(function (i) {
        out += '<circle class="punt" cx="' + x(i) + '" cy="' + y(l.w[i]) + '" r="4.5" stroke="' + l.kleur + '"/>';
      });
    });
    var titel = 'Grafiek: ' + lijnen.map(function (l) { return l.naam; }).join(' en ') + ', ' + lcf(gbNaam(s.gb)) + ', november 2024 tot en met oktober 2026';
    var desc = 'Gemarkeerde periode: ' + s.periode + '. ' + s.kern;
    var legenda = lijnen.map(function (l) {
      var dash = l.cls === 'lijn-budget' ? ' stroke-dasharray="6 5"' : l.cls === 'lijn-b' ? ' stroke-dasharray="9 3"' : '';
      return '<li><svg width="28" height="10" aria-hidden="true"><line x1="0" y1="5" x2="28" y2="5" stroke="' + l.kleur + '" stroke-width="3"' + dash + '/></svg>' + esc(l.naam) + '</li>';
    }).join('') + '<li><svg width="16" height="12" aria-hidden="true"><rect width="16" height="12" fill="#fbefd6" stroke="#e8d3a6"/></svg>Periode van het signaal</li>';

    // tabel als alternatief
    var rijen = '';
    for (var k = 11; k < n; k++) {
      rijen += '<tr' + ((k >= band[0] && k <= band[1]) ? ' class="gemarkeerd"' : '') + '><th scope="row">' + CW.MAANDEN[k].lang + '</th>' +
        lijnen.map(function (l) { return '<td class="num">' + F.euro(l.w[k]) + '</td>'; }).join('') + '</tr>';
    }
    var tabel = '<details class="tabel-toggle"><summary>Toon de cijfers als tabel</summary><div class="tabel-wrap" role="region" aria-label="Maandcijfers" tabindex="0"><table><thead><tr><th scope="col">Maand</th>' +
      lijnen.map(function (l) { return '<th scope="col" class="num">' + esc(l.naam) + '</th>'; }).join('') + '</tr></thead><tbody>' + rijen + '</tbody></table></div></details>';

    return '<figure class="grafiek"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-labelledby="g-t g-d"><title id="g-t">' + esc(titel) + '</title><desc id="g-d">' + esc(desc) + '</desc>' + out + '</svg>' +
      '<ul class="legenda">' + legenda + '</ul>' + tabel + '</figure>';
  }

  /* ---------- boekingen ---------- */
  function boekingenTabel(s) {
    var rij = data.boekingen.filter(function (b) {
      return s.kps.indexOf(b.kp) >= 0 && b.gb === s.gb && s.boekingMaanden.indexOf(b.maand) >= 0;
    }).sort(function (a, b) { return a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0; });
    var meer = s.kps.length > 1;
    var maandTekst = s.boekingMaanden.map(function (i) { return CW.MAANDEN[i].lang; }).join(' en ');
    return '<p class="hint">' + rij.length + ' boekingen op ' + esc(lcf(gbNaam(s.gb))) + ' in ' + esc(maandTekst) + '. Boekingen die het signaal raken, zijn gemarkeerd.</p>' +
      '<div class="tabel-wrap" role="region" aria-label="Boekingen" tabindex="0"><table><thead><tr><th scope="col">Datum</th>' + (meer ? '<th scope="col">Kostenplaats</th>' : '') +
      '<th scope="col">Relatie</th><th scope="col">Omschrijving</th><th scope="col">Stuk</th><th scope="col" class="num">Bedrag</th></tr></thead><tbody>' +
      rij.map(function (b) {
        var markeer = s.boekingIds.indexOf(b.id) >= 0;
        return '<tr' + (markeer ? ' class="gemarkeerd"' : '') + '><td>' + esc(F.datum(b.datum)) + '</td>' + (meer ? '<td>' + esc(CW.kpNaam(b.kp)) + '</td>' : '') +
          '<td>' + esc(b.relatie) + '</td><td>' + esc(b.omschrijving) + (b.soort === 'Memoriaal' ? ' <em>(memoriaal)</em>' : '') + (markeer ? '<span class="tag">Let op</span>' : '') + '</td>' +
          '<td>' + esc(b.factuurnr) + '</td><td class="num">' + esc(F.euro2(b.bedrag)) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  /* ---------- detail ---------- */
  function renderDetail() {
    var s = huidig && zoek(huidig);
    if (!s) {
      detail.innerHTML = '<div class="detail-leeg"><h2>Kies een signaal</h2><p>Kies links een signaal om te zien waarom het opvalt en wat u kunt nagaan.</p></div>';
      return;
    }
    var d = duiding(s.id);
    detail.innerHTML =
      '<button type="button" class="btn klein terug" id="btn-terug">← Terug naar alle signalen</button>' +
      '<div class="detail-kop">' +
        '<span class="label-chip prio ' + s.prioriteit + '">Prioriteit ' + PRIO[s.prioriteit].toLowerCase() + '</span> ' +
        '<span class="label-chip soort">' + esc(s.soortLabel) + '</span> ' +
        '<span class="label-chip status s-' + d.status + '" id="detail-status">' + esc(statusLabel(d.status)) + '</span>' +
        '<h2 id="detail-titel" tabindex="-1">' + esc(s.titel) + '</h2>' +
        '<p class="meta">' + esc(kpNamen(s)) + ' · ' + esc(gbNaam(s.gb)) + ' · ' + esc(s.periode) + '</p>' +
      '</div>' +
      '<p class="kern">' + esc(s.kern) + '</p>' +
      '<dl class="feiten">' +
        '<div><dt>' + esc(s.impactLabel) + '</dt><dd>' + esc(F.euroTeken(s.impact)) + '</dd></div>' +
        '<div><dt>Signaalsterkte</dt><dd>' + esc(s.sterkte) + '</dd></div>' +
        '<div><dt>Soort post</dt><dd>' + (CW.GROOTBOEK[s.gb].soort === 'kosten' ? 'Kosten' : 'Opbrengsten') + '</dd></div>' +
      '</dl>' +
      '<div class="detail-acties">' + (spraak ? '<button type="button" class="btn klein" id="btn-lees-signaal" aria-pressed="false">Lees dit signaal voor</button>' : '') + '</div>' +
      grafiek(s) +
      '<section class="blok" id="detail-waarom" aria-labelledby="h-waarom">' +
        '<h3 id="h-waarom">Waarom valt dit op?</h3>' +
        '<ul class="bewijs">' + s.bewijs.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '</ul>' +
        '<p class="sterkte"><strong>Signaalsterkte: ' + esc(s.sterkte) + '</strong> – ' + esc(s.sterkteUitleg) + '. Dit zegt hoe duidelijk het patroon is, niet óf er iets fout is.</p>' +
        '<h3 id="h-controles" style="margin-top:1rem">Wat kunt u nagaan?</h3>' +
        '<ul class="checklist" aria-labelledby="h-controles">' + s.controles.map(function (c, k) {
          return '<li><label><input type="checkbox" data-controle="' + k + '"' + (d.controles[k] ? ' checked' : '') + '><span>' + esc(c) + '</span></label></li>';
        }).join('') + '</ul>' +
      '</section>' +
      '<section class="blok" aria-labelledby="h-boekingen"><h3 id="h-boekingen">Onderliggende boekingen</h3>' + boekingenTabel(s) + '</section>' +
      '<section class="blok" aria-label="Mogelijke verklaringen">' +
        '<details class="hypothesen"><summary>Mogelijke verklaringen bekijken (niet getoetst)</summary>' +
        '<p class="hint">De Cijferwijzer stelt geen oorzaak vast. Deze lijst is alleen een geheugensteun voor uw eigen onderzoek.</p>' +
        '<ul>' + s.hypothesen.map(function (h) { return '<li>' + esc(h) + '</li>'; }).join('') + '</ul></details>' +
      '</section>' +
      '<section class="blok duiding" id="duiding-sectie" aria-labelledby="h-duiding">' +
        '<h3 id="h-duiding">Uw duiding</h3>' +
        '<p class="hint">Leg vast wat u heeft gevonden. Zo blijft zichtbaar wat is uitgezocht en welke fouten eerder zijn ontdekt.</p>' +
        '<form id="duiding-form" novalidate>' +
          '<fieldset><legend>Status</legend><div class="keuzes">' + STATUS.map(function (st) {
            return '<label><input type="radio" name="status" value="' + st.id + '"' + (d.status === st.id ? ' checked' : '') + '>' + esc(st.label) + '</label>';
          }).join('') + '</div></fieldset>' +
          '<div class="veld"><label for="d-cat">Soort verklaring</label><select id="d-cat"><option value="">– nog niet bekend –</option>' +
            CATEGORIEEN.map(function (c) { return '<option' + (d.categorie === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></div>' +
          '<div class="veld"><label for="d-toel">Toelichting</label><textarea id="d-toel" aria-describedby="d-toel-hint" placeholder="Wat heeft u gevonden? Bij wie nagevraagd? Is er gecorrigeerd?">' + esc(d.toelichting) + '</textarea>' +
          '<span id="d-toel-hint" class="hint" style="font-size:.85rem;color:var(--zacht)">Verplicht bij Verklaard, Fout gevonden en Geen actie nodig.</span></div>' +
          '<button type="submit" class="btn primair">Duiding opslaan</button>' +
          '<p class="melding" id="d-melding" role="status" aria-live="polite"></p>' +
        '</form>' +
        (d.historie.length ? '<ol class="historie" aria-label="Geschiedenis">' + d.historie.map(function (h) { return '<li>' + esc(datumTijd(h.datum)) + ': ' + esc(statusLabel(h.status)) + '</li>'; }).join('') + '</ol>' : '') +
      '</section>';

    $('#btn-terug').addEventListener('click', terugNaarLijst);
    var lees = $('#btn-lees-signaal');
    if (lees) lees.addEventListener('click', function () {
      spreek(s.titel + '. ' + s.kern + ' Waarom valt dit op? ' + s.bewijs.join(' ') + ' Wat kunt u nagaan? ' + s.controles.join(' '), lees);
    });
    detail.querySelectorAll('[data-controle]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var dd = kopieDuiding(s.id);
        dd.controles[+cb.getAttribute('data-controle')] = cb.checked;
        state.duiding[s.id] = dd; bewaar();
      });
    });
    $('#duiding-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var dd = kopieDuiding(s.id);
      var nieuw = (detail.querySelector('input[name="status"]:checked') || {}).value || 'nieuw';
      var toel = $('#d-toel').value.trim(), m = $('#d-melding');
      if (['verklaard', 'fout', 'geenactie'].indexOf(nieuw) >= 0 && !toel) {
        m.className = 'melding fout';
        m.textContent = 'Vul een korte toelichting in, zodat collega’s later kunnen zien waarom dit is afgesloten.';
        $('#d-toel').setAttribute('aria-invalid', 'true');
        $('#d-toel').focus();
        return;
      }
      $('#d-toel').removeAttribute('aria-invalid');
      if (nieuw !== dd.status) dd.historie.push({ datum: new Date().toISOString(), status: nieuw });
      dd.status = nieuw; dd.categorie = $('#d-cat').value; dd.toelichting = toel;
      state.duiding[s.id] = dd; bewaar();
      renderSamenvatting(); renderLijst(); renderVoortgang();
      var chip = $('#detail-status'); chip.className = 'label-chip status s-' + nieuw; chip.textContent = statusLabel(nieuw);
      m.className = 'melding ok';
      m.textContent = 'Opgeslagen: ' + statusLabel(nieuw) + '.' + (isOpen(s.id) ? '' : ' Dit signaal staat nu niet meer bij “Open”.');
    });
  }
  function kopieDuiding(id) {
    var d = duiding(id);
    return { status: d.status, categorie: d.categorie, toelichting: d.toelichting, controles: d.controles.slice(), historie: d.historie.slice() };
  }

  /* ---------- voortgang ---------- */
  function renderVoortgang() {
    var tel = {}; STATUS.forEach(function (s) { tel[s.id] = 0; });
    signalen.forEach(function (s) { tel[duiding(s.id).status]++; });
    var fouten = signalen.filter(function (s) { return duiding(s.id).status === 'fout'; });
    var foutBedrag = fouten.reduce(function (t, s) { return t + Math.abs(s.impact); }, 0);
    var totaal = signalen.length;
    $('#view-voortgang').innerHTML =
      '<h1 class="paginatitel">Voortgang ' + esc(LAATSTE.lang) + '</h1>' +
      '<div class="paneel"><h2>Stand van het onderzoek</h2>' +
        '<div class="balk" role="img" aria-label="' + STATUS.map(function (s) { return tel[s.id] + ' ' + s.label.toLowerCase(); }).join(', ') + '">' +
          STATUS.map(function (s) { return tel[s.id] ? '<span style="width:' + (tel[s.id] / totaal * 100) + '%;background:' + s.kleur + '"></span>' : ''; }).join('') + '</div>' +
        '<div class="samenvatting">' + STATUS.map(function (s) { return kpi(tel[s.id], s.label); }).join('') + '</div>' +
        '<p>' + (fouten.length ? 'Gevonden fouten: <strong>' + fouten.length + '</strong>, samen <strong>' + F.euro(foutBedrag) + '</strong>. Die zijn nu ontdekt vóór de jaarafsluiting.' : 'Nog geen fouten vastgelegd.') + '</p>' +
      '</div>' +
      '<div class="paneel"><h2>Alle signalen en duidingen</h2>' +
        '<div class="tabel-wrap" role="region" aria-label="Overzicht duidingen" tabindex="0"><table><thead><tr><th scope="col">Signaal</th><th scope="col">Prioriteit</th><th scope="col">Status</th><th scope="col">Soort verklaring</th><th scope="col">Toelichting</th></tr></thead><tbody>' +
        signalen.map(function (s) {
          var d = duiding(s.id);
          return '<tr><td><button type="button" class="linkknop" data-open="' + esc(s.id) + '">' + esc(s.titel) + '</button><br><span style="color:var(--zacht);font-size:.85rem">' + esc(s.periode) + '</span></td>' +
            '<td>' + PRIO[s.prioriteit] + '</td><td><span class="label-chip status s-' + d.status + '">' + esc(statusLabel(d.status)) + '</span></td>' +
            '<td>' + esc(d.categorie || '–') + '</td><td>' + esc(d.toelichting || '–') + '</td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<div class="knoppenrij"><button type="button" class="btn" id="btn-export">Exporteer als CSV</button>' +
        '<button type="button" class="btn ghost" id="btn-reset">Demo terugzetten</button></div>' +
        '<p class="melding" id="reset-melding" role="status" aria-live="polite"></p>' +
      '</div>';
    $('#view-voortgang').querySelectorAll('[data-open]').forEach(function (b) {
      b.addEventListener('click', function () {
        fStatus.value = 'alle'; fKp.value = 'alle'; fSoort.value = 'alle';
        toonTab('signalen'); kies(b.getAttribute('data-open'), { focus: true });
      });
    });
    $('#btn-export').addEventListener('click', exporteer);
    $('#btn-reset').addEventListener('click', function () {
      state = standaard(); state.tourGezien = true; bewaar();
      renderAlles();
      $('#reset-melding').className = 'melding ok';
      $('#reset-melding').textContent = 'De demo is teruggezet naar de beginstand.';
    });
  }
  function exporteer() {
    var kop = ['Signaal', 'Soort', 'Prioriteit', 'Kostenplaats', 'Grootboek', 'Periode', 'Bedrag', 'Status', 'Soort verklaring', 'Toelichting'];
    var rijen = signalen.map(function (s) {
      var d = duiding(s.id);
      return [s.titel, s.soortLabel, PRIO[s.prioriteit], kpNamen(s), gbNaam(s.gb), s.periode, Math.round(s.impact), statusLabel(d.status), d.categorie, d.toelichting];
    });
    var csv = [kop].concat(rijen).map(function (r) { return r.map(function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; }).join(';'); }).join('\r\n');
    var blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'cijferwijzer-duidingen-' + LAATSTE.y + '-' + (LAATSTE.c + 1) + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  /* ---------- uitleg ---------- */
  function renderOver() {
    var D = CW.DREMPELS;
    $('#view-over').innerHTML =
      '<h1 class="paginatitel">Hoe werkt de Cijferwijzer?</h1>' +
      '<div class="paneel uitleg"><h2>Uitgangspunt: wijzen, niet verklaren</h2>' +
        '<p>De Cijferwijzer bekijkt elke maand alle cijfers en wijst aan <strong>waar</strong> nader onderzoek nodig is. Hij zegt niet wat de oorzaak is. ' +
        'Per signaal ziet u de feiten, hoe sterk het patroon is en wat u kunt nagaan. Mogelijke verklaringen staan apart en ingeklapt, zodat ze uw eigen onderzoek niet sturen.</p>' +
        '<p>U legt zelf de duiding vast: verklaard, fout gevonden of geen actie nodig. Zo ontstaat per maand een overzicht van wat er is uitgezocht.</p></div>' +
      '<div class="paneel uitleg"><h2>Wat wordt gecontroleerd?</h2><dl>' +
        '<dt>Uitschieter</dt><dd>Een maand wijkt sterk af van wat je op basis van de zes maanden ervoor zou verwachten. Seizoenspatronen uit het budget, zoals hogere energiekosten in de winter, worden meegenomen. Drempel: minstens ' + F.komma(D.uitschieterZ, 1) + '× de normale schommeling, ' + Math.round(D.uitschieterRel * 100) + '% en ' + F.euro(D.uitschieterEuro) + '.</dd>' +
        '<dt>Trend</dt><dd>Zes maanden op rij dezelfde richting ten opzichte van het budget, met een regelmatige lijn (R² ≥ ' + F.komma(D.trendR2, 2) + ').</dd>' +
        '<dt>Verschuiving</dt><dd>Twee kostenplaatsen met tegengestelde afwijkingen van bijna hetzelfde bedrag in dezelfde maand. Op het totaal valt dat niet op.</dd>' +
        '<dt>Mogelijk dubbel</dt><dd>Zelfde leverancier en bedrag binnen ' + D.dubbelDagen + ' dagen; factuurnummers worden vergeleken zonder streepjes en spaties.</dd>' +
        '<dt>Handmatige boeking</dt><dd>Memoriaalboekingen van ' + F.euro(D.rondMin) + ' of meer met een rond bedrag.</dd>' +
        '<dt>Budgetafwijking</dt><dd>Dit jaar structureel ' + Math.round(D.budgetRel * 100) + '% of meer naast budget (minstens ' + F.euro(D.budgetEuro) + '), zonder losse piek.</dd>' +
      '</dl>' +
      '<p>In deze analyse: ' + stat.toetsen + ' toetsen op ' + stat.reeksen + ' reeksen en ' + stat.boekingen.toLocaleString('nl-NL') + ' boekingen, met ' + signalen.length + ' signalen als resultaat.</p></div>' +
      '<div class="paneel uitleg"><h2>Prioriteit en signaalsterkte</h2><ul>' +
        '<li><strong>Prioriteit</strong> volgt uit het bedrag en het soort risico. Mogelijk dubbele en handmatige boekingen krijgen altijd hoge prioriteit.</li>' +
        '<li><strong>Signaalsterkte</strong> zegt hoe duidelijk het patroon is. Een sterk signaal kan een goede verklaring hebben; het zegt niets over schuld of fouten.</li></ul></div>' +
      '<div class="paneel uitleg"><h2>Over dit prototype</h2><ul>' +
        '<li>Alle cijfers, namen, leveranciers en boekingen zijn verzonnen. Zorggroep Lindehof bestaat niet.</li>' +
        '<li>De analyse is regelgebaseerde statistiek in uw browser. Er wordt geen taalmodel of externe dienst gebruikt; er gaat niets het internet op.</li>' +
        '<li>Uw duidingen worden alleen in deze browser bewaard (lokale opslag).</li>' +
        '<li>Voorlezen gebruikt de spraakfunctie van uw eigen browser.</li></ul></div>';
  }

  /* ---------- voorlezen ---------- */
  var spraak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  var actieveKnop = null;
  function zetKnop(k, aan) { if (k) k.setAttribute('aria-pressed', aan ? 'true' : 'false'); }
  function spreekbaar(t) { return t.replace(/−/g, 'min ').replace(/\+€/g, 'plus €').replace(/R²/g, 'R-kwadraat').replace(/t\/m/g, 'tot en met').replace(/±/g, 'plus of min '); }
  function spreek(tekst, knop) {
    if (!spraak) return;
    var was = actieveKnop;
    if (speechSynthesis.speaking || speechSynthesis.pending) { speechSynthesis.cancel(); zetKnop(was, false); actieveKnop = null; if (was === knop) return; }
    var u = new SpeechSynthesisUtterance(spreekbaar(tekst));
    u.lang = 'nl-NL'; u.rate = 0.95;
    var stem = speechSynthesis.getVoices().filter(function (v) { return /^nl/i.test(v.lang); })[0];
    if (stem) u.voice = stem;
    u.onend = u.onerror = function () { if (actieveKnop === knop) { zetKnop(knop, false); actieveKnop = null; } };
    actieveKnop = knop; zetKnop(knop, true);
    speechSynthesis.speak(u);
  }
  function samenvattingTekst() {
    var open = signalen.filter(function (s) { return isOpen(s.id); });
    var hoog = open.filter(function (s) { return s.prioriteit === 'hoog'; }).length;
    var t = 'Maandanalyse ' + LAATSTE.lang + '. Er staan ' + open.length + ' signalen open, waarvan ' + hoog + ' met hoge prioriteit. ';
    open.slice(0, 3).forEach(function (s, k) { t += (k === 0 ? 'Eerst: ' : k === 1 ? 'Daarna: ' : 'En: ') + s.titel + '. '; });
    return t + 'Open een signaal om te zien waarom het opvalt.';
  }
  var btnVoorlezen = $('#btn-voorlezen');
  if (!spraak) btnVoorlezen.hidden = true;
  else btnVoorlezen.addEventListener('click', function () { spreek(samenvattingTekst(), btnVoorlezen); });

  /* ---------- tabs ---------- */
  var TABS = ['signalen', 'voortgang', 'over'];
  function toonTab(naam) {
    TABS.forEach(function (t) {
      var tab = $('#tab-' + t), view = $('#view-' + t), aan = t === naam;
      tab.setAttribute('aria-selected', aan ? 'true' : 'false');
      tab.tabIndex = aan ? 0 : -1;
      view.hidden = !aan;
    });
  }
  TABS.forEach(function (t, k) {
    var tab = $('#tab-' + t);
    tab.addEventListener('click', function () { toonTab(t); });
    tab.addEventListener('keydown', function (e) {
      var nieuw = null;
      if (e.key === 'ArrowRight') nieuw = TABS[(k + 1) % TABS.length];
      if (e.key === 'ArrowLeft') nieuw = TABS[(k + TABS.length - 1) % TABS.length];
      if (e.key === 'Home') nieuw = TABS[0];
      if (e.key === 'End') nieuw = TABS[TABS.length - 1];
      if (nieuw) { e.preventDefault(); toonTab(nieuw); $('#tab-' + nieuw).focus(); }
    });
  });

  /* ---------- rondleiding ---------- */
  var TOUR = [
    {
      doel: '#lijst-paneel',
      titel: 'Signalen: waar moet u naar kijken?',
      tekst: 'De Cijferwijzer controleert elke maand alle kostenplaatsen, grootboekrekeningen en boekingen. Hier staat alleen wat opvalt: trends, uitschieters, verschuivingen, mogelijk dubbele en handmatige boekingen. Het belangrijkste staat bovenaan. Met “Voorlezen” bovenin hoort u de samenvatting.',
      voor: function () { toonTab('signalen'); werkvlak.classList.remove('toon-detail'); }
    },
    {
      doel: '#detail-waarom',
      titel: 'Onderbouwing: waarom valt het op?',
      tekst: 'Per signaal ziet u de grafiek, de feiten en een lijst met wat u kunt nagaan. De Cijferwijzer wijst aan, maar oordeelt niet over de oorzaak. Mogelijke verklaringen staan apart en ingeklapt, zodat ze uw onderzoek niet sturen.',
      voor: function () {
        toonTab('signalen');
        if (!huidig || !$('#detail-waarom')) {
          var eerste = gefilterd()[0] || signalen[0];
          kies(eerste.id);
        }
        if (smal()) werkvlak.classList.add('toon-detail');
      }
    },
    {
      doel: '#duiding-sectie',
      titel: 'Duiden en vastleggen',
      tekst: 'Na uw onderzoek legt u vast wat u vond: verklaard, fout gevonden of geen actie nodig, met een korte toelichting. Onder “Voortgang” ziet u wat er is uitgezocht en welke fouten zo eerder zijn ontdekt.',
      voor: function () { toonTab('signalen'); if (!$('#duiding-sectie')) kies((gefilterd()[0] || signalen[0]).id); if (smal()) werkvlak.classList.add('toon-detail'); }
    }
  ];
  var tourStap = 0, tourEl = null, tourTerug = null;
  function bouwTour() {
    tourEl = document.createElement('div');
    tourEl.hidden = true;
    tourEl.innerHTML =
      '<div class="tour-blokker"></div><div class="tour-dim" data-d="t"></div><div class="tour-dim" data-d="b"></div><div class="tour-dim" data-d="l"></div><div class="tour-dim" data-d="r"></div><div class="tour-spot" aria-hidden="true"></div>' +
      '<div class="tour-kaart" role="dialog" aria-modal="true" aria-labelledby="tour-titel" aria-describedby="tour-tekst">' +
        '<p class="tour-stap" id="tour-stap"></p><div class="tour-punten" aria-hidden="true"></div>' +
        '<h2 id="tour-titel" tabindex="-1"></h2><p id="tour-tekst"></p>' +
        '<div class="tour-knoppen"><button type="button" class="btn ghost klein" data-t="sluit">Sluiten</button>' +
        '<span><button type="button" class="btn klein" data-t="vorige">Vorige</button><button type="button" class="btn primair klein" data-t="volgende">Volgende</button></span></div>' +
      '</div>';
    document.body.appendChild(tourEl);
    tourEl.addEventListener('click', function (e) {
      var t = e.target.closest('[data-t]'); if (!t) return;
      var a = t.getAttribute('data-t');
      if (a === 'sluit') sluitTour();
      if (a === 'vorige' && tourStap > 0) toonStap(tourStap - 1);
      if (a === 'volgende') { if (tourStap < TOUR.length - 1) toonStap(tourStap + 1); else sluitTour(); }
    });
    tourEl.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); sluitTour(); return; }
      if (e.key === 'Tab') {
        var f = tourEl.querySelectorAll('button:not([disabled])'), eerste = f[0], laatste = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === eerste || document.activeElement.id === 'tour-titel')) { e.preventDefault(); laatste.focus(); }
        else if (!e.shiftKey && document.activeElement === laatste) { e.preventDefault(); eerste.focus(); }
      }
    });
    window.addEventListener('resize', plaatsTour);
    window.addEventListener('scroll', plaatsTour, { passive: true });
  }
  function startTour() {
    if (!tourEl) bouwTour();
    tourTerug = document.activeElement;
    tourEl.hidden = false;
    toonStap(0);
  }
  function toonStap(n) {
    tourStap = n;
    var st = TOUR[n];
    st.voor();
    $('#tour-stap').textContent = 'Rondleiding · stap ' + (n + 1) + ' van ' + TOUR.length;
    tourEl.querySelector('.tour-punten').innerHTML = TOUR.map(function (_, k) { return '<span' + (k === n ? ' class="actief"' : '') + '></span>'; }).join('');
    $('#tour-titel').textContent = st.titel;
    $('#tour-tekst').textContent = st.tekst;
    var vorige = tourEl.querySelector('[data-t="vorige"]'), volgende = tourEl.querySelector('[data-t="volgende"]');
    vorige.disabled = n === 0;
    volgende.textContent = n === TOUR.length - 1 ? 'Klaar' : 'Volgende';
    var doel = $(st.doel);
    if (doel) doel.scrollIntoView({ block: smal() ? 'start' : 'center' });
    plaatsTour();
    $('#tour-titel').focus({ preventScroll: true });
  }
  function plaatsTour() {
    if (!tourEl || tourEl.hidden) return;
    var doel = $(TOUR[tourStap].doel); if (!doel) return;
    var r = doel.getBoundingClientRect(), p = 8, vh = window.innerHeight, vw = window.innerWidth;
    var spot = tourEl.querySelector('.tour-spot'), kaart = tourEl.querySelector('.tour-kaart');
    var top = Math.max(4, r.top - p), bodem = Math.min(vh - 4, r.bottom + p);
    spot.style.left = Math.max(4, r.left - p) + 'px';
    spot.style.top = top + 'px';
    spot.style.width = (Math.min(vw - 4, r.right + p) - Math.max(4, r.left - p)) + 'px';
    spot.style.height = Math.max(0, bodem - top) + 'px';
    var L = Math.max(4, r.left - p), R = Math.min(vw - 4, r.right + p);
    function zet(k, x, y, w, h) { var d = tourEl.querySelector('[data-d="' + k + '"]'); d.style.left = x + 'px'; d.style.top = y + 'px'; d.style.width = Math.max(0, w) + 'px'; d.style.height = Math.max(0, h) + 'px'; }
    zet('t', 0, 0, vw, top); zet('b', 0, bodem, vw, vh - bodem); zet('l', 0, top, L, bodem - top); zet('r', R, top, vw - R, bodem - top);
    if (smal()) { kaart.style.left = ''; kaart.style.top = ''; return; }
    var kw = kaart.offsetWidth, kh = kaart.offsetHeight, l, t;
    if (r.right + kw + 28 < vw) { l = r.right + 20; t = Math.min(Math.max(12, r.top), vh - kh - 12); }
    else if (r.left - kw - 28 > 0) { l = r.left - kw - 20; t = Math.min(Math.max(12, r.top), vh - kh - 12); }
    else if (bodem + kh + 20 < vh) { l = Math.min(Math.max(12, r.left), vw - kw - 12); t = bodem + 12; }
    else if (top - kh - 20 > 0) { l = Math.min(Math.max(12, r.left), vw - kw - 12); t = top - kh - 12; }
    else { l = vw - kw - 16; t = vh - kh - 16; }
    kaart.style.left = l + 'px'; kaart.style.top = t + 'px';
  }
  function sluitTour() {
    tourEl.hidden = true;
    state.tourGezien = true; bewaar();
    var terug = tourTerug && document.body.contains(tourTerug) ? tourTerug : $('#btn-tour');
    terug.focus();
  }
  $('#btn-tour').addEventListener('click', startTour);

  /* ---------- start ---------- */
  function renderAlles() {
    renderSamenvatting(); renderLijst(); renderDetail(); renderVoortgang(); renderOver();
  }
  if (!smal()) huidig = (gefilterd()[0] || signalen[0]).id;
  renderAlles();
  if (!state.tourGezien) setTimeout(startTour, 500);
})();
