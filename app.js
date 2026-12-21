// Smart Golfcaddie – ren JavaScript, inga beroenden. All data sparas lokalt i telefonen.
const $ = s => document.querySelector(s), K = 'golfcaddie.v1', rad = Math.PI / 180;
const DEF_BAG = [["Driver",200],["3-trä",185],["5-trä",170],["Hybrid",160],["5-järn",150],["6-järn",140],["7-järn",130],["8-järn",120],["9-järn",110],["PW",100],["GW",90],["SW",75],["LW",60]];
const HZ = { bunker: ['Bunker', '#d8c48a'], water: ['Vatten', '#3a74a6'], ob: ['OB', '#c8321f'], trees: ['Träd', '#2f6b3a'] };

let S = JSON.parse(localStorage.getItem(K) || 'null') || {
  bag: DEF_BAG.map(([n, p]) => ({ n, p, on: true })), shots: [], courses: {}, course: null, hole: 1, pending: null, club: '7-järn' };
const save = () => localStorage.setItem(K, JSON.stringify(S));
let me = null, demo = false;

// ---------- Geometri (lokal plan runt en referenspunkt, noggrant på golfbanans skala) ----------
const xy = (p, o) => [(p.lng - o.lng) * Math.cos(o.lat * rad) * 111320, (p.lat - o.lat) * 110540];
const dist = (a, b) => Math.hypot(...xy(a, b));
const brg = (a, b) => { const [x, y] = xy(b, a); return (Math.atan2(x, y) / rad + 360) % 360; };
const P = ([lat, lng]) => ({ lat, lng });
const rot = ([x, y], t) => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)];
function segD([ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}
function hazard(h, o, g) { // near = "carry", far = bortre kant, along/side = läge relativt spelriktningen
  const q = h.points.map(p => xy(P(p), o)); let near = 1e9, far = 0;
  q.forEach((a, i) => { near = Math.min(near, segD(a, q[(i + 1) % q.length])); far = Math.max(far, Math.hypot(...a)); });
  const cx = q.reduce((s, a) => s + a[0], 0) / q.length, cy = q.reduce((s, a) => s + a[1], 0) / q.length;
  const [gx, gy] = xy(g, o), gl = Math.hypot(gx, gy) || 1;
  return { ...h, near, far, along: (cx * gx + cy * gy) / gl, side: Math.abs(cx * gy - cy * gx) / gl };
}
// Din höjd: tolkas längs linjen tee→green med höjdprofilen från banguiden (GPS-höjd är för opålitlig).
function playerEle(h, o) {
  const g = xy(h.green.center, h.tee), L = Math.hypot(...g) || 1, p = xy(o, h.tee);
  const s = Math.max(0, Math.min(L, (p[0] * g[0] + p[1] * g[1]) / L)), pr = h.profile;
  if (pr && pr.length > 1) for (let i = 1; i < pr.length; i++) if (s <= pr[i][0] || i === pr.length - 1) {
    const [a, b] = [pr[i - 1], pr[i]], f = Math.max(0, Math.min(1, (s - a[0]) / (b[0] - a[0] || 1)));
    return a[1] + (b[1] - a[1]) * f;
  }
  return h.tee.ele + (h.green.ele - h.tee.ele) * s / L;
}

// ---------- Klubbstatistik och förslag ----------
const mean = v => v.reduce((a, b) => a + b, 0) / v.length;
const median = v => [...v].sort((a, b) => a - b)[v.length >> 1];
function est(c) { // medel av dina slag (utan extremvärden) blandat med startvärdet tills du har många slag
  let v = S.shots.filter(s => s.c === c.n).map(s => s.d);
  if (v.length >= 4) { const m = median(v); v = v.filter(d => Math.abs(d - m) <= m * .35); }
  const k = 2, avg = (c.p * k + v.reduce((a, b) => a + b, 0)) / (k + v.length);
  const sd = v.length > 2 ? Math.sqrt(mean(v.map(d => (d - mean(v)) ** 2))) : c.p * .06;
  return { n: v.length, avg, sd };
}
const bag = () => S.bag.filter(c => c.on).map(c => ({ ...c, ...est(c) })).sort((a, b) => a.avg - b.avg);

function finishShot() {
  const p = S.pending; if (!p || !me) return;
  const d = dist(p, me);
  S.pending = null;
  if (d >= 15) S.shots.push({ c: p.c, d: Math.round(d), h: p.h, t: Date.now() });
}

// ---------- Bana ----------
const course = () => S.courses[S.course];
const hole = () => course()?.holes.find(h => h.number === S.hole);
function setHole(n) { const c = course(); if (!c) return; const m = c.holes.length; S.hole = ((n - 1 + m) % m) + 1; save(); render(); }

// ---------- Rendering ----------
const f0 = x => Math.round(x);
function render() {
  const sel = $('#course'); sel.innerHTML = Object.keys(S.courses).map(n => `<option ${n === S.course ? 'selected' : ''}>${n}</option>`).join('');
  const h = hole(); if (!h) { $('#hole').textContent = 'Ladda en bana'; return; }
  $('#hole').textContent = `Hål ${h.number} · Par ${h.par}`;
  renderBag();
  if (!me) { $('#nums').innerHTML = '<span class="muted">Väntar på GPS… (eller slå på Demoläge)</span>'; $('#shot').textContent = 'Väntar på position'; drawMap(h); return; }

  const g = h.green, dF = dist(me, g.front), dC = dist(me, g.center), dB = dist(me, g.back);
  $('#nums').innerHTML = `<div><small>Fram</small><b>${f0(dF)}</b></div><div class="mid"><small>Mitten (m)</small><b>${f0(dC)}</b></div><div><small>Bak</small><b>${f0(dB)}</b></div>`;
  const dz = g.ele - playerEle(h, me), target = dC + dz;
  $('#plays').textContent = Math.abs(dz) >= 1
    ? `${f0(Math.abs(dz))} m ${dz > 0 ? 'uppför' : 'nedför'} → spelas som ${f0(target)} m` : 'Ungefär plant';

  // Hinder framför dig i spelriktningen
  const hz = (h.hazards || []).map(x => hazard(x, me, g.center)).filter(x => x.far > 0 && x.along > 0).sort((a, b) => a.near - b.near);
  $('#hz').innerHTML = hz.map(x => `<li><span>${x.name || HZ[x.type]?.[0]}</span><span>${f0(x.near)} – ${f0(x.far)} m</span></li>`).join('') || '<li class="muted">Inga hinder registrerade</li>';

  // Klubbförslag
  const cl = bag(), best = cl.reduce((b, c) => Math.abs(c.avg - target) <= Math.abs(b.avg - target) ? c : b);
  const risky = hz.filter(x => x.side < 35 && x.near < dC + 15 && best.avg + best.sd >= x.near && best.avg - best.sd <= x.far);
  $('#rec').innerHTML = `<div class="rec">${best.n} <span class="muted">(snitt ${f0(best.avg)} m, ${est(S.bag.find(c => c.n === best.n)).n} egna slag)</span></div>` +
    risky.map(x => `<div class="warn">⚠ Spridning kan hamna i ${x.name || HZ[x.type]?.[0]} (${f0(x.near)}–${f0(x.far)} m)</div>`).join('');
  $('#clubs').innerHTML = cl.slice().reverse().map(c => `<button data-club="${c.n}" class="${c.n === S.club ? 'sel' : ''}">${c.n} ${f0(c.avg)}</button>`).join('');

  const p = S.pending;
  $('#shot').textContent = p ? `Bollen ligger här (${p.c})` : `Slå med ${S.club}`;
  $('#pend').innerHTML = p ? `Pågående slag med ${p.c}: ${f0(dist(p, me))} m från utslaget. <button data-act="undo">Ångra</button> ` : '';
  renderGreen(h); drawMap(h);
}

function renderBag() {
  $('#bag').innerHTML = `<table><tr><th>På</th><th>Klubba</th><th>Start (m)</th><th>Slag</th><th>Snitt</th></tr>${S.bag.map((c, i) => { const e = est(c);
    return `<tr><td><input type="checkbox" data-bag="${i}" data-k="on" ${c.on ? 'checked' : ''}></td><td>${c.n}</td><td><input type="number" data-bag="${i}" data-k="p" value="${c.p}" min="20" max="350"></td><td>${e.n}</td><td>${f0(e.avg)}</td></tr>`; }).join('')}</table>
    <p class="muted">Startvärdet används tills du har egna slag. Med fler slag väger ditt eget snitt allt tyngre.</p>`;
}

function renderGreen(h) {
  const g = h.green, z = [...(g.slope || [])].sort((a, b) => dist(a, g.center) - dist(b, g.center))[0];
  if (!z) { $('#green').innerHTML = '<p class="muted">Ingen greendata för det här hålet.</p>'; return; }
  const a = brg(me, g.center), rel = (z.fall - a + 360) % 360;
  const txt = rel < 45 || rel > 315 ? 'Medlut mot hålet' : rel > 135 && rel < 225 ? 'Uppförsputt' : rel <= 135 ? 'Bryter åt höger' : 'Bryter åt vänster';
  const th = a * rad, rr = Math.max(dist(g.front, g.back) / 2, 8), sc = 52 / rr;
  const at = p => { const [u, v] = rot(xy(p, g.center), th); return [u * sc, -v * sc]; };
  const arrows = g.slope.map(s => { const [x, y] = at(s), [dx, dy] = rot([Math.sin(s.fall * rad), Math.cos(s.fall * rad)], th), L = 9 + s.pct * 3;
    return `<line x1="${x}" y1="${y}" x2="${x + dx * L}" y2="${y - dy * L}" stroke="#10261a" stroke-width="2.5" marker-end="url(#ah)"/>`; }).join('');
  $('#green').innerHTML = `<svg viewBox="-70 -70 140 140" style="max-width:260px"><defs><marker id="ah" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6z" fill="#10261a"/></marker></defs>
    <circle r="${rr * sc}" fill="#6fbf7e" opacity=".55"/><circle cx="0" cy="0" r="3" fill="#c8321f"/>${arrows}</svg>
    <p><strong>${txt}</strong> – greenen lutar ca ${z.pct} % åt ${['N','NO','O','SO','S','SV','V','NV'][Math.round(z.fall / 45) % 8]} (pilar visar nedförsriktning, sett från ditt håll).</p>`;
}

function drawMap(h) {
  const c = h.green.center, th = brg(h.tee, c) * rad, at = p => { const [u, v] = rot(xy(p, c), th); return [u, -v]; };
  const pts = [h.tee, h.green.front, h.green.back, ...(me ? [me] : [])].map(at);
  (h.hazards || []).forEach(x => x.points.forEach(p => pts.push(at(P(p)))));
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), pad = 25;
  const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad, w = Math.max(...xs) - x0 + pad, hh = Math.max(...ys) - y0 + pad, r = w / 60;
  const poly = (x) => `<polygon points="${x.points.map(p => at(P(p)).join(',')).join(' ')}" fill="${HZ[x.type]?.[1] || '#888'}" opacity=".9"/>`;
  const [gx, gy] = at(c), [tx, ty] = at(h.tee), gr = Math.max(dist(h.green.front, h.green.back) / 2, 6);
  let s = `<line x1="${tx}" y1="${ty}" x2="${gx}" y2="${gy}" stroke="#10261a" stroke-opacity=".25" stroke-width="${r / 2}" stroke-dasharray="${r * 2}"/>`;
  s += (h.hazards || []).map(poly).join('') + `<circle cx="${gx}" cy="${gy}" r="${gr}" fill="#6fbf7e"/><circle cx="${gx}" cy="${gy}" r="${r / 1.5}" fill="#c8321f"/><rect x="${tx - r}" y="${ty - r}" width="${2 * r}" height="${2 * r}" fill="#10261a"/>`;
  if (me) { const [mx, my] = at(me); s += `<line x1="${mx}" y1="${my}" x2="${gx}" y2="${gy}" stroke="#c8321f" stroke-width="${r / 2}"/><circle cx="${mx}" cy="${my}" r="${r * 1.4}" fill="#fff" stroke="#10261a" stroke-width="${r / 2}"/>`; }
  const m = $('#map'); m.setAttribute('viewBox', `${x0} ${y0} ${w} ${hh}`); m.innerHTML = s;
  m._inv = ([u, v]) => { const [x, y] = rot([u, -v], -th), lat = c.lat + y / 110540; return { lat, lng: c.lng + x / (111320 * Math.cos(lat * rad)) }; };
  $('#mapnote').textContent = demo ? 'Demoläge: tryck på kartan för att flytta dig.' : '';
}

// ---------- Händelser ----------
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.club) { S.club = b.dataset.club; save(); render(); }
  const a = b.dataset.act;
  if (a === 'prev') setHole(S.hole - 1);
  if (a === 'next') setHole(S.hole + 1);
  if (a === 'shot' && me) { if (S.pending) finishShot(); else S.pending = { c: S.club, lat: me.lat, lng: me.lng, h: S.hole }; save(); render(); }
  if (a === 'undo') { S.pending = null; save(); render(); }
  if (a === 'reset' && confirm('Rensa alla sparade slag?')) { S.shots = []; save(); render(); }
  if (a === 'export') download('golfslag.json', JSON.stringify(S.shots, null, 1));
});
$('#bag').addEventListener('change', e => { const i = e.target.dataset.bag; if (i === undefined) return; const k = e.target.dataset.k;
  S.bag[i][k] = k === 'on' ? e.target.checked : +e.target.value; save(); render(); });
$('#course').addEventListener('change', e => { S.course = e.target.value; S.hole = 1; save(); render(); });
$('#demo').addEventListener('change', e => { demo = e.target.checked; if (demo && hole()) me = { ...hole().tee }; render(); });
$('#map').addEventListener('click', e => {
  if (!demo) return; const m = $('#map'), pt = m.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
  const q = pt.matrixTransform(m.getScreenCTM().inverse()); me = m._inv([q.x, q.y]); render();
});
$('#file').addEventListener('change', async e => {
  try {
    const c = JSON.parse(await e.target.files[0].text());
    if (!c.name || !Array.isArray(c.holes) || !c.holes.every(h => h.tee && h.green?.center && h.green.front && h.green.back)) throw Error('Saknar name, holes, tee eller green (front/center/back)');
    S.courses[c.name] = c; S.course = c.name; S.hole = c.holes[0].number; save(); render(); $('#status').textContent = `Importerade ${c.name} (${c.holes.length} hål).`;
  } catch (err) { $('#status').textContent = 'Kunde inte läsa banguiden: ' + err.message; }
});
function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); }

// ---------- Start ----------
navigator.geolocation?.watchPosition(p => {
  if (demo) return;
  me = { lat: p.coords.latitude, lng: p.coords.longitude };
  const c = course(); // byt hål automatiskt när du står vid en annan tee
  const t = c?.holes.find(h => h.number !== S.hole && dist(me, h.tee) < 30); if (t && !S.pending) S.hole = t.number;
  render();
}, err => $('#status').textContent = 'GPS: ' + err.message, { enableHighAccuracy: true, maximumAge: 1000 });

(async () => {
  if (!Object.keys(S.courses).length) {
    try { const c = await (await fetch('data/demobana.json')).json(); S.courses[c.name] = c; S.course = c.name; save(); } catch { $('#status').textContent = 'Kunde inte ladda demobanan (kör via en webbserver/GitHub Pages).'; }
  }
  render();
})();
