/* AI-kok — rekenhart. Pure functies, geen DOM: ook te testen met Node.
 * De "AI" in dit prototype is een uitlegbare planner: hij zoekt met een scorefunctie
 * en lokale zoekstappen naar een weekmenu dat (1) bijna-verlopen voorraad opmaakt,
 * (2) op 60% plantaardig eiwit uitkomt, (3) gevarieerd is en (4) rekening houdt met dieetwensen.
 */
(function (root) {
  'use strict';
  const D = root.KokData || (typeof require !== 'undefined' ? require('./data.js') : null);
  const ING = D.ING;
  const RECEPTEN = D.RECEPTEN;
  const BY_ID = Object.fromEntries(RECEPTEN.map(r => [r.id, r]));
  const URGENT_DAGEN = 3;
  const ZETMEEL = { rijst: 1, pasta: 1, aardappelen: 1, rijst_gekookt: 1, aardappel_gekookt: 1 };

  // ---------- datums ----------
  function iso(d) {
    const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${dd}`;
  }
  function parse(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
  function addDays(s, n) { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
  function dagenTussen(a, b) { return Math.round((parse(b) - parse(a)) / 86400000); }

  // ---------- recepten ----------
  const statsCache = {};
  function receptStats(id) {
    if (statsCache[id]) return statsCache[id];
    const r = BY_ID[id];
    let plant = 0, dier = 0, kosten = 0, hoofd = null, hoofdEiwit = -1;
    for (const [k, g] of Object.entries(r.ing)) {
      const i = ING[k];
      const e = g * i.eiwit / 100;
      if (i.bron === 'plant') plant += e; else dier += e;
      kosten += g / 1000 * i.prijs;
      if (e > hoofdEiwit && !ZETMEEL[k]) { hoofdEiwit = e; hoofd = k; }
    }
    const aandeel = plant / (plant + dier || 1);
    const soort = aandeel >= 0.8 ? 'plantaardig' : aandeel <= 0.45 ? 'dierlijk' : 'gemengd';
    const zetmeel = Object.keys(r.ing).find(k => ZETMEEL[k]) || null;
    const vleesVis = Object.keys(r.ing).filter(k => ING[k].soort);
    const allergenen = [...new Set(Object.keys(r.ing).map(k => ING[k].allergeen).filter(Boolean))];
    return (statsCache[id] = { plant, dier, eiwit: plant + dier, kosten, aandeel, soort, hoofd, zetmeel, vleesVis, allergenen });
  }

  // Wat is er nodig voor één maaltijd, rekening houdend met vegetarische en halal-porties.
  function behoefte(receptId, eters, dieet) {
    const r = BY_ID[receptId];
    const st = receptStats(receptId);
    const out = {};
    const add = (k, g) => { if (g > 0) out[k] = (out[k] || 0) + g; };
    const veg = Math.min(dieet.vegetarisch || 0, eters);
    const heeftVlees = st.vleesVis.some(k => ING[k].soort === 'vlees');
    const halal = heeftVlees ? Math.min(dieet.halal || 0, eters - veg) : 0;
    for (const [k, g] of Object.entries(r.ing)) {
      const i = ING[k];
      if (i.soort) {
        const gewoon = eters - veg - (i.soort === 'vlees' ? halal : 0);
        add(k, g * gewoon);
        if (i.soort === 'vlees') add(k + ':halal', g * halal);
        add(r.vega || 'tofu', g * veg);
      } else add(k, g * eters);
    }
    return out;
  }

  function dieetNotities(receptId, loc, eters) {
    const st = receptStats(receptId), r = BY_ID[receptId], d = loc.dieet || {}, n = [];
    const vlees = st.vleesVis.filter(k => ING[k].soort === 'vlees');
    if (d.vegetarisch && st.vleesVis.length)
      n.push(`${Math.min(d.vegetarisch, eters)}× vegetarische variant: ${ING[r.vega || 'tofu'].naam.toLowerCase()} i.p.v. ${st.vleesVis.map(k => ING[k].naam.toLowerCase()).join(', ')} (zit al in de bestellijst)`);
    if (d.halal && vlees.length)
      n.push(`${d.halal}× halal: ${vlees.map(k => ING[k].naam.toLowerCase()).join(', ')} halal bestellen (apart op de bestellijst)`);
    if (d.lactosevrij && st.allergenen.includes('melk'))
      n.push(`${d.lactosevrij}× lactosevrij: zuivel vervangen of weglaten`);
    if (d.glutenvrij && st.allergenen.includes('gluten'))
      n.push(`${d.glutenvrij}× glutenvrij: glutenvrije pasta/brood gebruiken`);
    if (d.gemalen)
      n.push(r.pureerbaar ? `${d.gemalen}× gemalen/gepureerd: goed te pureren` : `${d.gemalen}× gemalen/gepureerd: lastig te pureren, apart alternatief nodig`);
    return n;
  }

  // ---------- voorraad toewijzen (FEFO: eerst wat het eerst vervalt) ----------
  function toewijzen(dagen, voorraad, vandaag, loc) {
    const rest = voorraad.map(v => ({ ...v, over: v.gram, dl: dagenTussen(vandaag, v.tht) }))
      .sort((a, b) => a.dl - b.dl);
    const perDag = dagen.map((dag) => {
      const o = dagenTussen(vandaag, dag.datum);
      const gebruikt = [], tekort = {};
      const maaltijden = [dag.recept, dag.lunch].filter(Boolean);
      for (const rid of maaltijden) {
        const nodig = behoefte(rid, dag.eters, loc.dieet || {});
        for (let [k, g] of Object.entries(nodig)) {
          if (!k.includes(':')) {
            for (const v of rest) {
              if (g <= 0) break;
              if (v.ing !== k || v.over <= 0 || v.dl < o) continue;
              const neem = Math.min(v.over, g);
              v.over -= neem; g -= neem;
              gebruikt.push({ id: v.id, ing: k, gram: neem, dl: v.dl, recept: rid });
            }
          }
          // restje op? aanvullen met het verse product (bijv. rijst koken)
          if (g > 0.5 && ING[k] && ING[k].aanvullen) { const [sub, f] = ING[k].aanvullen; k = sub; g = g * f; }
          if (g > 0.5) tekort[k] = (tekort[k] || 0) + g;
        }
      }
      return { gebruikt, tekort };
    });
    const verbruikt = {};
    for (const pd of perDag) for (const u of pd.gebruikt) verbruikt[u.id] = (verbruikt[u.id] || 0) + u.gram;
    return { perDag, verbruikt, rest };
  }

  // ---------- 60/40 ----------
  function weekBalans(dagen) {
    let plant = 0, dier = 0;
    for (const d of dagen) if (d.recept) {
      const s = receptStats(d.recept);
      plant += s.plant * d.eters; dier += s.dier * d.eters;
    }
    const tot = plant + dier;
    return { plant, dier, aandeel: tot ? plant / tot : 0 };
  }

  // ---------- doelfunctie (lager = beter) ----------
  function score(dagen, ctx, opties = {}) {
    const { voorraad, vandaag, loc, doel, jitter } = ctx;
    const al = toewijzen(dagen, voorraad, vandaag, loc);
    let s = 0;
    // 1. bijna-verlopen voorraad opmaken (beloning), overige voorraad licht belonen
    for (const pd of al.perDag) for (const u of pd.gebruikt) {
      const waarde = u.gram / 1000 * ING[u.ing].prijs;
      s -= u.dl <= URGENT_DAGEN ? waarde * 3 : waarde * 0.3;
      if (ING[u.ing].alleenRest) s -= u.gram / 1000 * 8; // bereide restjes extra belonen
    }
    // een restjes-gerecht zonder echt restje heeft geen zin
    dagen.forEach((d, i) => {
      if (!d.recept || BY_ID[d.recept].type !== 'restje') return;
      if (!al.perDag[i].gebruikt.some(u => ING[u.ing].alleenRest && u.recept === d.recept)) s += 40;
    });
    // 2. 60/40-balans
    const gevuld = dagen.filter(d => d.recept);
    if (gevuld.length) {
      const b = weekBalans(gevuld);
      const afwijking = Math.abs(b.aandeel - doel) * 100;
      const gewicht = opties.gedeeltelijk ? gevuld.length / dagen.length : 1;
      s += gewicht * (afwijking * afwijking * 0.4 + (afwijking > 5 ? 25 : 0));
    }
    // 3. variatie
    for (let i = 1; i < dagen.length; i++) {
      const a = dagen[i - 1].recept, b = dagen[i].recept;
      if (!a || !b) continue;
      const sa = receptStats(a), sb = receptStats(b);
      if (sa.hoofd === sb.hoofd) s += 4;
      if (sa.zetmeel && sa.zetmeel === sb.zetmeel) s += 1.5;
    }
    // 4. dieet, kosten, kleine voorkeursruis (voor 'nieuw voorstel')
    for (const d of gevuld) {
      s += dieetNotities(d.recept, loc, d.eters).filter(n => !n.includes('goed te pureren')).length * 0.4;
      s += receptStats(d.recept).kosten * 0.4;
      s += (jitter[d.recept] || 0);
    }
    return s;
  }

  function rng(seed) {
    let t = seed >>> 0;
    return () => { t += 0x6D2B79F5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
  }

  function kandidaten() { return RECEPTEN.filter(r => r.type === 'diner' || r.type === 'restje').map(r => r.id); }

  // ---------- weekmenu plannen ----------
  function plan(dagenIn, ctxIn, seed = 1) {
    const rnd = rng(seed);
    const jitter = {};
    for (const id of kandidaten()) jitter[id] = rnd() * 2.5;
    const ctx = { ...ctxIn, jitter };
    const dagen = dagenIn.map(d => ({ ...d, recept: d.vast ? d.recept : null }));
    const kand = kandidaten();
    const inGebruik = () => new Set(dagen.map(d => d.recept).filter(Boolean));

    // gulzige opbouw, dag voor dag
    for (let i = 0; i < dagen.length; i++) {
      if (dagen[i].vast) continue;
      let best = null, bestS = Infinity;
      const gebruikt = inGebruik();
      for (const id of kand) {
        if (gebruikt.has(id)) continue;
        dagen[i].recept = id;
        const s = score(dagen, ctx, { gedeeltelijk: true });
        if (s < bestS) { bestS = s; best = id; }
      }
      dagen[i].recept = best;
    }
    // lokaal verbeteren: vervangen en wisselen
    let huidig = score(dagen, ctx);
    for (let ronde = 0; ronde < 3; ronde++) {
      let verbeterd = false;
      for (let i = 0; i < dagen.length; i++) {
        if (dagen[i].vast) continue;
        for (const id of kand) {
          if (inGebruik().has(id)) continue;
          const oud = dagen[i].recept;
          dagen[i].recept = id;
          const s = score(dagen, ctx);
          if (s < huidig - 0.01) { huidig = s; verbeterd = true; } else dagen[i].recept = oud;
        }
        for (let j = i + 1; j < dagen.length; j++) {
          if (dagen[j].vast) continue;
          [dagen[i].recept, dagen[j].recept] = [dagen[j].recept, dagen[i].recept];
          const s = score(dagen, ctx);
          if (s < huidig - 0.01) { huidig = s; verbeterd = true; }
          else [dagen[i].recept, dagen[j].recept] = [dagen[j].recept, dagen[i].recept];
        }
      }
      if (!verbeterd) break;
    }
    return dagen;
  }

  // Alternatieven voor één dag, met het effect op de balans
  function alternatieven(dagen, index, ctxIn) {
    const ctx = { ...ctxIn, jitter: {} };
    const gebruikt = new Set(dagen.map((d, i) => i !== index && d.recept).filter(Boolean));
    const out = [];
    for (const id of kandidaten()) {
      if (gebruikt.has(id) || id === dagen[index].recept) continue;
      const proef = dagen.map((d, i) => i === index ? { ...d, recept: id } : d);
      out.push({ id, score: score(proef, ctx), aandeel: weekBalans(proef).aandeel });
    }
    return out.sort((a, b) => a.score - b.score).slice(0, 6);
  }

  // Waarom staat dit gerecht hier?
  function uitleg(dagen, index, al, ctx) {
    const d = dagen[index], st = receptStats(d.recept), r = [];
    if (d.vast) r.push('Door jou vastgezet.');
    const urgent = al.perDag[index].gebruikt.filter(u => u.dl <= URGENT_DAGEN && u.recept === d.recept);
    const namen = [...new Set(urgent.map(u => `${ING[u.ing].naam.toLowerCase()} (${thtTekst(u.dl)})`))];
    if (namen.length) r.push(`Maakt bijna-verlopen voorraad op: ${namen.join(', ')}.`);
    const andere = al.perDag[index].gebruikt.filter(u => u.dl > URGENT_DAGEN && u.recept === d.recept);
    if (andere.length) r.push(`Gebruikt ook wat er al ligt: ${[...new Set(andere.map(u => ING[u.ing].naam.toLowerCase()))].join(', ')}.`);
    if (st.soort === 'plantaardig') r.push(`Plantaardige eiwitbron (${Math.round(st.eiwit)} g eiwit per portie): helpt het 60%-doel.`);
    else if (st.soort === 'gemengd') r.push(`Half plantaardig, half dierlijk: een tussenstap die gasten makkelijk accepteren.`);
    else r.push(`Dierlijke eiwitbron; met de plantaardige dagen blijft de week in balans.`);
    const vorig = index > 0 && dagen[index - 1].recept ? receptStats(dagen[index - 1].recept) : null;
    if (vorig && vorig.hoofd !== st.hoofd) r.push('Andere hoofdcomponent dan de dag ervoor (variatie).');
    return r;
  }

  function thtTekst(dl) {
    if (dl < 0) return `${-dl} ${-dl === 1 ? 'dag' : 'dagen'} over datum`;
    if (dl === 0) return 'THT vandaag';
    if (dl === 1) return 'THT morgen';
    return `THT over ${dl} dagen`;
  }

  // ---------- restjes-suggesties ----------
  function suggesties(al, loc, max = 5) {
    const urgent = al.rest.filter(v => v.over > 20 && v.dl >= 0 && v.dl <= URGENT_DAGEN);
    if (!urgent.length) return [];
    const beschikbaar = {};
    for (const v of al.rest) if (v.over > 0 && v.dl >= 0) beschikbaar[v.ing] = (beschikbaar[v.ing] || 0) + v.over;
    const porties = loc.bewoners;
    const res = [];
    for (const r of RECEPTEN) {
      let waarde = 0; const gebruikt = []; let kan = true;
      for (const [k, g] of Object.entries(r.ing)) {
        if (ING[k].alleenRest && (beschikbaar[k] || 0) < g * 2) { kan = false; break; }
        const u = urgent.filter(v => v.ing === k);
        if (u.length) {
          const tot = u.reduce((s, v) => s + v.over, 0);
          const neem = Math.min(tot, g * porties);
          waarde += neem / 1000 * ING[k].prijs + 0.5;
          gebruikt.push({ ing: k, gram: neem, dl: Math.min(...u.map(v => v.dl)) });
        }
      }
      if (kan && gebruikt.length) res.push({ id: r.id, waarde, gebruikt });
    }
    return res.sort((a, b) => b.waarde - a.waarde).slice(0, max);
  }

  // ---------- bestellijst ----------
  function bestellijst(al) {
    const tot = {};
    for (const pd of al.perDag) for (const [k, g] of Object.entries(pd.tekort)) tot[k] = (tot[k] || 0) + g;
    const regels = [];
    for (const [k, g] of Object.entries(tot)) {
      const [id, extra] = k.split(':');
      const i = ING[id];
      if (i.alleenRest) continue;
      const pakken = Math.ceil(g / i.verpakking - 0.02);
      regels.push({
        key: k, id, naam: i.naam + (extra === 'halal' ? ' (halal)' : ''), cat: i.cat,
        nodig: g, pakken, verpakNaam: i.verpakNaam, besteld: pakken * i.verpakking,
        kosten: pakken * i.verpakking / 1000 * i.prijs * (extra === 'halal' ? 1.1 : 1)
      });
    }
    const uitVoorraad = Object.values(al.perDag).flatMap(pd => pd.gebruikt)
      .reduce((s, u) => s + u.gram / 1000 * ING[u.ing].prijs, 0);
    return { regels: regels.sort((a, b) => a.cat.localeCompare(b.cat) || a.naam.localeCompare(b.naam)), uitVoorraad };
  }

  function broodAdvies(dagen, al, aannames) {
    const sneetjes = dagen.reduce((s, d) => s + d.eters * aannames.sneetjesPerDag, 0);
    const nodig = sneetjes / aannames.sneetjesPerBrood;
    const inHuis = al.rest.filter(v => v.ing === 'brood' && v.dl >= 0).reduce((s, v) => s + v.over, 0) / ING.brood.verpakking;
    return { sneetjes, nodig, inHuis, bestellen: Math.max(0, Math.ceil(nodig - inHuis)) };
  }

  function fmtGram(g, id) {
    const i = ING[id];
    if (i && i.perStuk) return `${Math.round(g / i.perStuk)} st`;
    const eenheid = i && i.vloeibaar ? ['ml', 'l'] : ['g', 'kg'];
    return g >= 1000 ? `${(g / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 1 })} ${eenheid[1]}` : `${Math.round(g)} ${eenheid[0]}`;
  }
  function euro(x) { return x.toLocaleString('nl-NL', { style: 'currency', currency: 'EUR' }); }

  const api = { ING, RECEPTEN, BY_ID, URGENT_DAGEN, iso, parse, addDays, dagenTussen, receptStats, behoefte, dieetNotities,
    toewijzen, weekBalans, score, plan, alternatieven, uitleg, thtTekst, suggesties, bestellijst, broodAdvies, fmtGram, euro };
  root.KokEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
