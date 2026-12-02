/*
 * Cijferwijzer – data en analyse
 * ------------------------------------------------------------
 * 1. genereer(): maakt verzonnen maandcijfers en boekingen voor een
 *    fictieve zorgorganisatie (vaste seed, dus elke keer dezelfde data).
 * 2. analyseer(): zoekt opvallende trends en afwijkingen. Het resultaat
 *    is een lijst "signalen": wat valt op, waarom, en wat kun je nagaan.
 *    De analyse stelt bewust GEEN oorzaak vast.
 *
 * Werkt in de browser (window.Cijferwijzer) en in Node (module.exports).
 */
(function (root) {
  'use strict';

  /* ---------- hulpfuncties ---------- */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function r2(x) { return Math.round(x * 100) / 100; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function mediaan(a) {
    var s = a.slice().sort(function (x, y) { return x - y; });
    var m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function regressie(xs, ys) {
    var n = xs.length, mx = 0, my = 0, i;
    for (i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; }
    mx /= n; my /= n;
    var sxy = 0, sxx = 0, syy = 0;
    for (i = 0; i < n; i++) {
      sxy += (xs[i] - mx) * (ys[i] - my);
      sxx += (xs[i] - mx) * (xs[i] - mx);
      syy += (ys[i] - my) * (ys[i] - my);
    }
    var b = sxy / sxx, a = my - b * mx;
    return { helling: b, snijpunt: a, r2: syy === 0 ? 0 : (sxy * sxy) / (sxx * syy) };
  }

  /* ---------- opmaak (gedeeld met de app) ---------- */
  var nf0 = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, minimumFractionDigits: 0 });
  var nf2 = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' });
  function euro(x) { return nf0.format(Math.round(x) || 0); }
  function euro2(x) { return nf2.format(x); }
  function euroTeken(x) { var v = Math.round(x); return (v > 0 ? '+' : v < 0 ? '−' : '') + nf0.format(Math.abs(v)); }
  function pct(x) { var v = Math.round(x * 100); return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v) + '%'; }
  function pctKaal(x) { return Math.round(Math.abs(x) * 100) + '%'; }
  function komma(x, d) { return x.toFixed(d).replace('.', ','); }
  function lc(s) { return s.charAt(0).toLowerCase() + s.slice(1); }

  /* ---------- kalender ---------- */
  var MND = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  var MND_VOL = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  var N = 24;                 // nov 2024 t/m okt 2026
  var LAATSTE = 23;           // oktober 2026 = laatst afgesloten maand
  var YTD_START = 14;         // januari 2026
  var VENSTER = [21, 22, 23]; // aug, sep, okt 2026: maanden waarin we afwijkingen melden
  var MAANDEN = [];
  for (var mi = 0; mi < N; mi++) {
    var c = (10 + mi) % 12, y = 2024 + Math.floor((10 + mi) / 12);
    MAANDEN.push({ i: mi, c: c, y: y, kort: MND[c] + " '" + String(y).slice(2), lang: MND_VOL[c] + ' ' + y });
  }
  function fmtDatum(d) { var p = d.split('-'); return parseInt(p[2], 10) + ' ' + MND_VOL[parseInt(p[1], 10) - 1] + ' ' + p[0]; }

  /* ---------- stamgegevens (allemaal verzonnen) ---------- */
  var KOSTENPLAATSEN = [
    { code: '110', naam: 'Locatie De Beuk', soort: 'Verpleeghuis' },
    { code: '120', naam: 'Locatie Het Anker', soort: 'Verpleeghuis' },
    { code: '130', naam: 'Locatie Rivierzicht', soort: 'Kleinschalig wonen' },
    { code: '210', naam: 'Wijkteam Noord', soort: 'Wijkverpleging' },
    { code: '220', naam: 'Wijkteam Zuid', soort: 'Wijkverpleging' },
    { code: '900', naam: 'Ondersteunende diensten', soort: 'Staf en facilitair' }
  ];
  var GROOTBOEK = {
    '4000': { naam: 'Salarissen zorgpersoneel', kort: 'Salarissen', soort: 'kosten' },
    '4100': { naam: 'Inhuur personeel niet in loondienst (PNIL)', kort: 'Inhuur (PNIL)', soort: 'kosten' },
    '4300': { naam: 'Voeding en dranken', kort: 'Voeding', soort: 'kosten' },
    '4400': { naam: 'Medische hulpmiddelen en incontinentiemateriaal', kort: 'Hulpmiddelen', soort: 'kosten' },
    '4500': { naam: 'Energie', kort: 'Energie', soort: 'kosten' },
    '4600': { naam: 'Schoonmaak (uitbesteed)', kort: 'Schoonmaak', soort: 'kosten' },
    '8000': { naam: 'Opbrengsten Wlz', kort: 'Opbrengst Wlz', soort: 'opbrengsten' },
    '8100': { naam: 'Opbrengsten Zvw wijkverpleging', kort: 'Opbrengst Zvw', soort: 'opbrengsten' }
  };
  var BASIS = {
    '110': { '4000': 420000, '4100': 14000, '4300': 22000, '4400': 9500, '4500': 7800, '4600': 12500, '8000': 610000 },
    '120': { '4000': 380000, '4100': 18000, '4300': 19500, '4400': 8200, '4500': 6900, '4600': 11600, '8000': 560000 },
    '130': { '4000': 310000, '4100': 9000, '4300': 15000, '4400': 6100, '4500': 5200, '4600': 8400, '8000': 455000 },
    '210': { '4000': 165000, '4100': 7000, '4400': 4800, '4500': 900, '4600': 1100, '8100': 238000 },
    '220': { '4000': 158000, '4100': 6500, '4400': 9000, '4500': 850, '4600': 1200, '8100': 226000 },
    '900': { '4000': 140000, '4500': 3200, '4600': 4200 }
  };
  var LEVERANCIERS = {
    '4100': ['Flexzorg Uitzendbureau', 'ZZP-pool Midden', 'Zorgkracht Detachering'],
    '4300': ['Versgroothandel Van Dijk', 'Bakkerij De Korenschoof', 'Zuivelhandel Weidegoud'],
    '4400': ['Zorgmateriaal Groothandel Noord', 'Medivoorraad', 'Hulpmiddelenhuis Oost']
  };
  var OMSCHRIJVINGEN = {
    '4100': ['Inzet zorgmedewerkers', 'Inzet verpleegkundige diensten', 'Avond- en weekenddiensten'],
    '4300': ['Levering vers en zuivel', 'Droge kruidenierswaren', 'Brood en banket'],
    '4400': ['Incontinentiemateriaal', 'Wondzorgmateriaal', 'Verbandmiddelen en handschoenen']
  };
  function kpNaam(code) { for (var i = 0; i < KOSTENPLAATSEN.length; i++) if (KOSTENPLAATSEN[i].code === code) return KOSTENPLAATSEN[i].naam; return code; }

  /* Ingebouwde afwijkingen (dit is wat de analyse zou moeten vinden) */
  function afwijkingFactor(id, i) {
    if (id === '120-4100' && i >= 18) return Math.pow(1.12, i - 17); // inhuur stijgt sinds mei
    if (id === '210-8100' && i >= 19) return 1 - 0.05 * (i - 18);    // opbrengst Zvw daalt sinds juni
    if (id === '130-4000' && i >= YTD_START) return 1.07;            // salarissen structureel boven budget
    if (id === '110-4400' && i === 23) return 1.45;                  // piek hulpmiddelen oktober
    return 1;
  }

  /* ---------- 1. data genereren ---------- */
  function genereer() {
    var rnd = mulberry32(20261031);
    function gauss() { var u = 0; while (u === 0) u = rnd(); var v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
    function ruis() { return Math.max(-0.06, Math.min(0.06, gauss() * 0.025)); }
    function kies(a) { return a[Math.floor(rnd() * a.length)]; }
    function dag() { return 3 + Math.floor(rnd() * 24); }
    function datum(m, d) { return m.y + '-' + pad(m.c + 1) + '-' + pad(d); }
    function factuurnr(m) { return 'F' + m.y + '-' + String(1000 + Math.floor(rnd() * 9000)); }

    var reeksen = [], boekingen = [], nr = 0;
    function boek(o) { nr++; o.id = 'B' + String(nr).padStart(5, '0'); boekingen.push(o); return o; }

    KOSTENPLAATSEN.forEach(function (kp) {
      Object.keys(BASIS[kp.code]).forEach(function (gb) {
        var basis = BASIS[kp.code][gb], id = kp.code + '-' + gb;
        var s = { id: id, kp: kp.code, gb: gb, budget: [], werkelijk: [] };
        reeksen.push(s);

        MAANDEN.forEach(function (m) {
          var index = m.y === 2026 ? 1.03 : 1; // cao/indexatie 2026
          var seizoen = gb === '4500' ? 1 + 0.35 * Math.cos(2 * Math.PI * m.c / 12) : 1;
          var budget = r2(basis * index * seizoen);
          s.budget.push(budget);
          var doel = budget * (1 + ruis()) * afwijkingFactor(id, m.i);
          function nieuw(extra) {
            var o = { kp: kp.code, gb: gb, maand: m.i };
            for (var k in extra) o[k] = extra[k];
            return boek(o);
          }

          // Afwijking: energievoorschot Rivierzicht ontbreekt in september 2026
          if (id === '130-4500' && m.i === 22) {
            nieuw({ datum: datum(m, 14), soort: 'Inkoop', relatie: 'Netbeheer Regio', omschrijving: 'Netbeheerkosten ' + m.lang, factuurnr: factuurnr(m), bedrag: 310 });
            return;
          }
          // Afwijking: dezelfde factuur twee keer ingelezen (augustus 2026)
          if (id === '110-4300' && m.i === 21) {
            var orig = { soort: 'Inkoop', relatie: 'Versgroothandel Van Dijk', omschrijving: 'Levering vers en zuivel, week 31-32', bedrag: 8412.5 };
            nieuw(Object.assign({ datum: '2026-08-06', factuurnr: 'F2026-0814' }, orig));
            nieuw(Object.assign({ datum: '2026-08-21', factuurnr: 'F20260814' }, orig));
            doel -= 8412.5; // de eerste is terecht, de tweede komt erbovenop
          }
          // Afwijking: handmatige ronde correctie zonder toelichting (september 2026)
          if (id === '220-4400' && m.i === 22) {
            nieuw({ datum: '2026-09-29', soort: 'Memoriaal', relatie: '—', omschrijving: 'Correctie', factuurnr: 'MEM-2026-0412', bedrag: 25000, boeker: 'medewerker FA-03' });
          }

          var delen = [];
          if (gb === '4000') delen = [{ w: 1, soort: 'Salaris', relatie: 'Salarisadministratie', omschrijving: 'Salarisjournaal ' + m.lang }];
          else if (gb === '8000') delen = [
            { w: 0.92, soort: 'Declaratie', relatie: 'Zorgkantoor Regio', omschrijving: 'Declaratie Wlz-zorg ' + m.lang },
            { w: 0.08, soort: 'Declaratie', relatie: 'Zorgkantoor Regio', omschrijving: 'Nagekomen declaraties' }];
          else if (gb === '8100') delen = [
            { w: 0.56, soort: 'Declaratie', relatie: 'Zorgverzekeraar A', omschrijving: 'Declaratie wijkverpleging ' + m.lang },
            { w: 0.44, soort: 'Declaratie', relatie: 'Zorgverzekeraar B', omschrijving: 'Declaratie wijkverpleging ' + m.lang }];
          else if (gb === '4500') delen = [
            { w: 0.85, soort: 'Inkoop', relatie: 'Energiehuis Groen', omschrijving: 'Voorschot energie ' + m.lang },
            { w: 0.15, soort: 'Inkoop', relatie: 'Netbeheer Regio', omschrijving: 'Netbeheerkosten ' + m.lang }];
          else if (gb === '4600') delen = [
            { w: 0.8, soort: 'Inkoop', relatie: 'Glans Schoonmaakdiensten', omschrijving: 'Schoonmaak ' + m.lang + ' – ' + kp.naam },
            { w: 0.2, soort: 'Inkoop', relatie: 'Hygiënepartners', omschrijving: 'Sanitaire voorzieningen en materiaal' }];
          else {
            var n = 2 + Math.floor(rnd() * 3);
            for (var k = 0; k < n; k++) delen.push({ w: 0.5 + rnd(), soort: 'Inkoop', relatie: kies(LEVERANCIERS[gb]), omschrijving: kies(OMSCHRIJVINGEN[gb]) });
          }
          var totW = delen.reduce(function (t, d) { return t + d.w; }, 0), som = 0;
          delen.forEach(function (d, k) {
            var bedrag = k === delen.length - 1 ? r2(doel - som) : r2(doel * d.w / totW);
            som += bedrag;
            nieuw({
              datum: datum(m, d.soort === 'Salaris' ? 25 : dag()), soort: d.soort, relatie: d.relatie, omschrijving: d.omschrijving,
              factuurnr: d.soort === 'Salaris' ? '—' : (d.soort === 'Declaratie' ? 'D' : '') + factuurnr(m), bedrag: bedrag
            });
          });
        });
      });
    });

    // Afwijking: schoonmaakfactuur Het Anker op kostenplaats Wijkteam Zuid gezet (oktober 2026)
    boekingen.forEach(function (b) {
      if (b.kp === '120' && b.gb === '4600' && b.maand === 23 && b.relatie === 'Glans Schoonmaakdiensten') b.kp = '220';
    });

    // Maandtotalen afleiden uit de boekingen, zodat totalen en details altijd kloppen
    var perReeks = {};
    reeksen.forEach(function (s) { perReeks[s.id] = s; for (var i = 0; i < N; i++) s.werkelijk[i] = 0; });
    boekingen.forEach(function (b) { perReeks[b.kp + '-' + b.gb].werkelijk[b.maand] += b.bedrag; });
    reeksen.forEach(function (s) { s.werkelijk = s.werkelijk.map(r2); });

    return { maanden: MAANDEN, kostenplaatsen: KOSTENPLAATSEN, grootboek: GROOTBOEK, reeksen: reeksen, boekingen: boekingen };
  }

  /* ---------- 2. analyseren ---------- */
  var DREMPELS = {
    uitschieterZ: 3.5, uitschieterEuro: 2000, uitschieterRel: 0.12,
    trendHelling: 0.03, trendR2: 0.75, trendEuro: 5000,
    dubbelDagen: 31,
    rondMin: 10000,
    spiegelEuro: 3000, spiegelMarge: 0.15,
    budgetRel: 0.06, budgetEuro: 25000
  };

  function analyseer(data) {
    var reeksen = data.reeksen, boekingen = data.boekingen;
    var signalen = [], gedekt = {}, heeftSignaal = {}, toetsen = 0;
    function dek(id, i) { gedekt[id + '@' + i] = true; heeftSignaal[id] = true; }
    function reeks(kp, gb) { for (var i = 0; i < reeksen.length; i++) if (reeksen[i].kp === kp && reeksen[i].gb === gb) return reeksen[i]; }
    function ratio(s, i) { return s.werkelijk[i] / s.budget[i]; }
    function boekingenVan(kp, gb, i) {
      return boekingen.filter(function (b) { return b.kp === kp && b.gb === gb && b.maand === i; })
        .sort(function (a, b) { return Math.abs(b.bedrag) - Math.abs(a.bedrag); });
    }
    // Verwachting = budget van de maand × mediane realisatie/budget van de 6 maanden ervoor.
    // Het budget bevat het seizoenspatroon; de mediaan maakt het robuust voor eerdere uitschieters.
    function verwacht(s, i) {
      var kort = [], lang = [], k;
      for (k = i - 6; k < i; k++) kort.push(ratio(s, k));
      for (k = i - 12; k < i; k++) lang.push(ratio(s, k));
      var med = mediaan(kort), m2 = mediaan(lang);
      var mad = mediaan(lang.map(function (x) { return Math.abs(x - m2); }));
      var sigma = Math.max(0.025, 1.4826 * mad);
      var verw = s.budget[i] * med;
      return { verwacht: verw, verschil: s.werkelijk[i] - verw, rel: (s.werkelijk[i] - verw) / verw, z: (ratio(s, i) - med) / sigma, sigma: sigma };
    }
    function basis(s) { return { gb: s.gb, gbInfo: GROOTBOEK[s.gb], kpNaam: kpNaam(s.kp) }; }

    /* -- A. Trends: zes maanden op rij dezelfde richting -- */
    reeksen.forEach(function (s) {
      toetsen++;
      var xs = [0, 1, 2, 3, 4, 5], ys = xs.map(function (x) { return ratio(s, 18 + x); });
      var reg = regressie(xs, ys);
      if (Math.abs(reg.helling) < DREMPELS.trendHelling || reg.r2 < DREMPELS.trendR2) return;
      var impact = 0; for (var i = 18; i <= 23; i++) impact += s.werkelijk[i] - s.budget[i];
      if (Math.abs(impact) < DREMPELS.trendEuro) return;
      for (i = 18; i <= 23; i++) dek(s.id, i);
      signalen.push(maakTrend(s, reg, impact, ys));
    });

    /* -- B. Mogelijk dubbele boekingen -- */
    var groepen = {};
    boekingen.forEach(function (b) {
      if (b.soort !== 'Inkoop') return;
      var k = b.kp + '|' + b.relatie + '|' + b.bedrag.toFixed(2);
      (groepen[k] = groepen[k] || []).push(b);
    });
    Object.keys(groepen).forEach(function (k) {
      var g = groepen[k].sort(function (a, b) { return a.datum < b.datum ? -1 : 1; });
      for (var j = 1; j < g.length; j++) {
        toetsen++;
        var a = g[j - 1], b = g[j];
        var dagen = Math.round((new Date(b.datum) - new Date(a.datum)) / 86400000);
        if (dagen <= DREMPELS.dubbelDagen && VENSTER.indexOf(b.maand) >= 0) {
          var s = reeks(b.kp, b.gb);
          dek(s.id, b.maand);
          signalen.push(maakDubbel(s, a, b, dagen));
        }
      }
    });

    /* -- C. Handmatige boekingen met rond bedrag -- */
    boekingen.forEach(function (b) {
      if (b.soort !== 'Memoriaal' || VENSTER.indexOf(b.maand) < 0) return;
      toetsen++;
      if (Math.abs(b.bedrag) >= DREMPELS.rondMin && Math.abs(b.bedrag) % 1000 === 0) {
        var s = reeks(b.kp, b.gb);
        dek(s.id, b.maand);
        signalen.push(maakRond(s, b));
      }
    });

    /* -- D. Verschuivingen tussen kostenplaatsen (spiegelbeeld) -- */
    Object.keys(GROOTBOEK).forEach(function (gb) {
      VENSTER.forEach(function (i) {
        var kand = reeksen.filter(function (s) { return s.gb === gb && !gedekt[s.id + '@' + i]; })
          .map(function (s) { return { s: s, v: verwacht(s, i) }; })
          .filter(function (o) { return Math.abs(o.v.z) >= DREMPELS.uitschieterZ && Math.abs(o.v.verschil) >= DREMPELS.spiegelEuro; });
        kand.forEach(function (a) {
          kand.forEach(function (b) {
            if (a.v.verschil >= 0 || b.v.verschil <= 0) return;
            if (gedekt[a.s.id + '@' + i] || gedekt[b.s.id + '@' + i]) return;
            toetsen++;
            var groot = Math.max(Math.abs(a.v.verschil), Math.abs(b.v.verschil));
            if (Math.abs(a.v.verschil + b.v.verschil) <= DREMPELS.spiegelMarge * groot) {
              dek(a.s.id, i); dek(b.s.id, i);
              signalen.push(maakSpiegel(a, b, i));
            }
          });
        });
      });
    });

    /* -- E. Uitschieters ten opzichte van de eigen historie -- */
    reeksen.forEach(function (s) {
      VENSTER.forEach(function (i) {
        if (gedekt[s.id + '@' + i]) return;
        var b = 0; for (var k = 18; k <= 23; k++) if (gedekt[s.id + '@' + k] && k !== i) b++;
        if (b >= 6) return; // al een trend
        toetsen++;
        var v = verwacht(s, i);
        if (Math.abs(v.z) >= DREMPELS.uitschieterZ && Math.abs(v.verschil) >= DREMPELS.uitschieterEuro && Math.abs(v.rel) >= DREMPELS.uitschieterRel) {
          dek(s.id, i);
          signalen.push(maakUitschieter(s, i, v));
        }
      });
    });

    /* -- F. Structurele budgetafwijking dit jaar -- */
    reeksen.forEach(function (s) {
      if (heeftSignaal[s.id]) return;
      toetsen++;
      var w = 0, b = 0, boven = 0, onder = 0, n = 0;
      for (var i = YTD_START; i <= LAATSTE; i++) {
        w += s.werkelijk[i]; b += s.budget[i]; n++;
        if (s.werkelijk[i] > s.budget[i]) boven++; else onder++;
      }
      if (Math.abs((w - b) / b) >= DREMPELS.budgetRel && Math.abs(w - b) >= DREMPELS.budgetEuro) {
        heeftSignaal[s.id] = true;
        signalen.push(maakBudget(s, w, b, boven, onder, n));
      }
    });

    /* -- signaalbouwers -- */
    function maakUitschieter(s, i, v) {
      var x = basis(s), g = x.gbInfo, kp = x.kpNaam, m = MAANDEN[i], hoger = v.verschil > 0;
      var lijst = boekingenVan(s.kp, s.gb, i);
      var bewijs = [
        'Verschil met de verwachting: ' + euroTeken(v.verschil) + ' (' + pct(v.rel) + ').',
        'Normaal schommelt deze post ongeveer ±' + pctKaal(v.sigma) + ' per maand. Deze afwijking is ' + komma(Math.abs(v.z), 1) + ' keer zo groot.',
        'Dezelfde maand vorig jaar: ' + euro(s.werkelijk[i - 12]) + '.'
      ];
      // vaste relaties die er eerder elke maand waren, maar nu ontbreken
      var vast = null;
      [i - 1, i - 2, i - 3].forEach(function (k) {
        var rel = boekingenVan(s.kp, s.gb, k).map(function (b) { return b.relatie; });
        vast = vast === null ? rel : vast.filter(function (r) { return rel.indexOf(r) >= 0; });
      });
      var nu = lijst.map(function (b) { return b.relatie; });
      var ontbreekt = (vast || []).filter(function (r, idx, arr) { return nu.indexOf(r) < 0 && arr.indexOf(r) === idx; });
      if (ontbreekt.length) bewijs.push('In de drie maanden ervoor kwam elke maand een boeking van ' + ontbreekt.join(' en ') + '. In ' + m.lang + ' ontbreekt die.');
      else if (lijst.length) bewijs.push('Grootste boeking deze maand: “' + lijst[0].omschrijving + '” van ' + lijst[0].relatie + ', ' + euro2(lijst[0].bedrag) + '.');
      if (i < LAATSTE) {
        var vn = verwacht(s, i + 1);
        if (Math.abs(vn.rel) < DREMPELS.uitschieterRel) {
          bewijs.push('In ' + MAANDEN[i + 1].lang + ' ligt het bedrag weer op het normale niveau (' + euro(s.werkelijk[i + 1]) + ')' + (hoger ? '.' : ': een inhaalboeking is niet te zien.'));
        }
      }
      return {
        id: 'uitschieter-' + s.id + '-' + i, soort: 'uitschieter', soortLabel: hoger ? 'Uitschieter omhoog' : 'Uitschieter omlaag',
        titel: g.kort + ' ' + kp + ': ' + (hoger ? 'veel hoger' : 'veel lager') + ' dan verwacht',
        kern: 'In ' + m.lang + ' is ' + euro(s.werkelijk[i]) + ' geboekt op ' + lc(g.naam) + '. Op basis van de voorgaande maanden lag ongeveer ' + euro(v.verwacht) + ' in de lijn der verwachting.',
        impact: v.verschil, impactLabel: 'Verschil met verwachting',
        maanden: [i], periode: m.lang, kps: [s.kp], gb: s.gb, reeksIds: [s.id], boekingMaanden: [i], boekingIds: [],
        bewijs: bewijs,
        controles: hoger ? [
          'Open de boekingen van ' + m.lang + ' hieronder en zoek welke boeking(en) samen het verschil van ' + euro(Math.abs(v.verschil)) + ' vormen.',
          'Controleer bij die boekingen de factuurdatum, de periode en de kostenplaats.',
          'Vraag de budgethouder van ' + kp + ' of er in ' + m.lang + ' iets bijzonders is gekocht of gebeurd.',
          i < LAATSTE ? 'Kijk of de maand erna weer op het normale niveau ligt.' : 'Volg in de volgende maand of het niveau weer normaal wordt.'
        ] : [
          'Ga na welke vaste facturen of voorschotten in ' + m.lang + ' ontbreken.',
          'Controleer of de factuur wel is ontvangen, maar nog niet is geboekt of op een andere kostenplaats staat.',
          'Bepaal of voor de maandafsluiting een nog te ontvangen factuur moet worden opgenomen.',
          'Vraag de budgethouder van ' + kp + ' of er iets is veranderd in het contract of de levering.'
        ],
        hypothesen: hoger ? ['Een eenmalige grote aankoop of levering', 'Facturen van meerdere maanden tegelijk geboekt', 'Een boeking die bij een andere kostenplaats of periode hoort', 'Echte toename van verbruik, bijvoorbeeld door meer of zwaardere cliënten']
          : ['Factuur nog niet ontvangen of nog niet verwerkt', 'Boeking staat op een andere kostenplaats of grootboekrekening', 'Creditnota of correctie die het bedrag verlaagt', 'Echte daling, bijvoorbeeld door een gesloten afdeling'],
        sterkte: Math.abs(v.z) >= 6 ? 'Sterk' : 'Duidelijk',
        sterkteUitleg: 'afwijking van ' + komma(Math.abs(v.z), 1) + '× de normale schommeling'
      };
    }

    function maakTrend(s, reg, impact, ys) {
      var x = basis(s), g = x.gbInfo, kp = x.kpNaam, stijgt = reg.helling > 0;
      var start = MAANDEN[18].lang, eind = MAANDEN[23].lang;
      var prognose = (reg.snijpunt + reg.helling * 7) * s.budget[23];
      var kosten = g.soort === 'kosten';
      var controles, hypothesen;
      if (s.gb === '4100') {
        controles = [
          'Zet de inhuurkosten naast het aantal ingehuurde uren per maand: komt de stijging door meer uren of door hogere tarieven?',
          'Vergelijk met de openstaande vacatures en het ziekteverzuim bij ' + kp + ' sinds ' + start + '.',
          'Controleer of alle ingehuurde uren zijn goedgekeurd door de leidinggevende.',
          'Bespreek met de budgethouder of deze ontwikkeling verwacht en gewenst is.'];
        hypothesen = ['Openstaande vacatures die met inhuur worden ingevuld', 'Hoger ziekteverzuim', 'Hogere uurtarieven van bureaus of zzp’ers', 'Inhuur die niet (meer) wordt goedgekeurd'];
      } else if (!kosten) {
        controles = [
          'Vergelijk per maand de geregistreerde zorguren met de gedeclareerde uren: wordt alle geleverde zorg gedeclareerd?',
          'Controleer of er declaraties zijn afgewezen of nog openstaan bij de zorgverzekeraars.',
          'Bekijk het aantal cliënten en de uren per cliënt bij ' + kp + ' sinds ' + start + '.',
          'Vraag het team of de urenregistratie volledig en op tijd is.'];
        hypothesen = ['Minder cliënten of minder uren per cliënt', 'Achterstand in registratie of declaratie', 'Afgewezen declaraties of een lager tarief', 'Productieplafond van een zorgverzekeraar bereikt'];
      } else {
        controles = [
          'Zet de bedragen naast de onderliggende aantallen (uren, leveringen, cliënten): komt het door volume of door prijs?',
          'Vraag ' + kp + ' wat er sinds ' + start + ' is veranderd.',
          'Bespreek met de budgethouder of deze ontwikkeling verwacht is.'];
        hypothesen = ['Hoger verbruik', 'Prijsstijging bij een leverancier', 'Structureel andere werkwijze'];
      }
      return {
        id: 'trend-' + s.id, soort: 'trend', soortLabel: stijgt ? 'Trend omhoog' : 'Trend omlaag',
        titel: g.kort + ' ' + kp + ': ' + (stijgt ? 'stijgt' : 'daalt') + ' al zes maanden',
        kern: g.naam + ' bij ' + kp + ' ' + (stijgt ? 'stijgt' : 'daalt') + ' sinds ' + start + ' elke maand verder, met gemiddeld ' + Math.round(Math.abs(reg.helling) * 100) + ' procentpunt van het budget per maand.',
        impact: impact, impactLabel: 'Verschil met budget, laatste 6 maanden',
        maanden: [18, 19, 20, 21, 22, 23], periode: start + ' t/m ' + eind, kps: [s.kp], gb: s.gb, reeksIds: [s.id], boekingMaanden: [22, 23], boekingIds: [],
        bewijs: [
          'Realisatie ten opzichte van budget ging van ' + pctKaal(ys[0]) + ' in ' + start + ' naar ' + pctKaal(ys[5]) + ' in ' + eind + '.',
          'Het maandbedrag ging van ' + euro(s.werkelijk[18]) + ' naar ' + euro(s.werkelijk[23]) + '.',
          'De lijn is regelmatig (R² = ' + komma(reg.r2, 2) + '): het is geen losse uitschieter maar een doorgaande beweging.',
          'Verschil met budget over deze zes maanden samen: ' + euroTeken(impact) + '.',
          'Als de lijn zo doorloopt, komt december 2026 uit rond ' + euro(prognose) + ' per maand, tegen een budget van ' + euro(s.budget[23]) + '.'
        ],
        controles: controles, hypothesen: hypothesen,
        sterkte: reg.r2 >= 0.9 ? 'Sterk' : 'Duidelijk',
        sterkteUitleg: 'zes maanden op rij dezelfde richting (R² ' + komma(reg.r2, 2) + ')'
      };
    }

    function maakDubbel(s, a, b, dagen) {
      var x = basis(s), g = x.gbInfo, kp = x.kpNaam, m = MAANDEN[b.maand], v = verwacht(s, b.maand);
      function norm(f) { return f.replace(/[^0-9a-z]/gi, '').toUpperCase(); }
      var gelijk = norm(a.factuurnr) === norm(b.factuurnr);
      return {
        id: 'dubbel-' + a.id + '-' + b.id, soort: 'dubbel', soortLabel: 'Mogelijk dubbel',
        titel: 'Mogelijk dubbele factuur van ' + a.relatie,
        kern: 'Twee boekingen van ' + a.relatie + ' met precies hetzelfde bedrag (' + euro2(a.bedrag) + ') binnen ' + dagen + ' dagen, op ' + lc(g.naam) + ' bij ' + kp + '.',
        impact: b.bedrag, impactLabel: 'Bedrag van de tweede boeking',
        maanden: [b.maand], periode: m.lang, kps: [s.kp], gb: s.gb, reeksIds: [s.id], boekingMaanden: [a.maand, b.maand].filter(function (q, k, r) { return r.indexOf(q) === k; }), boekingIds: [a.id, b.id],
        bewijs: [
          'Boeking 1: ' + fmtDatum(a.datum) + ', factuur ' + a.factuurnr + ', ' + euro2(a.bedrag) + '.',
          'Boeking 2: ' + fmtDatum(b.datum) + ', factuur ' + b.factuurnr + ', ' + euro2(b.bedrag) + '.',
          gelijk ? 'Zonder streepjes en spaties zijn de factuurnummers gelijk (' + norm(a.factuurnr) + ').' : 'De factuurnummers verschillen.',
          'Door de tweede boeking ligt ' + lc(g.naam) + ' in ' + m.lang + ' ' + pct(v.rel) + ' boven de verwachting.'
        ],
        controles: [
          'Zoek beide facturen op in het factuurarchief en leg ze naast elkaar.',
          'Controleer in de betaalrun of ' + a.relatie + ' twee keer is betaald.',
          'Gaat het om dezelfde factuur? Vraag een creditnota aan of corrigeer de boeking.',
          'Ga na hoe de factuur twee keer kon worden ingelezen, bijvoorbeeld via e-mail én via het portaal.'
        ],
        hypothesen: ['Dezelfde factuur twee keer ingelezen, met een anders geschreven factuurnummer', 'Twee echte leveringen met toevallig hetzelfde bedrag', 'Een herinnering of kopiefactuur die als nieuwe factuur is verwerkt'],
        sterkte: gelijk ? 'Sterk' : 'Duidelijk',
        sterkteUitleg: gelijk ? 'zelfde leverancier, bedrag én factuurnummer' : 'zelfde leverancier en bedrag'
      };
    }

    function maakRond(s, b) {
      var x = basis(s), g = x.gbInfo, kp = x.kpNaam, m = MAANDEN[b.maand], v = verwacht(s, b.maand);
      var tegen = boekingen.some(function (t) { return t.soort === 'Memoriaal' && t.bedrag === -b.bedrag && t.maand >= b.maand; });
      return {
        id: 'rond-' + b.id, soort: 'rond', soortLabel: 'Handmatige boeking',
        titel: 'Handmatige boeking van precies ' + euro(b.bedrag) + ' zonder toelichting',
        kern: 'Op ' + fmtDatum(b.datum) + ' is met de hand ' + euro2(b.bedrag) + ' geboekt op ' + lc(g.naam) + ' bij ' + kp + '. De omschrijving is alleen “' + b.omschrijving + '”.',
        impact: b.bedrag, impactLabel: 'Bedrag handmatige boeking',
        maanden: [b.maand], periode: m.lang, kps: [s.kp], gb: s.gb, reeksIds: [s.id], boekingMaanden: [b.maand], boekingIds: [b.id],
        bewijs: [
          'Rond bedrag, zonder centen.',
          'Memoriaalboeking: er hoort geen factuur bij, dus de onderbouwing staat niet in de administratie.',
          'De omschrijving “' + b.omschrijving + '” zegt niet wat er wordt gecorrigeerd.',
          tegen ? 'Er is een tegenboeking gevonden.' : 'In de maanden daarna is geen tegenboeking gevonden.',
          'Hierdoor ligt ' + lc(g.naam) + ' in ' + m.lang + ' ' + pct(v.rel) + ' boven de verwachting (' + euro(s.werkelijk[b.maand]) + ' tegen ongeveer ' + euro(v.verwacht) + ').'
        ],
        controles: [
          'Vraag de onderbouwing op bij de boeker (' + b.boeker + ').',
          'Zoek de bijbehorende tegenboeking: hoort er een boeking op een balansrekening of andere kostenplaats bij?',
          'Controleer of de boeking volgens het vier-ogenprincipe is goedgekeurd.',
          'Vul zo nodig de omschrijving aan, zodat de boeking later nog te volgen is.'
        ],
        hypothesen: ['Correctie van een eerdere boeking op een andere kostenplaats', 'Voorziening of reservering die op de verkeerde rekening is gezet', 'Tikfout in rekening of kostenplaats'],
        sterkte: 'Duidelijk', sterkteUitleg: 'rond bedrag, handmatig en zonder toelichting'
      };
    }

    function maakSpiegel(A, B, i) {
      var g = GROOTBOEK[A.s.gb], m = MAANDEN[i], kpA = kpNaam(A.s.kp), kpB = kpNaam(B.s.kp);
      var groot = boekingenVan(B.s.kp, B.s.gb, i)[0];
      var bewijs = [
        kpA + ': ' + euro(A.s.werkelijk[i]) + ' geboekt, ongeveer ' + euro(A.v.verwacht) + ' verwacht (' + euroTeken(A.v.verschil) + ').',
        kpB + ': ' + euro(B.s.werkelijk[i]) + ' geboekt, ongeveer ' + euro(B.v.verwacht) + ' verwacht (' + euroTeken(B.v.verschil) + ').',
        'Samen heffen de verschillen elkaar bijna op (netto ' + euroTeken(A.v.verschil + B.v.verschil) + '). Op het totaal van de organisatie valt dit dus niet op.',
        'Grootste boeking bij ' + kpB + ': “' + groot.omschrijving + '” (' + euro2(groot.bedrag) + ').'
      ];
      if (groot.omschrijving.indexOf(kpA) >= 0) bewijs.push('De omschrijving van die boeking noemt ' + kpA + '.');
      return {
        id: 'verschuiving-' + A.s.gb + '-' + A.s.kp + '-' + B.s.kp + '-' + i, soort: 'verschuiving', soortLabel: 'Verschuiving',
        titel: g.kort + ': kosten verschoven van ' + kpA + ' naar ' + kpB,
        kern: 'In ' + m.lang + ' daalt ' + lc(g.naam) + ' bij ' + kpA + ' met ' + euro(Math.abs(A.v.verschil)) + ', terwijl ' + kpB + ' er bijna hetzelfde bedrag bij krijgt.',
        impact: Math.abs(A.v.verschil), impactLabel: 'Verschoven bedrag',
        maanden: [i], periode: m.lang, kps: [A.s.kp, B.s.kp], gb: A.s.gb, reeksIds: [A.s.id, B.s.id], boekingMaanden: [i], boekingIds: [groot.id],
        bewijs: bewijs,
        controles: [
          'Bekijk de boekingen bij ' + kpB + ' in ' + m.lang + ': horen ze echt bij deze kostenplaats?',
          'Controleer de kostenplaats op de inkooporder of in de instellingen bij de leverancier.',
          'Corrigeer zo nodig met een memoriaalboeking, zodat beide budgethouders kloppende cijfers zien.',
          'Informeer de budgethouders van beide kostenplaatsen.'
        ],
        hypothesen: ['Factuur op de verkeerde kostenplaats gecodeerd', 'Bewuste herverdeling van kosten, maar zonder afspraak of toelichting', 'Wijziging in contract of locatie-indeling bij de leverancier'],
        sterkte: 'Sterk', sterkteUitleg: 'twee afwijkingen die elkaar vrijwel precies opheffen'
      };
    }

    function maakBudget(s, w, b, boven, onder, n) {
      var x = basis(s), g = x.gbInfo, kp = x.kpNaam, hoger = w > b, rel = (w - b) / b;
      var vj = 0; for (var i = 2; i < YTD_START; i++) vj += ratio(s, i); vj /= (YTD_START - 2);
      var controles = s.gb === '4000' ? [
        'Vergelijk de bezetting in fte met de formatie waarop het budget is gebaseerd.',
        'Ga na of de cao-verhoging van 2026 goed in het budget is verwerkt.',
        'Kijk of de zorgzwaarte of het aantal cliënten sinds januari is veranderd.',
        'Bespreek met de budgethouder of het budget of de inzet moet worden bijgesteld.'
      ] : [
        'Vergelijk volume en prijs met de uitgangspunten van de begroting.',
        'Ga na of tariefwijzigingen in het budget zijn verwerkt.',
        'Bespreek met de budgethouder of bijstelling nodig is.'
      ];
      return {
        id: 'budget-' + s.id, soort: 'budget', soortLabel: 'Budgetafwijking',
        titel: g.kort + ' ' + kp + ': elke maand ' + (hoger ? 'boven' : 'onder') + ' budget',
        kern: 'Sinds januari 2026 ligt ' + lc(g.naam) + ' bij ' + kp + ' iedere maand ongeveer ' + pctKaal(rel) + ' ' + (hoger ? 'boven' : 'onder') + ' budget. Er is geen piek: het niveau ligt structureel anders.',
        impact: w - b, impactLabel: 'Verschil met budget, jan t/m okt',
        maanden: [], periode: 'januari t/m oktober 2026', kps: [s.kp], gb: s.gb, reeksIds: [s.id], boekingMaanden: [23], boekingIds: [],
        bandVan: YTD_START, bandTot: LAATSTE,
        bewijs: [
          'Januari t/m oktober 2026: ' + euro(w) + ' werkelijk tegen ' + euro(b) + ' budget (' + euroTeken(w - b) + ').',
          (hoger ? boven : onder) + ' van de ' + n + ' maanden liggen ' + (hoger ? 'boven' : 'onder') + ' budget.',
          'In 2025 lag deze post gemiddeld op ' + pctKaal(vj) + ' van het budget.',
          'Bij gelijkblijvend beeld komt het verschil over heel 2026 uit op ongeveer ' + euroTeken((w - b) / n * 12) + '.'
        ],
        controles: controles,
        hypothesen: ['Meer inzet door hogere zorgzwaarte', 'Cao-verhoging hoger dan begroot', 'Budget te laag vastgesteld', 'Extra diensten door verloop of inwerken'],
        sterkte: (hoger ? boven : onder) === n ? 'Sterk' : 'Duidelijk',
        sterkteUitleg: (hoger ? boven : onder) + ' van ' + n + ' maanden aan dezelfde kant van het budget'
      };
    }

    /* prioriteit en volgorde */
    var VOLGORDE = { hoog: 0, midden: 1, laag: 2 };
    signalen.forEach(function (sg) {
      var a = Math.abs(sg.impact);
      sg.prioriteit = (sg.soort === 'dubbel' || sg.soort === 'rond' || a >= 20000) ? 'hoog' : a >= 3000 ? 'midden' : 'laag';
    });
    signalen.sort(function (a, b) { return VOLGORDE[a.prioriteit] - VOLGORDE[b.prioriteit] || Math.abs(b.impact) - Math.abs(a.impact); });
    signalen.statistiek = { reeksen: reeksen.length, boekingen: boekingen.length, toetsen: toetsen };
    return signalen;
  }

  var api = {
    genereer: genereer, analyseer: analyseer, MAANDEN: MAANDEN, KOSTENPLAATSEN: KOSTENPLAATSEN, GROOTBOEK: GROOTBOEK,
    DREMPELS: DREMPELS, VENSTER: VENSTER, kpNaam: kpNaam,
    fmt: { euro: euro, euro2: euro2, euroTeken: euroTeken, pct: pct, pctKaal: pctKaal, komma: komma, datum: fmtDatum }
  };
  root.Cijferwijzer = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
