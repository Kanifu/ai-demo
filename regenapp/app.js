/* Buienplanner — statische webapp, alleen vrije bronnen zonder sleutel.
 * Radar (gemeten, ~2 uur terug): RainViewer
 * Verwachting (model, tot 8 uur vooruit): Open-Meteo
 * Kaart: OpenStreetMap / CARTO, plaatsnamen: Open-Meteo Geocoding
 */
'use strict';
(() => {
  const OM_URL = 'https://api.open-meteo.com/v1/forecast';
  const GEO_URL = 'https://geocoding-api.open-meteo.com/v1/search';
  const RV_URL = 'https://api.rainviewer.com/public/weather-maps.json';
  const Q = 900;               // kwartier in seconden
  const HORIZON = 8 * 3600;    // 8 uur vooruit
  const WET = 0.2;             // mm/u: vanaf hier tellen we het als "nat"
  const RADAR_MAX_NATIVE_ZOOM = 7;

  // Kleurschaal in mm per uur (zelfde in licht en donker thema; SVG-attributen kennen geen CSS-variabelen)
  const RAIN_SCALE = [
    [0.2, '#a9d6f5', 'zeer licht'], [1, '#5aa9e6', 'licht'], [2.5, '#2a74c9', 'matig'],
    [5, '#1c3f9e', 'flink'], [10, '#6a2c91', 'zwaar'], [20, '#b0236b', 'zeer zwaar'],
  ];
  const SNOW_SCALE = [[0.2, '#d8c9f0', 'lichte sneeuw'], [1, '#a98bd6', 'sneeuw'], [3, '#7a55b8', 'veel sneeuw']];

  const $ = (s, el = document) => el.querySelector(s);
  const nowS = () => Date.now() / 1000;
  const fmtT = (t) => new Date(t * 1000).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  const fmtN = (n, d = 1) => Number(n).toLocaleString('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d });
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let statusTimer;
  function status(msg, ms = 4000) {
    const el = $('#status');
    el.textContent = msg;
    clearTimeout(statusTimer);
    if (msg && ms) statusTimer = setTimeout(() => { el.textContent = ''; }, ms);
  }
  function relDur(sec) {
    const neg = sec < 0; sec = Math.abs(Math.round(sec / 60));
    const h = Math.floor(sec / 60), m = sec % 60;
    const s = (h ? `${h} u ` : '') + (m || !h ? `${m} min` : '');
    return (neg ? '−' : '+') + s.trim();
  }
  function colorFor(mmh, snow) {
    if (!(mmh >= WET)) return null;
    const sc = snow ? SNOW_SCALE : RAIN_SCALE;
    let pick = sc[0];
    for (const s of sc) if (mmh >= s[0]) pick = s;
    return { color: pick[1], label: pick[2] };
  }
  function km(a, b) {
    const R = 6371, toR = Math.PI / 180;
    const dLat = (b.lat - a.lat) * toR, dLon = (b.lon - a.lon) * toR;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  /* ---------- Open-Meteo ---------- */
  async function omFetch(points, { past = 0, fc = 40, minutely = 'precipitation,snowfall', hourly = '' } = {}, signal) {
    const lat = points.map((p) => p.lat.toFixed(4)).join(',');
    const lon = points.map((p) => p.lon.toFixed(4)).join(',');
    let url = `${OM_URL}?latitude=${lat}&longitude=${lon}&minutely_15=${minutely}` +
      `&past_minutely_15=${past}&forecast_minutely_15=${fc}&timeformat=unixtime&timezone=GMT`;
    if (hourly) url += `&hourly=${hourly}&past_hours=3&forecast_hours=11`;
    const r = await fetch(url, { signal });
    if (!r.ok) {
      let reason = '';
      try { reason = (await r.json()).reason || ''; } catch (e) { /* leeg */ }
      throw new Error(`Open-Meteo gaf een fout (${r.status}) ${reason}`);
    }
    const j = await r.json();
    lastModelFetch = nowS();
    updateSourceTimes();
    return Array.isArray(j) ? j : [j];
  }
  let lastModelFetch = null;

  /* ---------- Kaart ---------- */
  const map = L.map('map', { zoomControl: true, worldCopyJump: true, minZoom: 3, maxZoom: 18 }).setView([52.2, 5.4], 7);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, className: 'basemap',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bijdragers',
  }).addTo(map);
  map.attributionControl.addAttribution('Radar: <a href="https://www.rainviewer.com/">RainViewer</a> · Model: <a href="https://open-meteo.com/">Open-Meteo</a>');
  map.createPane('rain'); map.getPane('rain').style.zIndex = 350;
  map.createPane('route'); map.getPane('route').style.zIndex = 450;

  /* ---------- Tijdlijn (radar verleden + model toekomst) ---------- */
  const radar = { host: '', frames: [], layers: new Map(), fetchedAt: null };
  let frames = [];
  let frameIdx = 0;

  async function loadRadar() {
    try {
      const r = await fetch(RV_URL, { cache: 'no-store' });
      const j = await r.json();
      radar.host = j.host;
      radar.frames = (j.radar && j.radar.past) || [];
      radar.fetchedAt = nowS();
    } catch (e) {
      radar.frames = [];
      status('Radarbeelden konden niet worden geladen. Alleen de modelverwachting is beschikbaar.', 7000);
    }
  }

  function buildFrames() {
    const prevT = frames[frameIdx] && frames[frameIdx].t;
    const prevType = frames[frameIdx] && frames[frameIdx].type;
    frames = radar.frames.map((f) => ({ type: 'radar', t: f.time, path: f.path }));
    const start = Math.ceil(nowS() / Q) * Q;
    for (let t = start; t <= start + HORIZON; t += Q) frames.push({ type: 'model', t });
    const slider = $('#tijd');
    slider.max = frames.length - 1;
    const nRadar = radar.frames.length;
    // "nu"-markering
    const pct = frames.length > 1 ? (Math.max(nRadar - 0.5, 0) / (frames.length - 1)) * 100 : 0;
    $('#tick-nu').style.left = `${pct}%`;
    // positie behouden, anders laatste radarbeeld (= meest recente meting)
    let idx = nRadar ? nRadar - 1 : 0;
    if (prevT) {
      const same = frames.findIndex((f) => f.type === prevType && Math.abs(f.t - prevT) < Q / 2);
      if (same >= 0) idx = same;
    }
    showFrame(idx);
  }

  function radarLayer(f) {
    if (!radar.layers.has(f.path)) {
      const layer = L.tileLayer(`${radar.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`, {
        pane: 'rain', opacity: 0, maxNativeZoom: RADAR_MAX_NATIVE_ZOOM, maxZoom: 19, tileSize: 256,
      });
      radar.layers.set(f.path, layer);
    }
    return radar.layers.get(f.path);
  }

  function showFrame(idx) {
    frameIdx = Math.max(0, Math.min(idx, frames.length - 1));
    const f = frames[frameIdx];
    const slider = $('#tijd');
    slider.value = frameIdx;
    if (!f) return;
    const badge = $('#frame-badge');
    const rel = f.t - nowS();
    if (f.type === 'radar') {
      badge.textContent = 'Gemeten · radar';
      badge.className = 'badge measured';
      const layer = radarLayer(f);
      if (!map.hasLayer(layer)) layer.addTo(map);
      layer.setOpacity(0.75);
      radar.layers.forEach((l) => { if (l !== layer) l.setOpacity(0); });
      // volgende alvast laden
      const nxt = frames[frameIdx + 1];
      if (nxt && nxt.type === 'radar') { const nl = radarLayer(nxt); if (!map.hasLayer(nl)) nl.addTo(map); }
      if (map.hasLayer(grid.layer)) map.removeLayer(grid.layer);
    } else {
      badge.textContent = 'Verwachting · model';
      badge.className = 'badge model';
      radar.layers.forEach((l) => l.setOpacity(0));
      if (!map.hasLayer(grid.layer)) grid.layer.addTo(map);
      paintGrid(f.t);
    }
    $('#frame-tijd').textContent = fmtT(f.t);
    $('#frame-rel').textContent = Math.abs(rel) < 300 ? '(nu)' : `(${relDur(rel)})`;
    slider.setAttribute('aria-valuetext', `${f.type === 'radar' ? 'Gemeten radar' : 'Modelverwachting'} ${fmtT(f.t)}, ${relDur(rel)}`);
    updateLegend(f.type);
  }

  function updateLegend(type) {
    const list = $('#legenda-schaal');
    if (type === 'radar') {
      $('#legenda-titel').textContent = 'Gemeten radar (RainViewer)';
      list.innerHTML = '<li><i style="background:#9be1ff"></i>licht</li><li><i style="background:#0f78c2"></i>matig</li>' +
        '<li><i style="background:#ffd000"></i>zwaar</li><li><i style="background:#ff2a00"></i>zeer zwaar</li>';
      $('#legenda-noot').textContent = map.getZoom() > RADAR_MAX_NATIVE_ZOOM
        ? 'Je zoomt verder in dan de radar fijn is: het beeld wordt alleen vergroot (~0,75 km per punt).'
        : 'Meting van de afgelopen ~2 uur, per 10 minuten.';
    } else {
      $('#legenda-titel').textContent = 'Verwachting (model), mm per uur';
      list.innerHTML = RAIN_SCALE.map((s) => `<li><i style="background:${s[1]}"></i>${s[2]} ≥${fmtN(s[0], s[0] < 1 ? 1 : 0)}</li>`).join('') +
        `<li><i style="background:${SNOW_SCALE[1][1]}"></i>sneeuw</li>`;
      $('#legenda-noot').textContent = grid.note || 'Elk vlak is één modelpunt. Fijner dan ~2 km plaatst geen model een bui.';
    }
  }

  // Afspelen
  let playTimer = null;
  function setPlaying(on) {
    const btn = $('#btn-play');
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? 'Pauzeren' : 'Afspelen');
    $('#play-icon').innerHTML = on ? '<path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/>' : '<path d="M8 5v14l11-7z" fill="currentColor"/>';
    clearInterval(playTimer);
    if (on) {
      playTimer = setInterval(() => showFrame(frameIdx >= frames.length - 1 ? 0 : frameIdx + 1), reducedMotion ? 1500 : 700);
    }
  }
  $('#btn-play').addEventListener('click', () => setPlaying($('#btn-play').getAttribute('aria-pressed') !== 'true'));
  $('#tijd').addEventListener('input', (e) => { setPlaying(false); showFrame(+e.target.value); });

  /* ---------- Modelraster op de kaart ---------- */
  const grid = { key: null, cells: [], layer: L.layerGroup(), tIndex: new Map(), ctrl: null, note: '' };
  const STEPS = [0.02, 0.03, 0.04, 0.05, 0.06, 0.08, 0.1, 0.12, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.75, 1, 1.5, 2, 3, 5];
  const nice = (x) => STEPS.find((s) => s >= x - 1e-9) || 5;

  async function refreshGrid() {
    const z = map.getZoom();
    if (z < 5) {
      grid.layer.clearLayers(); grid.cells = []; grid.key = null;
      grid.note = 'Zoom verder in (land of regio) om de verwachting op de kaart te zien.';
      updateLegend(frames[frameIdx] && frames[frameIdx].type);
      return;
    }
    const b = map.getBounds().pad(0.05);
    const midLat = map.getCenter().lat;
    let step = nice(Math.max((b.getNorth() - b.getSouth()) / 18, 0.02));
    let lonStep, lat0, lon0, rows, cols;
    for (;;) {
      lonStep = nice(step / Math.max(Math.cos(midLat * Math.PI / 180), 0.2));
      lat0 = Math.floor(b.getSouth() / step) * step;
      lon0 = Math.floor(b.getWest() / lonStep) * lonStep;
      rows = Math.ceil((b.getNorth() - lat0) / step);
      cols = Math.ceil((b.getEast() - lon0) / lonStep);
      if (rows * cols <= 320 || step >= 5) break;
      step = nice(step * 1.01);
    }
    const key = [step, lonStep, lat0.toFixed(3), lon0.toFixed(3), rows, cols, Math.floor(nowS() / Q)].join('|');
    if (key === grid.key) return;
    grid.key = key;
    const pts = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const la = lat0 + (r + 0.5) * step, lo = lon0 + (c + 0.5) * lonStep;
        if (la > -85 && la < 85) pts.push({ lat: la, lon: ((lo + 540) % 360) - 180, rawLon: lo });
      }
    }
    if (grid.ctrl) grid.ctrl.abort();
    grid.ctrl = new AbortController();
    const kmCell = step * 111;
    grid.note = kmCell <= 2.5
      ? 'Vlakken van ~2 km: grover kan de verwachting niet. Inzoomen maakt het niet nauwkeuriger.'
      : `Grof overzicht: elk vlak ≈ ${Math.round(kmCell)} km en toont één modelpunt. Buien tussen de punten kunnen ontbreken. Zoom in voor detail tot ~2 km.`;
    status('Verwachting voor dit kaartbeeld laden…', 0);
    try {
      const chunks = [];
      for (let i = 0; i < pts.length; i += 100) chunks.push(pts.slice(i, i + 100));
      const results = (await Promise.all(chunks.map((ch) => omFetch(ch, { past: 0, fc: 40 }, grid.ctrl.signal)))).flat();
      grid.layer.clearLayers();
      grid.cells = results.map((res, i) => {
        const p = pts[i];
        const rect = L.rectangle([[p.lat - step / 2, p.rawLon - lonStep / 2], [p.lat + step / 2, p.rawLon + lonStep / 2]], {
          pane: 'rain', stroke: false, fillOpacity: 0, interactive: false,
        }).addTo(grid.layer);
        return { rect, precip: res.minutely_15.precipitation, snow: res.minutely_15.snowfall };
      });
      grid.tIndex = new Map((results[0] ? results[0].minutely_15.time : []).map((t, i) => [t, i]));
      status('');
      const f = frames[frameIdx];
      if (f && f.type === 'model') paintGrid(f.t);
      updateLegend(f && f.type);
    } catch (e) {
      if (e.name === 'AbortError') return;
      grid.key = null;
      status(`Verwachting kon niet geladen worden: ${e.message}`, 7000);
    }
  }

  function paintGrid(t) {
    const i = grid.tIndex.get(t);
    for (const c of grid.cells) {
      const mm = i == null ? null : c.precip[i];
      const col = mm == null ? null : colorFor(mm * 4, c.snow[i] > 0);
      c.rect.setStyle(col ? { fillColor: col.color, fillOpacity: 0.6 } : { fillOpacity: 0 });
    }
  }

  let gridTimer;
  map.on('moveend', () => { clearTimeout(gridTimer); gridTimer = setTimeout(refreshGrid, 600); });
  map.on('zoomend', () => updateLegend(frames[frameIdx] && frames[frameIdx].type));

  /* ---------- Puntverwachting ---------- */
  let pointMarker = null;
  let pointCtrl = null;
  let pointLoaded = false;

  async function loadPoint(lat, lon, name) {
    selectTab('plek');
    if (pointMarker) pointMarker.setLatLng([lat, lon]);
    else pointMarker = L.marker([lat, lon], { keyboard: false, title: 'Gekozen plek' }).addTo(map);
    $('#plek-leeg').hidden = true;
    $('#plek-inhoud').hidden = false;
    $('#plek-naam').textContent = name || 'Gekozen plek';
    $('#plek-coords').textContent = `${fmtN(lat, 3)}° ${lat >= 0 ? 'N' : 'Z'}, ${fmtN(Math.abs(lon), 3)}° ${lon >= 0 ? 'O' : 'W'}`;
    $('#plek-samenvatting').textContent = 'Verwachting laden…';
    if (pointCtrl) pointCtrl.abort();
    pointCtrl = new AbortController();
    const dLat = 0.03, dLon = 0.03 / Math.max(Math.cos(lat * Math.PI / 180), 0.2);
    const pts = [{ lat, lon }, { lat: lat + dLat, lon }, { lat: lat - dLat, lon }, { lat, lon: lon + dLon }, { lat, lon: lon - dLon }];
    try {
      const res = await omFetch(pts, { past: 8, fc: 40, minutely: 'precipitation,snowfall,temperature_2m', hourly: 'precipitation_probability' }, pointCtrl.signal);
      renderPoint({ lat, lon }, res);
      pointLoaded = true;
    } catch (e) {
      if (e.name === 'AbortError') return;
      $('#plek-samenvatting').textContent = `De verwachting kon niet worden opgehaald. ${e.message}`;
    }
  }

  function renderPoint(req, res) {
    const c = res[0];
    const m = c.minutely_15;
    const now = nowS();
    const nowQ = Math.floor(now / Q) * Q;
    const rows = [];
    for (let i = 0; i < m.time.length; i++) {
      const t = m.time[i];
      if (t < nowQ - 2 * 3600 || t > nowQ + HORIZON) continue;
      const here = (m.precipitation[i] || 0) * 4;
      const near = Math.max(...res.map((r) => (r.minutely_15.precipitation[i] || 0) * 4));
      const snow = (m.snowfall[i] || 0) > 0;
      rows.push({ t, here, near, snow, temp: m.temperature_2m ? m.temperature_2m[i] : null, past: t < nowQ });
    }
    const probAt = (t) => {
      const h = c.hourly; if (!h) return null;
      const k = h.time.findIndex((ht) => t >= ht && t < ht + 3600);
      return k >= 0 ? h.precipitation_probability[k] : null;
    };
    rows.forEach((r) => { r.prob = probAt(r.t); });

    $('#plek-samenvatting').textContent = summarize(rows.filter((r) => !r.past));
    $('#plek-grafiek').innerHTML = chartSVG(rows, nowQ, c.hourly);
    $('#plek-tabel').innerHTML = '<thead><tr><th scope="col">Tijd</th><th scope="col">Hier (mm/u)</th><th scope="col">Max ~3 km</th><th scope="col">Kans</th><th scope="col">Soort</th></tr></thead><tbody>' +
      rows.map((r) => `<tr class="${r.past ? 'past' : ''}"><td>${fmtT(r.t)}${r.past ? ' <small>(model, verleden)</small>' : ''}</td><td>${fmtN(r.here)}</td><td>${fmtN(r.near)}</td><td>${r.prob == null ? '–' : r.prob + '%'}</td><td>${r.here >= WET || r.near >= WET ? (r.snow ? 'sneeuw' : 'regen') : '–'}</td></tr>`).join('') + '</tbody>';

    // Betrouwbaarheid
    const items = [];
    const dist = km(req, { lat: c.latitude, lon: c.longitude });
    items.push(`<li>Het model rekent voor een punt op <strong>${fmtN(dist, dist < 10 ? 1 : 0)} km</strong> van de gekozen plek. ${dist > 4 ? '<span class="level laag">Dat is grof:</span> hier is alleen een wereldwijd model beschikbaar.' : 'Dat is voor een weermodel fijn.'}</li>`);
    items.push(`<li>Modeldetail in deze regio (indicatie): <strong>${regionRes(req.lat, req.lon)}</strong>.</li>`);
    const fut = rows.filter((r) => !r.past);
    const sumHere = fut.reduce((a, r) => a + r.here, 0), sumNear = fut.reduce((a, r) => a + r.near, 0);
    const spread = sumNear - sumHere;
    let lvl;
    if (sumNear < WET) lvl = '<span class="level goed">laag</span>: het model ziet nergens in de buurt neerslag.';
    else if (spread < 0.25 * sumNear + 0.5) lvl = '<span class="level goed">beperkt</span>: in de omgeving verwacht het model ongeveer hetzelfde.';
    else lvl = '<span class="level matig">groot</span>: op een paar kilometer afstand verwacht het model duidelijk meer. Een bui kan dus net wel of net niet over je heen trekken.';
    items.push(`<li>Ruimtelijke onzekerheid: ${lvl}</li>`);
    items.push('<li>Timing: tot ~2 uur vooruit valt het tijdstip vaak binnen een half uur. Verder vooruit kan een bui een uur of meer eerder of later komen, of ergens anders vallen.</li>');
    if (rows.some((r) => r.past)) items.push('<li>Het grijze deel links is de <em>modelberekening</em> voor de afgelopen 2 uur, geen meting. Kijk voor de meting naar de radar op de kaart.</li>');
    if (Math.abs(req.lat) > 60 || req.lat < 35 || req.lon < -30 || req.lon > 45) items.push('<li>Buiten Midden-Europa en Noord-Amerika zijn kwartierwaarden afgeleid uit uurwaarden, dus minder precies.</li>');
    $('#plek-betrouwbaarheid').innerHTML = items.join('');
  }

  function regionRes(lat, lon) {
    if (lat > 45 && lat < 56.5 && lon > -2 && lon < 17) return '~1–2 km (o.a. KNMI HARMONIE, DWD ICON-D2)';
    if (lat > 35 && lat < 72 && lon > -25 && lon < 45) return '~2–7 km (Europese regiomodellen)';
    if (lat > 21 && lat < 53 && lon > -135 && lon < -60) return '~3 km (NOAA HRRR, VS)';
    return '~9–25 km (wereldwijde modellen zoals ECMWF en GFS)';
  }

  function summarize(fut) {
    if (!fut.length) return 'Geen verwachting beschikbaar.';
    const wet = (r) => r.here >= WET;
    const kind = (rs) => (rs.some((r) => r.snow && wet(r)) ? 'sneeuw' : 'regen');
    const ADJ = { 'zeer licht': 'zeer lichte', licht: 'lichte', matig: 'matige', flink: 'flinke', zwaar: 'zware', 'zeer zwaar': 'zeer zware' };
    const word = (mmh) => (colorFor(mmh, false) || { label: 'zeer licht' }).label;
    const adj = (mmh) => ADJ[word(mmh)];
    const firstWet = fut.findIndex(wet);
    const nearOnly = fut.find((r) => !wet(r) && r.near >= WET);
    if (firstWet < 0) {
      return nearOnly
        ? `Hier waarschijnlijk droog tot ${fmtT(fut[fut.length - 1].t)}, maar het model ziet rond ${fmtT(nearOnly.t)} wel buien binnen ~3 km.`
        : `Volgens het model de komende 8 uur droog hier (tot ${fmtT(fut[fut.length - 1].t)}).`;
    }
    if (firstWet === 0) {
      const dry = fut.findIndex((r) => !wet(r));
      const peak = Math.max(...fut.slice(0, dry < 0 ? fut.length : dry).map((r) => r.here));
      return dry < 0
        ? `Nu ${kind(fut)} (${word(peak)}), en volgens het model blijft het de komende 8 uur nat.`
        : `Nu ${adj(peak)} ${kind(fut.slice(0, dry))}. Droog vanaf ongeveer ${fmtT(fut[dry].t)}.`;
    }
    const spell = [];
    for (let i = firstWet; i < fut.length && wet(fut[i]); i++) spell.push(fut[i]);
    const peak = Math.max(...spell.map((r) => r.here));
    const end = fut[firstWet + spell.length];
    return `Droog tot ongeveer ${fmtT(fut[firstWet].t)}, daarna ${adj(peak)} ${kind(spell)} (tot ${fmtN(peak)} mm/u)` +
      (end ? ` tot ongeveer ${fmtT(end.t)}.` : '.');
  }

  function chartSVG(rows, nowQ, hourly) {
    const W = 640, H = 210, L0 = 34, R0 = 36, T0 = 12, B0 = 28;
    const iw = W - L0 - R0, ih = H - T0 - B0;
    const n = rows.length || 1;
    const bw = iw / n;
    const maxV = Math.max(2, ...rows.map((r) => r.near));
    const yMax = [2, 4, 8, 15, 30, 60].find((v) => v >= maxV) || Math.ceil(maxV);
    const y = (v) => T0 + ih - (v / yMax) * ih;
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Neerslag per kwartier, van 2 uur geleden tot 8 uur vooruit. Gebruik 'Toon als tabel' voor de waarden.">`;
    const pastN = rows.filter((r) => r.past).length;
    if (pastN) s += `<rect x="${L0}" y="${T0}" width="${pastN * bw}" height="${ih}" fill="currentColor" opacity=".06"/>` +
      `<text x="${L0 + 4}" y="${T0 + 12}">model, verleden</text>`;
    // rasterlijnen
    for (const v of [0, yMax / 2, yMax]) {
      s += `<line x1="${L0}" x2="${W - R0}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" opacity=".15"/>` +
        `<text x="${L0 - 6}" y="${y(v) + 4}" text-anchor="end">${fmtN(v, v % 1 ? 1 : 0)}</text>`;
    }
    s += `<text x="4" y="${T0 + 4}" font-size="10">mm/u</text><text x="${W - 2}" y="${T0 + 4}" text-anchor="end" font-size="10">kans</text>`;
    s += `<text x="${W - R0 + 6}" y="${y(yMax) + 4}">100%</text><text x="${W - R0 + 6}" y="${y(0) + 4}">0%</text>`;
    rows.forEach((r, i) => {
      const x = L0 + i * bw;
      if (r.near >= 0.05) s += `<rect x="${x + 1}" y="${y(r.near)}" width="${bw - 2}" height="${y(0) - y(r.near)}" fill="${r.snow ? '#8e6cc7' : '#2a74c9'}" opacity=".28"/>`;
      if (r.here >= 0.05) s += `<rect x="${x + 1}" y="${y(r.here)}" width="${bw - 2}" height="${y(0) - y(r.here)}" fill="${r.snow ? '#8e6cc7' : '#2a74c9'}"${r.past ? ' opacity=".55"' : ''}/>`;
      const d = new Date(r.t * 1000);
      if (d.getMinutes() === 0 && d.getHours() % 2 === 0) {
        s += `<text x="${x}" y="${H - 8}" text-anchor="middle">${fmtT(r.t)}</text><line x1="${x}" x2="${x}" y1="${y(0)}" y2="${y(0) + 4}" stroke="currentColor" opacity=".4"/>`;
      }
    });
    // kans (stappenlijn per uur)
    if (hourly && rows.length) {
      const t0 = rows[0].t, tEnd = rows[rows.length - 1].t + Q;
      const xt = (t) => L0 + ((t - t0) / (tEnd - t0)) * iw;
      const yp = (p) => T0 + ih - (p / 100) * ih;
      let d = '';
      hourly.time.forEach((ht, k) => {
        const a = Math.max(ht, t0), b = Math.min(ht + 3600, tEnd);
        if (b <= a) return;
        const p = hourly.precipitation_probability[k];
        if (p == null) return;
        d += `${d ? 'L' : 'M'}${xt(a).toFixed(1)},${yp(p).toFixed(1)}L${xt(b).toFixed(1)},${yp(p).toFixed(1)}`;
      });
      if (d) s += `<path d="${d}" fill="none" stroke="#b5651d" stroke-width="2" stroke-dasharray="5 4"/>`;
    }
    // nu-lijn
    const nowX = L0 + (rows.findIndex((r) => r.t === nowQ) >= 0 ? rows.findIndex((r) => r.t === nowQ) : pastN) * bw;
    s += `<line x1="${nowX}" x2="${nowX}" y1="${T0}" y2="${y(0)}" stroke="currentColor" stroke-width="1.5"/><text x="${nowX + 4}" y="${T0 + 26}" font-weight="600">nu</text>`;
    s += `<line x1="${L0}" x2="${W - R0}" y1="${y(0)}" y2="${y(0)}" stroke="currentColor" opacity=".5"/>`;
    return s + '</svg>';
  }

  /* ---------- Tochtplanner ---------- */
  const route = { pts: [], drawing: false, line: null, vertexLayer: L.layerGroup().addTo(map), sampleLayer: L.layerGroup().addTo(map), result: null };

  function speed() {
    const v = $('#vervoer').value;
    if (v === 'eigen') return Math.max(1, parseFloat($('#eigen-snelheid').value) || 15);
    return parseFloat(v);
  }
  function routeLength(pts = route.pts) {
    let d = 0;
    for (let i = 1; i < pts.length; i++) d += km(pts[i - 1], pts[i]);
    return d;
  }
  function redrawRoute() {
    const ll = route.pts.map((p) => [p.lat, p.lon]);
    if (route.line) { route.line.setLatLngs(ll); route.casing.setLatLngs(ll); }
    else {
      route.casing = L.polyline(ll, { pane: 'route', color: '#ffffff', weight: 9, opacity: 0.9, interactive: false }).addTo(map);
      route.line = L.polyline(ll, { pane: 'route', color: '#e8590c', weight: 5, opacity: 1, interactive: false }).addTo(map);
    }
    route.vertexLayer.clearLayers();
    if (route.pts.length <= 60) {
      route.pts.forEach((p, i) => L.circleMarker([p.lat, p.lon], {
        pane: 'route', radius: i === 0 || i === route.pts.length - 1 ? 7 : 4, color: '#fff', weight: 2,
        fillColor: i === 0 ? '#2f6b3a' : '#e8590c', fillOpacity: 1, interactive: false,
      }).addTo(route.vertexLayer));
    }
    route.sampleLayer.clearLayers();
    route.result = null;
    $('#route-resultaat').innerHTML = '';
    updateRouteInfo();
  }
  function updateRouteInfo() {
    const n = route.pts.length;
    $('#btn-undo').disabled = !n || !route.drawing;
    $('#btn-wis').disabled = !n;
    $('#btn-bereken').disabled = n < 2;
    if (n < 2) { $('#route-info').textContent = n ? 'Kies nog minstens één punt.' : 'Nog geen route.'; return; }
    const len = routeLength(), dur = len / speed();
    const h = Math.floor(dur), m = Math.round((dur - h) * 60);
    $('#route-info').textContent = `Route: ${fmtN(len)} km · ongeveer ${h ? h + ' u ' : ''}${m} min onderweg.` +
      (dur > 7.5 ? ' Let op: langer dan de verwachting reikt (8 uur).' : '');
  }
  function setDrawing(on) {
    route.drawing = on;
    const btn = $('#btn-teken');
    btn.setAttribute('aria-pressed', String(on));
    btn.textContent = on ? 'Klaar' : (route.pts.length ? 'Route aanpassen' : 'Teken route');
    $('#teken-hint').hidden = !on;
    document.body.classList.toggle('drawing', on);
    updateRouteInfo();
    if (on) status('Tik punten op de kaart om je route te tekenen.', 5000);
  }
  $('#btn-teken').addEventListener('click', () => setDrawing(!route.drawing));
  $('#btn-undo').addEventListener('click', () => { route.pts.pop(); redrawRoute(); });
  $('#btn-wis').addEventListener('click', () => { route.pts = []; redrawRoute(); setDrawing(false); });
  $('#vervoer').addEventListener('change', () => { $('#eigen-wrap').hidden = $('#vervoer').value !== 'eigen'; updateRouteInfo(); $('#route-resultaat').innerHTML = ''; });
  $('#eigen-snelheid').addEventListener('input', updateRouteInfo);

  $('#gpx').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const xml = new DOMParser().parseFromString(await file.text(), 'application/xml');
      let nodes = [...xml.getElementsByTagName('trkpt')];
      if (!nodes.length) nodes = [...xml.getElementsByTagName('rtept')];
      let pts = nodes.map((n) => ({ lat: parseFloat(n.getAttribute('lat')), lon: parseFloat(n.getAttribute('lon')) }))
        .filter((p) => isFinite(p.lat) && isFinite(p.lon));
      if (pts.length < 2) throw new Error('geen route of track gevonden');
      if (pts.length > 1500) { const k = Math.ceil(pts.length / 1500); pts = pts.filter((_, i) => i % k === 0 || i === pts.length - 1); }
      route.pts = pts;
      setDrawing(false);
      redrawRoute();
      map.fitBounds(route.line.getBounds(), { padding: [30, 30] });
      status(`GPX geladen: ${fmtN(routeLength())} km.`);
    } catch (err) {
      status(`Dit GPX-bestand kon niet gelezen worden (${err.message}).`, 6000);
    }
    e.target.value = '';
  });

  function samplesAlong(pts, n) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + km(pts[i - 1], pts[i]));
    const total = cum[cum.length - 1];
    const out = [];
    let j = 1;
    for (let k = 0; k < n; k++) {
      const d = (total * k) / (n - 1);
      while (j < pts.length - 1 && cum[j] < d) j++;
      const seg = cum[j] - cum[j - 1] || 1;
      const f = Math.min(1, Math.max(0, (d - cum[j - 1]) / seg));
      out.push({ lat: pts[j - 1].lat + f * (pts[j].lat - pts[j - 1].lat), lon: pts[j - 1].lon + f * (pts[j].lon - pts[j - 1].lon), d });
    }
    return { samples: out, total };
  }

  $('#btn-bereken').addEventListener('click', async () => {
    if (route.pts.length < 2) return;
    setDrawing(false);
    const v = speed();
    const totalKm = routeLength();
    const n = Math.min(25, Math.max(2, Math.ceil(totalKm / 2) + 1));
    const { samples } = samplesAlong(route.pts, n);
    const durS = (totalKm / v) * 3600;
    // tijdsgewicht per monsterpunt: helft van aangrenzende stukken
    samples.forEach((s, i) => {
      s.off = (s.d / v) * 3600;
      const prev = i > 0 ? samples[i - 1].d : s.d, next = i < n - 1 ? samples[i + 1].d : s.d;
      s.w = ((next - prev) / 2 / v) * 3600;
    });
    const box = $('#route-resultaat');
    box.innerHTML = '<p>Verwachting langs de route ophalen…</p>';
    try {
      const res = await omFetch(samples, { past: 0, fc: 48 });
      const times = res[0].minutely_15.time;
      const tIdx = new Map(times.map((t, i) => [t, i]));
      const last = times[times.length - 1];
      const start = Math.ceil(nowS() / Q) * Q;
      const deps = [];
      for (let dep = start; dep <= start + HORIZON && dep + durS <= last + Q; dep += Q) {
        let mm = 0, wetMin = 0, peak = 0, snow = false;
        const at = samples.map((s, i) => {
          const t = Math.round((dep + s.off) / Q) * Q;
          const k = tIdx.get(t);
          const mmh = k == null ? 0 : (res[i].minutely_15.precipitation[k] || 0) * 4;
          const sn = k != null && (res[i].minutely_15.snowfall[k] || 0) > 0;
          mm += mmh * (s.w / 3600);
          if (mmh >= WET) { wetMin += s.w / 60; if (sn) snow = true; }
          peak = Math.max(peak, mmh);
          return { mmh, t, snow: sn };
        });
        deps.push({ dep, mm, wetMin, peak, snow, at });
      }
      if (!deps.length) {
        box.innerHTML = '<p>Deze tocht duurt langer dan de verwachting vooruit reikt (8 uur). Kort de route in of kies een hogere snelheid.</p>';
        return;
      }
      route.result = { deps, samples };
      renderRouteResult(deps, durS);
    } catch (e) {
      box.innerHTML = `<p>De verwachting kon niet worden opgehaald. ${esc(e.message)}</p>`;
    }
  });

  function renderRouteResult(deps, durS) {
    const score = (d) => d.mm + d.wetMin / 60; // mm onderweg + lichte straf per nat uur
    const best = deps.reduce((a, d) => (score(d) < score(a) - 0.05 ? d : a), deps[0]);
    const nowDep = deps[0];
    const maxMm = Math.max(0.5, ...deps.map((d) => d.mm));
    const desc = (d) => (d.wetMin < 1 ? 'waarschijnlijk droog' : `~${Math.round(d.wetMin)} min nat, ${fmtN(d.mm)} mm${d.snow ? ' (sneeuw)' : ''}`);
    const lead = best.dep - nowS();
    let html = `<div class="best"><p>Beste vertrekmoment: <strong>${fmtT(best.dep)}</strong> — ${desc(best)}.</p>` +
      `<p>Nu vertrekken (${fmtT(nowDep.dep)}): ${desc(nowDep)}.</p>` +
      (best.dep === nowDep.dep ? '' : `<p>Aankomst bij vertrek om ${fmtT(best.dep)}: ~${fmtT(best.dep + durS)}.</p>`) + '</div>';
    html += `<p class="caveat">${lead > 2 * 3600 ? 'Dit advies ligt meer dan 2 uur vooruit: de timing van buien is dan onzeker. Kijk vlak voor vertrek nog eens.' : 'Vlak voor vertrek is dit advies het betrouwbaarst. Check ook de radar op de kaart.'} Monsterpunten om de ~${fmtN(routeLength() / (route.result.samples.length - 1))} km langs de route.</p>`;
    html += '<h3>Alle vertrektijden</h3><ul class="dep-list">' + deps.map((d, i) =>
      `<li class="${d === best ? 'is-best' : ''}"><button type="button" data-i="${i}" aria-pressed="${d === best}">` +
      `<span>${fmtT(d.dep)}</span><span class="bar" aria-hidden="true"><span style="width:${Math.min(100, (d.mm / maxMm) * 100)}%"></span></span>` +
      `<small>${d.wetMin < 1 ? 'droog' : `${Math.round(d.wetMin)} min · ${fmtN(d.mm)} mm`}${d === best ? ' ★' : ''}</small>` +
      `<span class="sr-only">${d === best ? 'beste keuze. ' : ''}${desc(d)}</span></button></li>`).join('') + '</ul>';
    $('#route-resultaat').innerHTML = html;
    $('#route-resultaat').querySelectorAll('.dep-list button').forEach((b) => b.addEventListener('click', () => {
      $('#route-resultaat').querySelectorAll('.dep-list button').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
      paintSamples(deps[+b.dataset.i]);
    }));
    paintSamples(best);
  }

  function paintSamples(d) {
    route.sampleLayer.clearLayers();
    route.result.samples.forEach((s, i) => {
      const a = d.at[i];
      const col = colorFor(a.mmh, a.snow);
      L.circleMarker([s.lat, s.lon], {
        pane: 'route', radius: 8, weight: 2, color: '#ffffff', fillColor: col ? col.color : '#9fd3a8', fillOpacity: 1,
      }).bindTooltip(`${fmtT(a.t)} · ${col ? `${col.label} (${fmtN(a.mmh)} mm/u)` : 'droog'}`).addTo(route.sampleLayer);
    });
  }

  /* ---------- Kaartklik ---------- */
  map.on('click', (e) => {
    const { lat, lng } = e.latlng.wrap();
    if (route.drawing) {
      route.pts.push({ lat, lon: lng });
      redrawRoute();
      return;
    }
    loadPoint(lat, lng, null);
  });

  /* ---------- Zoeken & locatie ---------- */
  $('#zoekform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = $('#zoek').value.trim();
    const list = $('#zoekresultaten');
    if (q.length < 2) return;
    try {
      const r = await fetch(`${GEO_URL}?name=${encodeURIComponent(q)}&count=6&language=nl&format=json`);
      const j = await r.json();
      const res = j.results || [];
      if (!res.length) { list.innerHTML = '<li><p style="padding:10px;margin:0">Niets gevonden.</p></li>'; list.hidden = false; return; }
      list.innerHTML = res.map((p, i) => `<li><button type="button" data-i="${i}">${esc(p.name)}<span class="muted"> · ${esc([p.admin1, p.country].filter(Boolean).join(', '))}</span></button></li>`).join('');
      list.hidden = false;
      list.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        const p = res[+b.dataset.i];
        list.hidden = true;
        map.setView([p.latitude, p.longitude], 11);
        loadPoint(p.latitude, p.longitude, p.name + (p.country ? `, ${p.country}` : ''));
      }));
      list.querySelector('button').focus();
    } catch (err) {
      status('Zoeken lukte niet. Controleer je internetverbinding.', 5000);
    }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#zoekresultaten').hidden = true; });

  $('#btn-locate').addEventListener('click', () => {
    if (!navigator.geolocation) { status('Je browser ondersteunt geen locatiebepaling.'); return; }
    status('Locatie bepalen…', 0);
    navigator.geolocation.getCurrentPosition((pos) => {
      status('');
      const { latitude: la, longitude: lo, accuracy } = pos.coords;
      map.setView([la, lo], 12);
      loadPoint(la, lo, `Mijn locatie (±${Math.round(accuracy)} m)`);
    }, () => status('Locatie niet beschikbaar of geen toestemming gegeven.', 5000), { enableHighAccuracy: true, timeout: 10000 });
  });

  /* ---------- Tabs ---------- */
  const tabs = ['plek', 'tocht', 'bronnen'];
  function selectTab(name, focus = false) {
    tabs.forEach((t) => {
      const on = t === name;
      const tab = $(`#tab-${t}`);
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      $(`#pnl-${t}`).hidden = !on;
      if (on && focus) tab.focus();
    });
  }
  tabs.forEach((t, i) => {
    const tab = $(`#tab-${t}`);
    tab.addEventListener('click', () => selectTab(t));
    tab.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
        selectTab(n, true);
      }
    });
  });
  $('#btn-bronnen').addEventListener('click', () => {
    selectTab('bronnen', true);
    $('#paneel').scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
  });

  function updateSourceTimes() {
    const r = radar.frames.length ? radar.frames[radar.frames.length - 1].time : null;
    $('#radar-vers').textContent = r ? `Laatste radarbeeld: ${fmtT(r)} (${Math.round((nowS() - r) / 60)} min geleden).` : 'Radar nu niet beschikbaar.';
    $('#model-vers').textContent = lastModelFetch ? `Laatst opgehaald: ${fmtT(lastModelFetch)}.` : '';
  }

  /* ---------- Rondleiding ---------- */
  const TOUR = [
    {
      target: '#kaartsectie',
      title: '1. Regen op de kaart, van gemeten naar verwacht',
      text: 'Schuif de tijdbalk of druk op afspelen. Links zie je de gemeten radar van de afgelopen ~2 uur, rechts de modelverwachting tot 8 uur vooruit. Het label boven de balk zegt steeds of je naar een meting of een verwachting kijkt.',
      before: () => {},
    },
    {
      target: '#paneel',
      title: '2. Wanneer regent het precies hier?',
      text: 'Tik op de kaart of zoek een plaats. Je ziet per kwartier hoeveel regen of sneeuw er verwacht wordt, de kans per uur, de natste plek binnen ~3 km, en hoe betrouwbaar de verwachting op die plek is.',
      before: () => { selectTab('plek'); if (!pointLoaded) { const c = map.getCenter(); loadPoint(c.lat, c.lng, 'Midden van de kaart'); } },
    },
    {
      target: '#paneel',
      title: '3. Plan je fiets- of wandeltocht',
      text: 'Teken je route op de kaart of laad een GPX-bestand en kies hoe je gaat. De app rekent voor elk vertrekmoment uit hoeveel regen je onderweg tegenkomt en wijst het droogste moment aan.',
      before: () => selectTab('tocht'),
    },
  ];
  let tourStep = 0;
  let tourReturnFocus = null;
  function placeSpot() {
    const step = TOUR[tourStep];
    const el = $(step.target);
    const r = el.getBoundingClientRect();
    const spot = $('#tour-spot');
    const pad = 6;
    const top = Math.max(r.top, 0) - pad, bottom = Math.min(r.bottom, window.innerHeight) + pad;
    Object.assign(spot.style, { left: `${r.left - pad}px`, top: `${top}px`, width: `${r.width + pad * 2}px`, height: `${Math.max(bottom - top, 40)}px` });
    // dialoog bovenaan zetten als het doel onderaan het scherm staat
    const box = $('#tour-box');
    const lowTarget = r.top > window.innerHeight * 0.45;
    box.style.top = lowTarget ? '16px' : '';
    box.style.bottom = lowTarget ? 'auto' : '';
  }
  function showTourStep(i) {
    tourStep = i;
    const step = TOUR[i];
    step.before();
    $('#tour-stap').textContent = `Stap ${i + 1} van ${TOUR.length}`;
    $('#tour-titel').textContent = step.title;
    $('#tour-tekst').textContent = step.text;
    $('#tour-vorige').disabled = i === 0;
    $('#tour-volgende').textContent = i === TOUR.length - 1 ? 'Aan de slag' : 'Volgende';
    const el = $(step.target);
    if (window.innerWidth <= 860) el.scrollIntoView({ block: 'start', behavior: 'auto' });
    requestAnimationFrame(placeSpot);
    $('#tour-box').focus();
  }
  function openTour() {
    setPlaying(false);
    tourReturnFocus = document.activeElement;
    $('#tour').hidden = false;
    showTourStep(0);
  }
  function closeTour() {
    $('#tour').hidden = true;
    try { localStorage.setItem('buienplanner.tourGezien', '1'); } catch (e) { /* geen opslag */ }
    window.scrollTo(0, 0);
    if (tourReturnFocus && tourReturnFocus.focus) tourReturnFocus.focus();
  }
  $('#btn-tour').addEventListener('click', openTour);
  $('#tour-sluit').addEventListener('click', closeTour);
  $('#tour-vorige').addEventListener('click', () => showTourStep(Math.max(0, tourStep - 1)));
  $('#tour-volgende').addEventListener('click', () => (tourStep >= TOUR.length - 1 ? closeTour() : showTourStep(tourStep + 1)));
  $('#tour').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closeTour(); return; }
    if (e.key === 'Tab') { // focus binnen de dialoog houden
      const f = [...$('#tour-box').querySelectorAll('button:not([disabled])')];
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === $('#tour-box'))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  window.addEventListener('resize', () => { if (!$('#tour').hidden) placeSpot(); });

  /* ---------- Start ---------- */
  async function init() {
    await loadRadar();
    buildFrames();
    updateSourceTimes();
    refreshGrid();
    let seen = false;
    try { seen = localStorage.getItem('buienplanner.tourGezien') === '1'; } catch (e) { /* geen opslag */ }
    if (!seen) openTour();
    // elke 5 minuten nieuwe radarbeelden en tijdlijn
    setInterval(async () => {
      await loadRadar();
      buildFrames();
      grid.key = null; // nieuw kwartier → raster opnieuw
      refreshGrid();
      updateSourceTimes();
    }, 5 * 60 * 1000);
  }
  init();
})();
