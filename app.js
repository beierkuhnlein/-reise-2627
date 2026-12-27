/* Indien 2026/27 – Offline-Reise-App. Daten verschlüsselt (AES-GCM, Schlüssel aus Zugangscode via PBKDF2). */
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const norm = p => p.toLowerCase().replace(/[^a-z0-9]/g, '');
let KEY = null, D = null, VIEW = 'jetzt', SELDAY = null, DOCF = 'Alle';
const params = new URLSearchParams(location.search);
const SIM = params.get('now');                       // Test: ?now=2026-12-30T09:00+05:30
const nowMs = () => SIM ? Date.parse(SIM) : Date.now();

/* ---------- Schlüssel ---------- */
async function derive(pass) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(norm(pass)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64d(CFG.salt), iterations: CFG.iter, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
}
async function decrypt(buf) {
  const u = new Uint8Array(buf);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, KEY, u.slice(12));
}
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('indien', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('k');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function idbDo(mode, fn) {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction('k', mode), st = tx.objectStore('k'), q = fn(st);
    tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error);
  });
}
async function saveKey(k) {
  try { await idbDo('readwrite', s => s.put(k, 'key')); return; } catch (e) { }
  try { const raw = await crypto.subtle.exportKey('raw', k); localStorage.setItem('indien-k', btoa(String.fromCharCode(...new Uint8Array(raw)))); } catch (e) { }
}
async function loadKey() {
  try { const k = await idbDo('readonly', s => s.get('key')); if (k) return k; } catch (e) { }
  try {
    const r = localStorage.getItem('indien-k');
    if (r) return crypto.subtle.importKey('raw', b64d(r), { name: 'AES-GCM' }, true, ['decrypt']);
  } catch (e) { }
  return null;
}
async function forgetKey() {
  try { await idbDo('readwrite', s => s.delete('key')); } catch (e) { }
  try { localStorage.removeItem('indien-k'); } catch (e) { }
}
async function keyOk(k) {
  try { KEY = k; await decrypt(b64d(CFG.check).buffer); return true; } catch (e) { KEY = null; return false; }
}
async function fetchData() {
  const r = await fetch(CFG.data, { cache: 'no-store' });
  if (!r.ok) throw new Error('Daten nicht erreichbar');
  return JSON.parse(new TextDecoder().decode(await decrypt(await r.arrayBuffer())));
}
async function loadData() { D = await fetchData(); }
/* Neue Daten holen (bei jedem Öffnen und alle 5 Minuten, wenn online) */
let refreshing = false;
async function refreshData(manual) {
  if (refreshing || !KEY || !D) return; refreshing = true;
  fetchWx(manual);
  try {
    const nd = await fetchData();
    if (nd.updated !== D.updated) { D = nd; if ($('#overlay').hidden) render(); toast('Reisedaten aktualisiert'); cacheDocs(); }
    else if (manual) toast('Alles aktuell');
  } catch (e) { if (manual) toast('Keine Verbindung – gespeicherter Stand'); }
  finally { refreshing = false; }
}
/* ---------- Wetter: Vorhersage von Open-Meteo, der letzte Stand bleibt auf dem Gerät (offline) ---------- */
const WXLOC = { muc: [48.14, 11.58, 'München'], gur: [28.46, 77.03, 'Gurgaon'], jdh: [26.29, 73.02, 'Jodhpur'], jai: [26.91, 75.79, 'Jaipur'], ran: [26.02, 76.50, 'Ranthambore'], agr: [27.18, 78.01, 'Agra'], del: [28.67, 77.23, 'Delhi'] };
const ST2WX = { pre: 'muc', home: 'muc', delhi: 'gur', jodhpur: 'jdh', jaipur: 'jai', ranth: 'ran', agra: 'agr', delhi2: 'del' };
const WMO = { 0: ['☀️', 'klar'], 1: ['🌤️', 'überwiegend klar'], 2: ['⛅', 'teils bewölkt'], 3: ['☁️', 'bedeckt'], 45: ['🌫️', 'Nebel'], 48: ['🌫️', 'Nebel mit Reif'],
  51: ['🌦️', 'leichter Niesel'], 53: ['🌦️', 'Niesel'], 55: ['🌧️', 'starker Niesel'], 56: ['🌧️', 'gefrierender Niesel'], 57: ['🌧️', 'gefrierender Niesel'],
  61: ['🌧️', 'leichter Regen'], 63: ['🌧️', 'Regen'], 65: ['🌧️', 'starker Regen'], 66: ['🌧️', 'gefrierender Regen'], 67: ['🌧️', 'gefrierender Regen'],
  71: ['🌨️', 'leichter Schnee'], 73: ['🌨️', 'Schnee'], 75: ['❄️', 'starker Schnee'], 77: ['🌨️', 'Schneegriesel'], 80: ['🌦️', 'Regenschauer'], 81: ['🌦️', 'Regenschauer'],
  82: ['⛈️', 'heftige Schauer'], 85: ['🌨️', 'Schneeschauer'], 86: ['🌨️', 'Schneeschauer'], 95: ['⛈️', 'Gewitter'], 96: ['⛈️', 'Gewitter mit Hagel'], 99: ['⛈️', 'Gewitter mit Hagel'] };
const wmo = c => WMO[c] || ['🌡️', ''];
let WX = null, wxBusy = false;
try { WX = JSON.parse(localStorage.getItem('indien-wx') || 'null'); } catch (e) { }
async function fetchWx(force) {
  if (wxBusy || !navigator.onLine) return;
  if (!force && WX && Date.now() - WX.at < 30 * 60000) return;      // höchstens alle 30 Minuten (Open-Meteo rechnet stündlich neu)
  wxBusy = true;
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000);
  try {
    const keys = Object.keys(WXLOC), ll = ks => `latitude=${ks.map(k => WXLOC[k][0]).join(',')}&longitude=${ks.map(k => WXLOC[k][1]).join(',')}`;
    const fr = await fetch(`https://api.open-meteo.com/v1/forecast?${ll(keys)}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,uv_index_max,sunrise,sunset&hourly=temperature_2m,weather_code,precipitation_probability&timezone=auto&forecast_days=16`, { signal: ctl.signal, cache: 'no-store' });
    if (!fr.ok) throw new Error('Wetter ' + fr.status);
    let arr = await fr.json(); if (!Array.isArray(arr)) arr = [arr];
    const loc = {}; keys.forEach((k, j) => { const x = arr[j]; if (x && x.daily && x.daily.time) loc[k] = { daily: x.daily, hourly: x.hourly }; });
    const aqi = {}, ik = keys.filter(k => k !== 'muc');
    try {
      const ar = await fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?${ll(ik)}&hourly=us_aqi&timezone=auto&forecast_days=7`, { signal: ctl.signal, cache: 'no-store' });
      if (ar.ok) { let a = await ar.json(); if (!Array.isArray(a)) a = [a]; ik.forEach((k, j) => { if (a[j] && a[j].hourly) aqi[k] = a[j].hourly; }); }
    } catch (e) { }
    if (Object.keys(loc).length) {
      WX = { at: Date.now(), loc, aqi: Object.keys(aqi).length ? aqi : (WX && WX.aqi) || {} };
      try { localStorage.setItem('indien-wx', JSON.stringify(WX)); } catch (e) { }
      if (D && $('#overlay').hidden) render();
    }
  } catch (e) { } finally { clearTimeout(t); wxBusy = false; }
}
function wxDay(st, date) {
  const k = ST2WX[st], x = WX && WX.loc && WX.loc[k]; if (!x) return null;
  const j = x.daily.time.indexOf(date); if (j < 0) return null;
  const g = n => x.daily[n] ? x.daily[n][j] : null;
  if (g('temperature_2m_max') == null) return null;
  return { k, code: g('weather_code'), max: Math.round(g('temperature_2m_max')), min: Math.round(g('temperature_2m_min')), pp: g('precipitation_probability_max'),
    wind: g('wind_speed_10m_max'), uv: g('uv_index_max'), sr: String(g('sunrise') || '').slice(11, 16), ss: String(g('sunset') || '').slice(11, 16) };
}
function wxHours(k, date) {
  const x = WX && WX.loc && WX.loc[k]; if (!x || !x.hourly || !x.hourly.time) return [];
  return [6, 9, 12, 15, 18, 21].map(h => {
    const j = x.hourly.time.indexOf(date + 'T' + String(h).padStart(2, '0') + ':00');
    return j < 0 || x.hourly.temperature_2m[j] == null ? null : { h, t: Math.round(x.hourly.temperature_2m[j]), c: x.hourly.weather_code[j] };
  }).filter(Boolean).map(x => { const dj = x.c <= 1 && x.h !== 12 && WX.loc[k].daily.time.indexOf(date), sr = dj >= 0 ? +String(WX.loc[k].daily.sunrise[dj]).slice(11, 13) : 7, ss = dj >= 0 ? +String(WX.loc[k].daily.sunset[dj]).slice(11, 13) : 18; return { ...x, night: x.c <= 1 && (x.h < sr || x.h > ss) }; });
}
function aqiMax(k, date) {
  const a = WX && WX.aqi && WX.aqi[k]; if (!a || !a.us_aqi) return null;
  let m = null;
  a.time.forEach((t, j) => { const h = +t.slice(11, 13); if (t.startsWith(date) && h >= 7 && h <= 22 && a.us_aqi[j] != null) m = Math.max(m ?? 0, a.us_aqi[j]); });
  return m == null ? null : Math.round(m);
}
const AQI = v => v <= 50 ? 'gut' : v <= 100 ? 'mäßig' : v <= 150 ? 'ungesund für Empfindliche' : v <= 200 ? 'ungesund' : v <= 300 ? 'sehr ungesund' : 'gefährlich';
function wxStand() {
  if (!WX) return '';
  const s = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(WX.at).replace(',', '');
  return `Wetterbericht vom ${s}${Date.now() - WX.at > 3 * 3600000 ? ' (letzter gespeicherter Stand)' : ''} · Open-Meteo`;
}
function tempShort(d) {          // Kopfzeile und Liste: Vorhersage, sonst Januar-Mittel (Ø)
  const w = wxDay(d.station, d.date);
  return w ? `${wmo(w.code)[0]} ${w.max}° / ${w.min}°` : `${d.temp.tag}° / ${d.temp.nacht}° <span class="wxm">Ø</span>`;
}
function wxRow(st, date, label) {
  const w = wxDay(st, date), k = ST2WX[st];
  if (!w) return `<div class="wxr"><b>${esc(label)}</b><div class="s muted">Noch keine Vorhersage für diesen Tag${WX ? ' – sie reicht etwa 16 Tage voraus' : ' – einmal mit Internet öffnen'}.</div></div>`;
  const [ic, tx] = wmo(w.code), hrs = wxHours(k, date), aq = aqiMax(k, date);
  return `<div class="wxr"><div class="wxh"><span class="wxi">${ic}</span><span><b>${esc(label)}</b> · ${esc(tx)}<br><span class="wxt">${w.max}° / ${w.min}°</span></span></div>
    <div class="s">Regen ${w.pp ?? '–'} % · Wind bis ${Math.round(w.wind ?? 0)} km/h · UV ${w.uv != null ? Math.round(w.uv) : '–'}${w.sr ? ` · Sonne ${w.sr}–${w.ss}` : ''}</div>
    ${hrs.length ? `<div class="wxhrs">${hrs.map(x => `<span><small>${x.h} Uhr</small>${x.night ? '🌙' : wmo(x.c)[0]}<b>${x.t}°</b></span>`).join('')}</div>` : ''}
    ${aq != null ? `<div class="s">Luft: US-AQI bis ${aq} (${AQI(aq)})${aq > 150 ? ' – FFP2-Maske sinnvoll' : ''}</div>` : ''}</div>`;
}
function wxCard(d, title) {
  if (!d) return '';
  const rows = [], name = st => (WXLOC[ST2WX[st]] || [])[2] || d.temp.ort;
  if (d.from && d.from !== d.station && ST2WX[d.from] && ST2WX[d.from] !== ST2WX[d.station]) rows.push(wxRow(d.from, d.date, name(d.from)));
  rows.push(wxRow(d.station, d.date, name(d.station)));
  return `<h2>${esc(title || 'Wetter')}</h2><div class="card">${rows.join('')}<p class="small muted" style="margin:8px 0 0">${WX ? esc(wxStand()) : 'Noch kein Wetterbericht gespeichert – einmal mit Internet öffnen.'}</p></div>`;
}
document.head.insertAdjacentHTML('beforeend', '<style>.wxr{padding:8px 0;border-top:1px solid var(--line)}.wxr:first-child{border-top:0;padding-top:0}.wxh{display:flex;gap:10px;align-items:center}.wxi{font-size:30px;line-height:1}.wxt{font-size:18px;font-weight:700}.wxhrs{display:flex;gap:6px;overflow-x:auto;margin:8px 0 4px}.wxhrs span{flex:0 0 auto;display:flex;flex-direction:column;align-items:center;min-width:48px;padding:4px 2px;border-radius:10px;background:var(--chip);font-size:13px}.wxhrs small{font-size:11px;opacity:.75}.wxm{font-size:.75em;opacity:.7}</style>');
window.addEventListener('online', () => fetchWx(false));

/* Alle Unterlagen, die in den Daten stehen, auf dem Gerät speichern (auch neu hinzugekommene) */
function docFiles() { return [...new Set(D.docs.flatMap(d => d.pages.concat([d.orig])))]; }
async function cacheDocs() {
  try {
    const c = await caches.open(CFG.cache);
    for (const u of docFiles()) {
      if (await c.match(u)) continue;
      const r = await fetch(u); if (r.ok) await c.put(u, r);
    }
  } catch (e) { }
  cacheStatus(VIEW === 'info');
}

/* ---------- Zeit ---------- */
const istDate = ms => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);
const hm = iso => iso.slice(11, 16);
const ddmm = iso => iso.slice(8, 10) + '.' + iso.slice(5, 7) + '.';
const zone = iso => iso.endsWith('+01:00') ? 'MEZ' : '';
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
function rel(ms) {
  const d = ms - nowMs(), a = Math.abs(d), m = Math.round(a / 60000);
  let t;
  if (m < 60) t = m + ' Min.';
  else if (m < 60 * 36) { const h = Math.floor(m / 60), r = m % 60; t = h + ' Std.' + (r ? ' ' + r + ' Min.' : ''); }
  else t = Math.round(m / 1440) + ' Tagen';
  return d >= 0 ? 'in ' + t : 'seit ' + t;
}
function dayIdx() {
  const t = istDate(nowMs());
  const i = D.days.findIndex(d => d.date === t);
  if (i >= 0) return i;
  return t < D.days[0].date ? -1 : D.days.length;
}
const evStart = e => Date.parse(e.start);
const evEnd = e => e.end ? Date.parse(e.end) : evStart(e) + 60 * 60000;

/* ---------- Bausteine ---------- */
const STATUS = { book: ['b-book', 'gebucht'], res: ['b-book', 'reserviert'], open: ['b-open', 'offen'], info: ['b-info', 'Hinweis'] };
const MAP = q => 'https://maps.apple.com/?q=' + encodeURIComponent(q);
const tel = n => 'tel:' + n.replace(/[^+0-9]/g, '');
function codeBtn(c) { return `<button class="btn code-btn" data-copy="${esc(c)}"><span class="code">${esc(c)}</span> ⧉</button>`; }
function docBtns(ids) {
  return (ids || []).map(id => { const d = D.docs.find(x => x.id === id); return d ? `<button class="btn" data-doc="${esc(id)}">📄 ${esc(shortTitle(d))}</button>` : ''; }).join('');
}
function shortTitle(d) {
  const t = d.title.split(' – ')[0];
  return d.person && d.person !== 'Alle drei' && !t.includes(d.person) ? t + ' ' + d.person : t;
}
function evCard(e, open, showDate) {
  const st = STATUS[e.status] || STATUS.info, s = evStart(e), n = nowMs();
  const running = n >= s && n < evEnd(e);
  const cd = running ? `<div class="cd">läuft gerade</div>` : (s > n && s - n < 48 * 3600e3 ? `<div class="cd">${rel(s)}</div>` : '');
  const det = (e.details || []).length || e.code || (e.docs || []).length || (e.phones || []).length || e.link || e.place;
  const inner = `
    ${(e.details || []).length ? `<ul class="dl">${e.details.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <div class="acts">${e.code ? codeBtn(e.code) : ''}${docBtns(e.docs)}
      ${(e.phones || []).map(p => `<a class="btn" href="${tel(p[1])}">📞 ${esc(p[0])}</a>`).join('')}
      ${e.place ? `<a class="btn" href="${MAP(e.place)}">📍 Karte</a>` : ''}
      ${e.link ? `<a class="btn" href="${esc(e.link)}" target="_blank" rel="noopener">↗ Link</a>` : ''}</div>`;
  return `<div class="ev"><div class="ev-time">${hm(e.start)}${zone(e.start) ? `<small>${zone(e.start)}</small>` : ''}${showDate ? `<small>${ddmm(e.start)}</small>` : ''}</div>
    <div class="ev-body"><div class="ev-title">${esc(e.title)}</div>${e.sub ? `<div class="ev-sub">${esc(e.sub)}</div>` : ''}
    <span class="badge ${running ? 'b-now' : st[0]}">${running ? 'jetzt' : st[1]}</span>${e.end ? `<span class="badge b-info">bis ${hm(e.end)}${zone(e.end) && !zone(e.start) ? ' MEZ' : ''}</span>` : ''}${cd}
    ${det ? `<details class="more"${open ? ' open' : ''}><summary>Details</summary>${inner}</details>` : ''}</div></div>`;
}
function hotelCard(hid, title) {
  const h = D.hotels[hid]; if (!h) return '';
  return `<h2>${esc(title)}</h2><div class="card"><h3>${esc(h.name)}</h3>
    <dl class="kv"><dt>Adresse</dt><dd>${esc(h.address)}</dd><dt>Telefon</dt><dd><a href="${tel(h.phone)}">${esc(h.phone)}</a></dd>
    <dt>Check-in</dt><dd>${esc(h.checkin)}</dd><dt>Check-out</dt><dd>${esc(h.checkout)}</dd><dt>Nächte</dt><dd>${ddmm(h.from)}–${ddmm(h.to)}</dd></dl>
    <p class="p muted">${esc(h.extra)}</p>
    <div class="acts">${h.codes.map(c => codeBtn(c.split(' ')[0])).join('')}</div>
    <div class="acts"><button class="btn primary" data-driver="${hid}">🚕 Adresse für den Fahrer</button><a class="btn" href="${MAP(h.map + ', ' + h.address)}">📍 Karte</a>${docBtns(h.docs)}</div></div>`;
}
function stationBlock(sid, compact) {
  const s = D.stations[sid]; if (!s) return '';
  const list = (t, a, open) => a && a.length ? `<details class="more"${open ? ' open' : ''}><summary>${t}</summary><ul class="sect-list">${a.map(x => `<li>${x}</li>`).join('')}</ul></details>` : '';
  const blocks = (s.blocks || []).map(b => list(esc(b[0]), b[1].map(esc))).join('');
  return `<h2>Vor Ort: ${esc(s.name)}</h2><div class="card">
    ${list('Bereithalten', s.need.map(esc), !compact)}${list('Gut zu wissen', s.know.map(esc))}${list('Nicht verpassen', s.see)}${blocks}</div>`;
}
const SHORT = { delhi: 'Delhi', delhi2: 'Delhi', jodhpur: 'Jodhpur', jaipur: 'Jaipur', ranth: 'Ranthambore', agra: 'Agra', home: 'München', pre: 'München' };
function placeTitle(d) {
  const st = D.stations[d.station];
  if (d.from && d.from !== d.station && SHORT[d.from] && SHORT[d.station] && SHORT[d.from] !== SHORT[d.station]) return SHORT[d.from] + ' → ' + SHORT[d.station];
  return st ? st.name : d.temp.ort;
}
function eventsOn(date) { return D.timeline.filter(e => e.start.slice(0, 10) === date).sort((a, b) => evStart(a) - evStart(b)); }

/* ---------- Ansichten ---------- */
function vJetzt() {
  const i = dayIdx(), n = nowMs(), parts = [];
  let hero;
  if (i < 0) {
    const dep = D.timeline.find(e => e.id === 'lh762');
    hero = `<div class="card hero"><div class="big">Abflug ${rel(evStart(dep))}</div><div class="sub">LH 762 am Mo 28.12. um 12:10 ab München T2 · Landung Delhi 00:05 Ortszeit</div></div>`;
  } else if (i >= D.days.length) {
    hero = `<div class="card hero"><div class="big">Wieder zu Hause</div><div class="sub">Reise 28.12.2026–08.01.2027</div></div>`;
  } else {
    const d = D.days[i], st = D.stations[d.station];
    hero = `<div class="card hero"><div class="row"><div><div class="small" style="opacity:.9">Tag ${i + 1} von 12 · ${esc(d.label)}</div>
      <div class="big">${esc(placeTitle(d))}</div></div><div class="temp">${esc(d.temp.ort)}<br>${tempShort(d)}</div></div>
      <div class="sub">${esc(d.text)}</div></div>`;
  }
  parts.push(hero);
  const up = D.timeline.filter(e => evEnd(e) > n).sort((a, b) => evStart(a) - evStart(b)).slice(0, 4);
  if (up.length) parts.push(`<h2>Als Nächstes</h2><div class="card">${up.map((e, k) => evCard(e, k === 0, true)).join('')}</div>`);
  if (i < 0) parts.push(wxCard(D.days[0], 'Wetter am Abreisetag') + wxCard(D.days[1], 'Wetter zur Ankunft in Delhi'));
  else if (i < D.days.length) { parts.push(wxCard(D.days[i], 'Wetter heute')); const m = D.days[i + 1]; if (m) parts.push(`<p class="small muted" style="margin:6px 2px 0">Morgen, ${esc(m.label)} · ${esc(placeTitle(m))}: ${tempShort(m)}</p>`); }
  const hid = i < 0 ? 'oberoi' : (D.days[i] || {}).hotel;
  if (hid) parts.push(hotelCard(hid, i < 0 ? 'Erste Nacht' : 'Heute Nacht'));
  else if (i === 10) parts.push(`<h2>Heute Nacht</h2><div class="card"><h3>Kein Hotel – Nachtflug</h3><p class="p">LH 763 um 01:55 ab Delhi T3, Landung München 06:00.</p></div>`);
  const sid = i < 0 ? 'delhi' : (D.days[i] || {}).station;
  if (sid && D.stations[sid]) parts.push(stationBlock(sid, false));
  parts.push(`<div class="acts" style="margin-top:14px"><button class="btn" id="whereami">🧭 Wo bin ich? · Tipps in der Nähe</button><span class="small muted" id="whereres"></span></div><div id="wherenear"></div>`);
  const open = D.todos.length;
  if (open) parts.push(`<h2>Noch offen</h2><div class="card"><button class="li" data-go="info"><span><span class="t">${open} offene Punkte</span><br><span class="s">${esc(D.todos.slice(0, 2).map(t => t.title).join(' · '))}</span></span><span class="chev">›</span></button></div>`);
  return parts.join('');
}
function vTage() {
  if (SELDAY !== null) return vTag(SELDAY);
  const i = dayIdx();
  return `<h2>Reiseverlauf</h2><div class="card">${D.days.map(d => {
    const evs = eventsOn(d.date).length, st = D.stations[d.station];
    return `<button class="li day${d.i === i ? ' today' : ''}" data-day="${d.i}"><span><span class="t">${esc(d.label)} · ${esc(placeTitle(d))}</span><br><span class="s">${esc(d.text)}</span></span>
      <span class="r">${tempShort(d)}${evs ? `<br>${evs} Termin${evs > 1 ? 'e' : ''}` : ''}</span></button>`;
  }).join('')}</div>`;
}
function vTag(k) {
  const d = D.days[k], st = D.stations[d.station], evs = eventsOn(d.date);
  return `<div class="acts" style="margin:12px 0 0"><button class="btn" data-back="1">‹ Alle Tage</button>
      ${k > 0 ? `<button class="btn" data-day="${k - 1}">‹ ${esc(D.days[k - 1].ddmm)}</button>` : ''}${k < 11 ? `<button class="btn" data-day="${k + 1}">${esc(D.days[k + 1].ddmm)} ›</button>` : ''}</div>
    <div class="card hero" style="margin-top:12px"><div class="row"><div><div class="small" style="opacity:.9">Tag ${k + 1} · ${esc(d.label)}</div><div class="big">${esc(placeTitle(d))}</div></div>
      <div class="temp">${esc(d.temp.ort)}<br>${tempShort(d)}</div></div><div class="sub">${esc(d.text)}</div></div>
    ${wxCard(d, 'Wetter')}
    ${evs.length ? `<h2>Termine</h2><div class="card">${evs.map(e => evCard(e, false, false)).join('')}</div>` : ''}
    ${d.hotel ? hotelCard(d.hotel, 'Übernachtung') : ''}
    ${st ? stationBlock(d.station, true) : ''}`;
}
function vDocs() {
  const people = ['Alle', 'Christoph', 'Petra', 'Sophie'];
  const seg = `<div class="seg">${people.map(p => `<button data-docf="${p}" class="${DOCF === p ? 'on' : ''}">${p}</button>`).join('')}</div>`;
  const list = D.docs.filter(d => DOCF === 'Alle' || d.person === DOCF || d.person === 'Alle drei' || !d.person);
  const groups = D.docGroups.map(g => {
    const it = list.filter(d => d.group === g); if (!it.length) return '';
    return `<h2>${esc(g)}</h2><div class="card">${it.map(d => `<button class="li" data-doc="${esc(d.id)}"><span><span class="t">${esc(d.title.split(' – ')[0])}</span><br><span class="s">${esc(d.title.split(' – ').slice(1).join(' – ') || d.person)}</span></span><span class="r">${d.pages.length} S. ›</span></button>`).join('')}</div>`;
  }).join('');
  return `<h2>Unterlagen</h2>${seg}${groups}`;
}
function vInfo() {
  const notes = Object.entries(D.notes).sort((a, b) => (a[1].order || 0) - (b[1].order || 0));
  return `<h2>Kontakte</h2><div class="card">${D.contacts.map(c => `<a class="li" href="${tel(c[1])}"><span><span class="t">${esc(c[0])}</span>${c[2] ? `<br><span class="s">${esc(c[2])}</span>` : ''}</span><span class="r">${esc(c[1])}</span></a>`).join('')}</div>
    <h2>Buchungsnummern & Notizen</h2><div class="card">${notes.map(([id, n]) => `<div class="li" style="display:block"><div class="t">${esc(n.titel)}</div>
      ${n.wert ? `<div class="acts" style="margin-top:6px">${codeBtn(n.wert)}${n.link ? `<a class="btn" href="${esc(n.link)}" target="_blank" rel="noopener">↗ Link</a>` : ''}</div>` : ''}
      <details class="more"><summary>Hinweis</summary><p class="p">${esc(n.hinweis)}</p>${n.link2 ? `<a class="btn" href="${esc(n.link2)}" target="_blank" rel="noopener">↗ Zweiter Link</a>` : ''}</details></div>`).join('')}</div>
    <h2>Offene Punkte (${D.todos.length})</h2><div class="card">${D.todos.map(t => `<div class="li" style="display:block"><div class="t">${esc(t.title)}</div>
      <div class="s">${t.due ? 'fällig ' + ddmm(t.due + 'T') : ''}${t.owner ? ' · ' + esc(t.owner) : ''}</div>${t.note ? `<details class="more"><summary>Notiz</summary><p class="p">${esc(t.note)}</p></details>` : ''}</div>`).join('')}</div>
    <h2>App</h2><div class="card"><p class="p">Daten vom ${esc(updatedLabel())} · App-Version ${esc(CFG.ver)}</p><p class="p muted small" id="cachestat"></p><p class="p muted small">${WX ? esc(wxStand()) : 'Noch kein Wetterbericht gespeichert.'}</p>
      <p class="p muted small">Zeiten sind Ortszeit (Indien), wenn nicht „MEZ“ dabeisteht. Neue Reisedaten lädt die App bei jedem Öffnen mit Internet und alle 5 Minuten von selbst, den Wetterbericht höchstens alle 30 Minuten; ohne Internet zeigt sie den zuletzt geladenen.</p>
      <div class="acts"><button class="btn" id="refresh">↻ Jetzt aktualisieren</button><button class="btn" id="forget">Zugangscode auf diesem Gerät vergessen</button></div></div>`;
}

/* ---------- Rendern ---------- */
function render() {
  const i = dayIdx();
  $('#topsub').textContent = i < 0 ? 'Vor der Reise · Daten vom ' + updatedLabel() : i >= D.days.length ? 'Reise beendet' : D.days[i].label + ' · ' + placeTitle(D.days[i]);
  const v = { jetzt: vJetzt, tage: vTage, docs: vDocs, info: vInfo }[VIEW];
  $('#main').innerHTML = v();
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === VIEW));
  if (VIEW === 'info') cacheStatus(true);
}
function updatedLabel() {
  if (!D.updated) return D.stand;
  return new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }).format(Date.parse(D.updated)).replace(',', '');
}
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => el.hidden = true, 1800); }

/* ---------- Dokumente ---------- */
let blobs = [];
async function openDoc(id) {
  const d = D.docs.find(x => x.id === id); if (!d) return;
  const ov = $('#overlay');
  ov.innerHTML = `<div class="ov-head"><button class="btn" data-close="1">✕</button><div class="t">${esc(d.title)}</div><button class="btn" id="share">Teilen</button></div><div class="ov-body" id="ovb"><p class="muted">Wird entschlüsselt …</p></div>`;
  ov.hidden = false;
  try {
    const imgs = [];
    for (const p of d.pages) {
      const r = await fetch(p); const buf = await decrypt(await r.arrayBuffer());
      const u = URL.createObjectURL(new Blob([buf], { type: 'image/jpeg' })); blobs.push(u); imgs.push(u);
    }
    $('#ovb').innerHTML = imgs.map((u, k) => `<img src="${u}" alt="Seite ${k + 1}">`).join('');
    $('#share').onclick = async () => {
      try {
        const r = await fetch(d.orig); const buf = await decrypt(await r.arrayBuffer());
        const f = new File([buf], d.fname, { type: d.type });
        if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f], title: d.title });
        else { const u = URL.createObjectURL(f); blobs.push(u); const a = document.createElement('a'); a.href = u; a.download = d.fname; a.click(); }
      } catch (e) { if (e.name !== 'AbortError') toast('Teilen nicht möglich'); }
    };
  } catch (e) { $('#ovb').innerHTML = '<p>Dokument konnte nicht geöffnet werden. Einmal mit Internet öffnen, damit alles gespeichert wird.</p>'; }
}
function closeOv() { $('#overlay').hidden = true; $('#overlay').innerHTML = ''; blobs.forEach(u => URL.revokeObjectURL(u)); blobs = []; }
function driver(hid) {
  const h = D.hotels[hid], ov = $('#overlay');
  ov.innerHTML = `<div class="ov-head"><button class="btn" data-close="1">✕</button><div class="t">Adresse zeigen</div></div>
    <div class="ov-body"><div class="driver"><div class="n">${esc(h.name)}</div><div class="a">${esc(h.address)}</div><div class="ph">${esc(h.phone)}</div>
    <div class="acts" style="justify-content:center;margin-top:24px"><a class="btn primary" href="${tel(h.phone)}">📞 Hotel anrufen</a><a class="btn" href="${MAP(h.map + ', ' + h.address)}">📍 Karte</a></div></div></div>`;
  ov.hidden = false;
}

/* ---------- Ort ---------- */
function whereAmI() {
  const out = $('#whereres');
  if (!navigator.geolocation) { out.textContent = 'Standort nicht verfügbar'; return; }
  out.textContent = 'Suche …';
  navigator.geolocation.getCurrentPosition(p => {
    const { latitude: la, longitude: lo } = p.coords; let best = null;
    for (const [k, c] of Object.entries(D.geo)) {
      const dk = Math.hypot((la - c[0]) * 111, (lo - c[1]) * 111 * Math.cos(la * Math.PI / 180));
      if (!best || dk < best[1]) best = [k, dk];
    }
    const near = (D.pois || []).map(p => [p, Math.hypot((la - p.ll[0]) * 111, (lo - p.ll[1]) * 111 * Math.cos(la * Math.PI / 180))]).filter(x => x[1] <= 40).sort((a, b) => a[1] - b[1]).slice(0, 8);
    const nb = $('#wherenear'), dist = d => d < 1 ? Math.max(100, Math.round(d * 10) * 100) + ' m' : d.toFixed(1).replace('.', ',') + ' km';
    if (nb) nb.innerHTML = near.length ? `<h2>Tipps in der Nähe</h2><div class="card">${near.map(([p, d]) => `<div style="margin:4px 0 14px"><div><b>${esc(p.dish)}</b> · ${esc(p.name)} <span class="muted">· ${dist(d)}</span></div><div class="small muted">${esc(p.hours || '')}${p.note ? ' · ' + esc(p.note) : ''}</div><div class="acts"><a class="btn" href="https://maps.apple.com/?q=${encodeURIComponent(p.name)}&ll=${p.ll.join(',')}">📍 Karte</a></div></div>`).join('')}</div>` : '<p class="small muted">Keine gespeicherten Tipps im Umkreis von 40 km.</p>';
    if (!best || best[1] > 80) { out.textContent = 'Nicht in der Nähe einer Station'; return; }
    const s = D.stations[best[0]];
    out.innerHTML = `Nähe ${esc(s.name)} (${Math.round(best[1])} km) · <a href="#" data-station="${best[0]}">Infos</a>`;
  }, () => out.textContent = 'Standort nicht freigegeben', { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 });
}

/* ---------- Offline-Status ---------- */
async function cacheStatus(detail) {
  const el = $('#status');
  try {
    if (!('caches' in window)) throw 0;
    const c = await caches.open(CFG.cache), want = CFG.core.concat(D ? docFiles() : []);
    let n = 0; for (const u of want) if (await c.match(u)) n++;
    const N = want.length, ok = n >= N;
    el.textContent = ok ? '✓ Offline bereit' : `Lädt ${n}/${N}`;
    el.classList.toggle('ok', ok);
    const cs = $('#cachestat'); if (detail && cs) cs.textContent = ok ? `Alle ${N} Dateien sind auf dem Gerät gespeichert.` : `${n} von ${N} Dateien gespeichert – App mit Internet geöffnet lassen.`;
    if (!ok) setTimeout(() => cacheStatus(false), 3000);
  } catch (e) { el.textContent = 'Nur online'; }
}

/* ---------- Ereignisse ---------- */
document.addEventListener('click', async ev => {
  const t = ev.target.closest('[data-v],[data-day],[data-back],[data-doc],[data-close],[data-copy],[data-driver],[data-go],[data-docf],[data-station],#whereami,#forget,#refresh');
  if (!t) return;
  if (t.dataset.v) { VIEW = t.dataset.v; SELDAY = null; render(); scrollTo(0, 0); }
  else if (t.dataset.day !== undefined) { VIEW = 'tage'; SELDAY = +t.dataset.day; render(); scrollTo(0, 0); }
  else if (t.dataset.back) { SELDAY = null; render(); }
  else if (t.dataset.doc) openDoc(t.dataset.doc);
  else if (t.dataset.close) closeOv();
  else if (t.dataset.driver) driver(t.dataset.driver);
  else if (t.dataset.go) { VIEW = t.dataset.go; render(); scrollTo(0, 0); }
  else if (t.dataset.docf) { DOCF = t.dataset.docf; render(); }
  else if (t.dataset.station) { ev.preventDefault(); const k = D.days.findIndex(d => d.station === t.dataset.station); if (k >= 0) { VIEW = 'tage'; SELDAY = k; render(); scrollTo(0, 0); } }
  else if (t.dataset.copy) { try { await navigator.clipboard.writeText(t.dataset.copy); toast('Kopiert: ' + t.dataset.copy); } catch (e) { toast(t.dataset.copy); } }
  else if (t.id === 'whereami') whereAmI();
  else if (t.id === 'refresh') refreshData(true);
  else if (t.id === 'forget') { if (confirmForget()) { await forgetKey(); location.reload(); } }
});
function confirmForget() { const b = $('#forget'); if (b.dataset.armed) return true; b.dataset.armed = '1'; b.textContent = 'Wirklich vergessen? Nochmal tippen'; return false; }

$('#lockform').addEventListener('submit', async e => {
  e.preventDefault();
  const msg = $('#lockmsg'), btn = $('#unlockbtn'); msg.textContent = ''; btn.disabled = true; btn.textContent = 'Prüfe …';
  try {
    const k = await derive($('#pass').value);
    if (!(await keyOk(k))) { msg.textContent = 'Code stimmt nicht.'; return; }
    if ($('#remember').checked) await saveKey(k);
    await start();
  } catch (err) { msg.textContent = 'Fehler: ' + (err.message || err); }
  finally { btn.disabled = false; btn.textContent = 'Öffnen'; }
});

async function start() {
  await loadData();
  $('#lock').hidden = true; $('#app').hidden = false;
  render(); cacheStatus(false); cacheDocs(); fetchWx(false);
  setInterval(() => { if (VIEW === 'jetzt' && $('#overlay').hidden) render(); }, 60000);
  setInterval(() => { if (document.visibilityState === 'visible') refreshData(false); }, 5 * 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshData(false); });
}

(async function boot() {
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.register('sw.js');
      let had = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); had = true; });
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => { }); });
    } catch (e) { }
  }
  const k = await loadKey();
  if (k && await keyOk(k)) { try { await start(); return; } catch (e) { } }
  $('#lock').hidden = false;
})();
