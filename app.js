// Smart Golfcaddie – ren JavaScript, inga beroenden. All data sparas lokalt i telefonen.
const $ = s => document.querySelector(s), K = 'golfcaddie.v1', rad = Math.PI / 180;
const DEF_BAG = [["Driver",200],["3-trä",185],["5-trä",170],["Hybrid",160],["5-järn",150],["6-järn",140],["7-järn",130],["8-järn",120],["9-järn",110],["PW",100],["GW",90],["SW",75],["LW",60]];
const HZ = { bunker: ['Bunker', '#e6cf8a'], water: ['Vatten', '#3a8fd6'], ob: ['OB', '#ff5a5f'], trees: ['Träd', '#3fae6a'] };

let S = JSON.parse(localStorage.getItem(K) || 'null') || { bag: DEF_BAG.map(([n, p]) => ({ n, p, on: true })), shots: [], courses: {}, course: null, hole: 1, pending: null, club: '7-järn' };
S.rounds ??= []; S.round ??= null; S.tab ??= 'play';
const save = () => localStorage.setItem(K, JSON.stringify(S));
let me = null, demo = false, zoom = 1;

// ---------- Geometri ----------
const xy = (p, o) => [(p.lng - o.lng) * Math.cos(o.lat * rad) * 111320, (p.lat - o.lat) * 110540];
const dist = (a, b) => Math.hypot(...xy(a, b));
const brg = (a, b) => { const [x, y] = xy(b, a); return (Math.atan2(x, y) / rad + 360) % 360; };
const P = ([lat, lng]) => ({ lat, lng });
const rot = ([x, y], t) => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)];
function segD([ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}
function hazard(h, o, g) {
  const q = h.points.map(p => xy(P(p), o)); let near = 1e9, far = 0;
  q.forEach((a, i) => { near = Math.min(near, segD(a, q[(i + 1) % q.length])); far = Math.max(far, Math.hypot(...a)); });
  const cx = q.reduce((s, a) => s + a[0], 0) / q.length, cy = q.reduce((s, a) => s + a[1], 0) / q.length;
  const [gx, gy] = xy(g, o), gl = Math.hypot(gx, gy) || 1;
  return { ...h, near, far, along: (cx * gx + cy * gy) / gl, side: Math.abs(cx * gy - cy * gx) / gl };
}
function playerEle(h, o) {
  const g = xy(h.green.center, h.tee), L = Math.hypot(...g) || 1, p = xy(o, h.tee);
  const s = Math.max(0, Math.min(L, (p[0] * g[0] + p[1] * g[1]) / L)), pr = h.profile;
  if (pr && pr.length > 1) for (let i = 1; i < pr.length; i++) if (s <= pr[i][0] || i === pr.length - 1) {
    const [a, b] = [pr[i - 1], pr[i]], f = Math.max(0, Math.min(1, (s - a[0]) / (b[0] - a[0] || 1)));
    return a[1] + (b[1] - a[1]) * f;
  }
  return h.tee.ele + (h.green.ele - h.tee.ele) * s / L;
}

// ---------- Klubbar ----------
const mean = v => v.reduce((a, b) => a + b, 0) / v.length;
const median = v => [...v].sort((a, b) => a - b)[v.length >> 1];
function est(c) {
  let v = S.shots.filter(s => s.c === c.n).map(s => s.d);
  if (v.length >= 4) { const m = median(v); v = v.filter(d => Math.abs(d - m) <= m * .35); }
  const k = 2, avg = (c.p * k + v.reduce((a, b) => a + b, 0)) / (k + v.length);
  return { cnt: v.length, avg, sd: v.length > 2 ? Math.sqrt(mean(v.map(d => (d - mean(v)) ** 2))) : c.p * .06, min: Math.min(...v), max: Math.max(...v) };
}
const bag = () => S.bag.filter(c => c.on).map(c => ({ ...c, ...est(c) })).sort((a, b) => a.avg - b.avg);
function finishShot() {
  const p = S.pending; if (!p || !me) return;
  const d = dist(p, me); S.pending = null;
  if (d >= 15) S.shots.push({ c: p.c, d: Math.round(d), h: p.h, t: Date.now() });
}

// ---------- Bana och runda ----------
const course = () => S.courses[S.course];
const hole = () => course()?.holes.find(h => h.number === S.hole);
const f0 = x => Math.round(x);
const fmt = d => d > 0 ? '+' + d : d === 0 ? 'E' : '' + d;
const sc = (n) => (S.round.scores[n] ??= { s: 0, p: 0, fw: null });
const played = r => Object.entries(r.scores).filter(([, x]) => x.s > 0);
const total = r => { let s = 0, p = 0; played(r).forEach(([n, x]) => { s += x.s; p += r.pars[n]; }); return { s, p, d: s - p }; };
const word = (d, s) => s === 1 ? 'Hole in one!' : d <= -3 ? 'Albatross' : ({ '-2': 'Eagle', '-1': 'Birdie', 0: 'Par', 1: 'Bogey', 2: 'Dubbelbogey' }[d] ?? fmt(d));
function startRound() {
  const c = course(); if (!c) return;
  S.round = { id: Date.now(), course: c.name, date: new Date().toISOString().slice(0, 10), pars: Object.fromEntries(c.holes.map(h => [h.number, h.par])), scores: {} };
  save();
}
function setHole(n) { const c = course(); if (!c) return; const m = c.holes.length; S.hole = ((n - 1 + m) % m) + 1; save(); render(); }

// ---------- Vyer ----------
function render() {
  document.querySelectorAll('main>section').forEach(s => s.hidden = s.id !== S.tab);
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab));
  $('#ttl').textContent = course() ? course().name.toUpperCase() : 'CADDIE';
  const a = me?.acc; $('#gps').innerHTML = demo ? '<b>DEMO</b>' : !me ? '<b class="off">GPS SÖKER</b>' : `GPS <b class="${a > 15 ? 'bad' : ''}">±${f0(a || 0)} m</b>`;
  ({ play: rPlay, score: rScore, stats: rStats, rounds: rRounds, more: rMore })[S.tab]();
}

function greenHtml(h) {
  const g = h.green, z = [...(g.slope || [])].sort((a, b) => dist(a, g.center) - dist(b, g.center))[0];
  const from = me || h.tee, a = brg(from, g.center), th = a * rad;
  let out = g.image ? `<div class="zoom" data-zoom><img src="${g.image}" alt="Greenbild"><i>Tryck för att förstora</i></div>` : '';
  if (!z) return out || '<p class="dim">Ingen greendata för det här hålet.</p>';
  const rel = (z.fall - a + 360) % 360;
  const txt = rel < 45 || rel > 315 ? 'Medlut mot hålet' : rel > 135 && rel < 225 ? 'Uppförsputt' : rel <= 135 ? 'Bryter åt höger' : 'Bryter åt vänster';
  const rr = Math.max(dist(g.front, g.back) / 2, 8), k = 52 / rr;
  const at = p => { const [u, v] = rot(xy(p, g.center), th); return [u * k, -v * k]; };
  const ar = g.slope.map(s => { const [x, y] = at(s), [dx, dy] = rot([Math.sin(s.fall * rad), Math.cos(s.fall * rad)], th), L = 9 + s.pct * 3;
    return `<line x1="${x}" y1="${y}" x2="${x + dx * L}" y2="${y - dy * L}" stroke="#dff3fa" stroke-width="2.5" marker-end="url(#ah)"/>`; }).join('');
  return out + `<div class="zoom" data-zoom><svg class="v" viewBox="-70 -70 140 140" style="max-width:300px;margin:auto"><defs><marker id="ah" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6z" fill="#dff3fa"/></marker></defs>
    <circle r="${rr * k}" fill="#1e6b45" stroke="#3fe6ff" stroke-opacity=".6"/><circle r="3" fill="#ff5a5f"/>${ar}</svg><i>Tryck för att förstora</i></div>
    <p><b style="color:var(--cyan)">${txt}</b><br><span class="dim">Lutar ca ${z.pct} % åt ${['N','NO','O','SO','S','SV','V','NV'][Math.round(z.fall / 45) % 8]}. Pilar visar nedförsriktning sett från ditt håll.</span></p>`;
}

function rPlay() {
  const h = hole(), el = $('#play');
  if (!h) { el.innerHTML = '<div class="panel"><p class="dim">Ingen bana laddad. Importera en banguide under Mer.</p></div>'; return; }
  const mapHtml = () => !me ? '<div class="panel"><p>Väntar på GPS… Tillåt platsåtkomst.</p></div>' : `<div class="panel"><div class="lbl">HÅLET ÄR INTE KARTLAGT</div><p class="dim">Banan har par men inga koordinater än. Gå till tee och markera, sedan till mitten av green och markera. Det räcker en gång, sedan sparas det.</p><button class="${h.tee ? 'on' : ''}" data-act="mt" style="width:100%">${h.tee ? '✓ Tee markerad (markera om)' : 'Markera tee här'}</button><button class="pri" data-act="mg" style="margin-top:8px" ${h.tee ? '' : 'disabled'}>Markera mitten av green här</button></div>`;
  let html = `<div class="top"><button data-act="prev" aria-label="Föregående hål">◀</button><div><b>HÅL ${h.number}</b><small>PAR ${h.par}</small></div><button data-act="next" aria-label="Nästa hål">▶</button></div>`;
  if (!h.tee || !h.green) { el.innerHTML = html + mapHtml(); return; }
  if (!me) html += `<div class="panel"><p>Väntar på GPS… Tillåt platsåtkomst i webbläsaren.</p><button class="pri" data-act="demo">Starta demoläge</button></div>`;
  else {
    const g = h.green, dF = dist(me, g.front), dC = dist(me, g.center), dB = dist(me, g.back);
    const hasE = h.tee.ele != null && g.ele != null, dz = hasE ? g.ele - playerEle(h, me) : 0, target = dC + dz;
    html += `<div class="panel hud"><div class="lbl">MITTEN AV GREEN · METER</div><div class="big">${f0(dC)}</div>
      <div class="sub"><div>FRAM<b>${f0(dF)}</b></div><div>BAK<b>${f0(dB)}</b></div></div>
      <div class="plays">${!hasE ? 'Höjddata saknas' : Math.abs(dz) >= 1 ? `${f0(Math.abs(dz))} m ${dz > 0 ? 'uppför' : 'nedför'} → spelas som ${f0(target)} m` : 'Ungefär plant'}</div></div>`;
    const hz = (h.hazards || []).map(x => hazard(x, me, g.center)).filter(x => x.far > 0 && x.along > 0).sort((a, b) => a.near - b.near);
    const cl = bag(), best = cl.reduce((b, c) => Math.abs(c.avg - target) <= Math.abs(b.avg - target) ? c : b);
    const risky = hz.filter(x => x.side < 35 && x.near < dC + 15 && best.avg + best.sd >= x.near && best.avg - best.sd <= x.far);
    const p = S.pending;
    html += `<div class="panel"><div class="lbl">REKOMMENDERAD KLUBBA</div><div class="recn">${best.n}</div><div class="dim">Snitt ${f0(best.avg)} m · ${best.cnt} egna slag</div>
      ${risky.map(x => `<div class="warn">⚠ Spridningen kan nå ${x.name || HZ[x.type]?.[0]} (${f0(x.near)}–${f0(x.far)} m)</div>`).join('')}
      <div class="chips" style="margin-top:12px">${cl.slice().reverse().map(c => `<button class="chip ${c.n === S.club ? 'on' : ''}" data-club="${c.n}">${c.n} ${f0(c.avg)}</button>`).join('')}</div>
      <button class="pri" data-act="shot" style="margin-top:12px">${p ? `BOLLEN LIGGER HÄR (${p.c})` : `SLÅ MED ${S.club.toUpperCase()}`}</button>
      ${p ? `<p class="dim">Pågående slag: ${f0(dist(p, me))} m från utslaget. <button data-act="undo" style="min-height:32px;padding:2px 10px">Ångra</button></p>` : ''}</div>
      <h2>HINDER</h2><div class="panel"><ul>${hz.map(x => `<li><span style="color:${HZ[x.type]?.[1]}">${x.name || HZ[x.type]?.[0]}</span><span>${f0(x.near)}–${f0(x.far)} m</span></li>`).join('') || '<li class="dim">Inga hinder registrerade</li>'}</ul></div>`;
  }
  html += `<h2>HÅLKARTA</h2><div class="panel"><svg class="v" id="map" role="img" aria-label="Hålkarta"></svg><div class="dim" id="mapnote"></div></div><h2>GREEN</h2><div class="panel">${greenHtml(h)}</div>${h.mapped ? '<button data-act="remap" style="width:100%">Kartlägg hålet på nytt</button>' : ''}`;
  el.innerHTML = html; drawMap(h);
}

function drawMap(h) {
  const c = h.green.center, th = brg(h.tee, c) * rad, at = p => { const [u, v] = rot(xy(p, c), th); return [u, -v]; };
  const pts = [h.tee, h.green.front, h.green.back, ...(me ? [me] : [])].map(at);
  (h.hazards || []).forEach(x => x.points.forEach(p => pts.push(at(P(p)))));
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), pad = 25;
  const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad, w = Math.max(...xs) - x0 + pad, hh = Math.max(...ys) - y0 + pad, r = w / 60;
  const poly = x => `<polygon points="${x.points.map(p => at(P(p)).join(',')).join(' ')}" fill="${HZ[x.type]?.[1] || '#888'}" opacity=".85"/>`;
  const [gx, gy] = at(c), [tx, ty] = at(h.tee), gr = Math.max(dist(h.green.front, h.green.back) / 2, 6);
  let s = `<line x1="${tx}" y1="${ty}" x2="${gx}" y2="${gy}" stroke="#3fe6ff" stroke-opacity=".35" stroke-width="${r / 2}" stroke-dasharray="${r * 2}"/>`;
  s += (h.hazards || []).map(poly).join('') + `<circle cx="${gx}" cy="${gy}" r="${gr}" fill="#1e6b45" stroke="#3fe6ff" stroke-width="${r / 3}"/><circle cx="${gx}" cy="${gy}" r="${r / 1.5}" fill="#ff5a5f"/><rect x="${tx - r}" y="${ty - r}" width="${2 * r}" height="${2 * r}" fill="#dff3fa"/>`;
  if (me) { const [mx, my] = at(me); s += `<line x1="${mx}" y1="${my}" x2="${gx}" y2="${gy}" stroke="#3fe6ff" stroke-width="${r / 2}"/><circle cx="${mx}" cy="${my}" r="${r * 1.4}" fill="#05090f" stroke="#3fe6ff" stroke-width="${r / 1.5}"/>`; }
  const m = $('#map'); m.setAttribute('viewBox', `${x0} ${y0} ${w} ${hh}`); m.style.maxHeight = '380px'; m.innerHTML = s;
  m._inv = ([u, v]) => { const [x, y] = rot([u, -v], -th), lat = c.lat + y / 110540; return { lat, lng: c.lng + x / (111320 * Math.cos(lat * rad)), acc: 0 }; };
  $('#mapnote').textContent = demo ? 'Demoläge: tryck på kartan för att flytta dig.' : '';
}

function rScore() {
  const el = $('#score'), c = course();
  if (!c) { el.innerHTML = '<div class="panel"><p class="dim">Ladda en bana under Mer först.</p></div>'; return; }
  if (!S.round) { el.innerHTML = `<div class="panel"><div class="lbl">INGEN PÅGÅENDE RUNDA</div><p>${c.name} · ${c.holes.length} hål</p><button class="pri" data-act="startround">STARTA RUNDA</button></div>`; return; }
  const r = S.round, h = hole(), x = sc(S.hole), t = total(r), d = x.s - h.par;
  el.innerHTML = `<div class="panel hud"><div class="lbl">TOTALT · ${played(r).length} HÅL SPELADE</div><div class="big" style="font-size:64px">${t.s ? fmt(t.d) : 'E'}</div><div class="dim">${t.s} slag</div></div>
    <div class="chips">${c.holes.map(q => { const y = r.scores[q.number]; return `<button class="chip ${q.number === S.hole ? 'on' : ''}" data-hole="${q.number}" style="${y?.s ? `color:${y.s < q.par ? 'var(--ok)' : y.s > q.par ? 'var(--amber)' : 'var(--txt)'}` : 'color:var(--dim)'}">${q.number}</button>`; }).join('')}</div>
    <div class="panel" style="margin-top:12px"><div class="lbl">HÅL ${h.number} · PAR ${h.par}</div>
      <div class="ctr"><span>SLAG</span><div><button data-act="s-">−</button><b>${x.s}</b><button data-act="s+">+</button></div></div>
      <div class="res">${x.s ? word(d, x.s) : '&nbsp;'}</div>
      <div class="ctr"><span>PUTTAR</span><div><button data-act="p-">−</button><b>${x.p}</b><button data-act="p+">+</button></div></div>
      ${h.par > 3 ? `<div class="ctr"><span>FAIRWAY</span><div style="gap:8px"><button class="${x.fw === true ? 'on' : ''}" data-act="fw1">Träff</button><button class="${x.fw === false ? 'on' : ''}" data-act="fw0">Miss</button></div></div>` : ''}
      <button class="pri" data-act="next">NÄSTA HÅL ▶</button></div>
    <h2>SCOREKORT</h2><div class="panel">${card(r)}</div>
    <button class="dng" data-act="endround" style="width:100%">Avsluta och spara rundan</button>`;
}
function card(r) {
  const t = total(r), rows = Object.keys(r.pars).map(n => { const x = r.scores[n]; return `<tr><td>${n}</td><td>${r.pars[n]}</td><td>${x?.s || '–'}</td><td>${x?.p || '–'}</td><td>${x?.s ? fmt(x.s - r.pars[n]) : ''}</td></tr>`; }).join('');
  return `<table><tr><th>HÅL</th><th>PAR</th><th>SLAG</th><th>PUTT</th><th>±</th></tr>${rows}<tr><td><b>Totalt</b></td><td>${t.p}</td><td><b>${t.s}</b></td><td>${Object.values(r.scores).reduce((a, x) => a + x.p, 0)}</td><td><b>${t.s ? fmt(t.d) : ''}</b></td></tr></table>`;
}

function rStats() {
  const A = S.rounds, el = $('#stats'); let h = 0, pu = 0, pn = 0, fw = 0, fn = 0, gir = 0, dist_ = { Eagle: 0, Birdie: 0, Par: 0, Bogey: 0, 'Dubbel+': 0 };
  A.forEach(r => played(r).forEach(([n, x]) => { const par = r.pars[n], d = x.s - par; h++; dist_[d <= -2 ? 'Eagle' : d === -1 ? 'Birdie' : d === 0 ? 'Par' : d === 1 ? 'Bogey' : 'Dubbel+']++;
    if (x.p > 0) { pu += x.p; pn++; if (x.s - x.p <= par - 2) gir++; } if (par > 3 && x.fw != null) { fn++; if (x.fw) fw++; } }));
  const pct = (a, b) => b ? f0(100 * a / b) + '%' : '–', bars = (o, mx) => Object.entries(o).map(([k, v]) => `<div class="brow"><span>${k}</span><span>${v}</span></div><div class="bar"><i style="width:${mx ? 100 * v / mx : 0}%"></i></div>`).join('');
  const tr = A.map(r => total(r).d), W = 300, H = 90, lo = Math.min(0, ...tr), hi = Math.max(1, ...tr);
  const pl = tr.map((v, i) => `${tr.length > 1 ? 10 + i * (W - 20) / (tr.length - 1) : W / 2},${H - 10 - (v - lo) / (hi - lo) * (H - 20)}`).join(' ');
  const cl = S.bag.filter(c => c.on).map(c => ({ ...c, ...est(c) })).filter(c => c.cnt > 0).sort((a, b) => b.avg - a.avg), mx = Math.max(1, ...cl.map(c => c.max));
  el.innerHTML = `<div class="grid"><div class="panel kpi"><b>${A.length}</b><span>RUNDOR</span></div><div class="panel kpi"><b>${A.length ? f0(mean(A.map(r => total(r).s))) : '–'}</b><span>SNITT SLAG</span></div>
    <div class="panel kpi"><b>${pn ? (pu / pn).toFixed(1) : '–'}</b><span>PUTTAR/HÅL</span></div><div class="panel kpi"><b>${pct(fw, fn)}</b><span>FAIRWAY</span></div><div class="panel kpi"><b>${pct(gir, pn)}</b><span>GREEN I REG</span></div><div class="panel kpi"><b>${A.length ? fmt(f0(mean(tr))) : '–'}</b><span>SNITT ± PAR</span></div></div>
    ${A.length ? `<h2>UTVECKLING (± PAR PER RUNDA)</h2><div class="panel"><svg class="v" viewBox="0 0 ${W} ${H}"><polyline points="${pl}" fill="none" stroke="#3fe6ff" stroke-width="2"/></svg></div><h2>RESULTAT PER HÅL</h2><div class="panel">${bars(dist_, Math.max(1, ...Object.values(dist_)))}</div>` : '<div class="panel"><p class="dim">Spela och spara en runda under Score för att se statistik här.</p></div>'}
    <h2>AVSTÅND PER KLUBBA</h2><div class="panel">${cl.map(c => `<div class="brow"><span>${c.n}</span><span>${f0(c.avg)} m · ${c.cnt} slag · ${c.min}–${c.max}</span></div><div class="bar"><i style="width:${100 * c.avg / mx}%"></i></div>`).join('') || '<p class="dim">Inga slag registrerade ännu.</p>'}</div>`;
}

function rRounds() {
  const A = [...S.rounds].reverse();
  $('#rounds').innerHTML = (S.round ? `<div class="panel"><div class="lbl">PÅGÅENDE</div><p>${S.round.course}: ${total(S.round).s} slag (${fmt(total(S.round).d)})</p></div>` : '') +
    (A.length ? A.map(r => { const t = total(r); return `<div class="panel"><details><summary><span>${r.date} · ${r.course}</span><b style="color:var(--cyan)">${t.s} (${fmt(t.d)})</b></summary>${card(r)}<button class="dng" data-del="${r.id}" style="margin-top:10px">Radera rundan</button></details></div>`; }).join('') : '<div class="panel"><p class="dim">Inga sparade rundor ännu. Avsluta en runda under Score så hamnar den här.</p></div>');
}

function rMore() {
  $('#more').innerHTML = `<h2>BANA</h2><div class="panel"><select id="course" aria-label="Bana">${Object.keys(S.courses).map(n => `<option ${n === S.course ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <div class="row" style="margin-top:10px"><label class="row" style="display:flex"><button onclick="this.nextElementSibling.click()">Importera banguide (JSON)</button><input type="file" id="file" accept=".json,application/json" hidden></label></div>
    <label class="dim" style="display:block;margin-top:10px"><input type="checkbox" id="demo" ${demo ? 'checked' : ''}> Demoläge (flytta dig genom att trycka på kartan)</label><p class="dim" id="status"></p></div>
    <h2>MIN BAG</h2><div class="panel"><table><tr><th>PÅ</th><th>KLUBBA</th><th>START (M)</th><th>SLAG</th><th>SNITT</th></tr>${S.bag.map((c, i) => { const e = est(c); return `<tr><td><input type="checkbox" data-bag="${i}" data-k="on" ${c.on ? 'checked' : ''}></td><td>${c.n}</td><td><input type="number" data-bag="${i}" data-k="p" value="${c.p}" min="20" max="350"></td><td>${e.cnt}</td><td>${f0(e.avg)}</td></tr>`; }).join('')}</table>
    <p class="dim">Startvärdet gäller tills du har egna slag. Sedan väger ditt eget snitt allt tyngre.</p></div>
    <h2>DATA</h2><div class="panel"><div class="row"><button data-act="export">Exportera slag</button><button class="dng" data-act="reset">Rensa slag</button></div></div>`;
}

// ---------- Förstoring av bilder ----------
function openLB(src) { zoom = 1; $('#lbc').innerHTML = src.innerHTML.replace(/<i>.*?<\/i>/, ''); $('#lbc').style.width = '100%'; $('#lb').hidden = false; }

// ---------- Händelser ----------
document.addEventListener('click', e => {
  const z = e.target.closest('[data-zoom]'); if (z) return openLB(z);
  if (demo && e.target.closest('#map')) { const m = $('#map'), pt = m.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; me = m._inv([pt.matrixTransform(m.getScreenCTM().inverse()).x, pt.matrixTransform(m.getScreenCTM().inverse()).y]); return render(); }
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.tab) { S.tab = d.tab; save(); scrollTo(0, 0); return render(); }
  if (d.club) { S.club = d.club; save(); return render(); }
  if (d.hole) return setHole(+d.hole);
  if (d.del) { if (confirm('Radera den här rundan?')) { S.rounds = S.rounds.filter(r => r.id != d.del); save(); render(); } return; }
  const a = d.act, x = S.round && sc(S.hole);
  if (a === 'prev') return setHole(S.hole - 1);
  if (a === 'next') return setHole(S.hole + 1);
  if (a === 'demo') { const t = hole()?.tee || course()?.holes.find(q => q.tee)?.tee; if (!t) return; demo = true; me = { lat: t.lat, lng: t.lng, acc: 0 }; }
  if (a === 'mt' && me) { const q = hole(); q.tee = { lat: me.lat, lng: me.lng }; q.mapped = true; }
  if (a === 'mg' && me) { const q = hole(); if (!q.tee) return; const [ex, ey] = xy(me, q.tee), L = Math.hypot(ex, ey) || 1, ux = ex / L, uy = ey / L;
    const off = k => ({ lat: me.lat + k * uy / 110540, lng: me.lng + k * ux / (111320 * Math.cos(me.lat * rad)) });
    q.green = { center: { lat: me.lat, lng: me.lng }, front: off(-8), back: off(8), slope: [] }; q.mapped = true; }
  if (a === 'remap') { const q = hole(); delete q.tee; delete q.green; }
  if (a === 'shot' && me) { if (S.pending) finishShot(); else { S.pending = { c: S.club, lat: me.lat, lng: me.lng, h: S.hole }; if (x) x.s++; } }
  if (a === 'undo') { if (x && x.s > 0) x.s--; S.pending = null; }
  if (a === 'startround') startRound();
  if (a === 'endround') { if (!played(S.round).length) { if (confirm('Inga slag registrerade. Kasta rundan?')) S.round = null; } else if (confirm('Avsluta och spara rundan?')) { S.rounds.push(S.round); S.round = null; S.tab = 'rounds'; } }
  if (a === 's+') x.s++; if (a === 's-') x.s = Math.max(0, x.s - 1);
  if (a === 'p+') x.p++; if (a === 'p-') x.p = Math.max(0, x.p - 1);
  if (a === 'fw1') x.fw = x.fw === true ? null : true; if (a === 'fw0') x.fw = x.fw === false ? null : false;
  if (a === 'zi') { zoom = Math.min(5, zoom + .5); $('#lbc').style.width = zoom * 100 + '%'; return; }
  if (a === 'zo') { zoom = Math.max(1, zoom - .5); $('#lbc').style.width = zoom * 100 + '%'; return; }
  if (a === 'lbx') { $('#lb').hidden = true; return; }
  if (a === 'reset' && confirm('Rensa alla sparade slag?')) S.shots = [];
  if (a === 'export') return download('golfslag.json', JSON.stringify({ shots: S.shots, rounds: S.rounds }, null, 1));
  save(); render();
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.bag !== undefined) { S.bag[t.dataset.bag][t.dataset.k] = t.dataset.k === 'on' ? t.checked : +t.value; save(); render(); }
  if (t.id === 'course') { S.course = t.value; S.hole = 1; save(); render(); }
  if (t.id === 'demo') { const q = hole()?.tee || course()?.holes.find(x => x.tee)?.tee; demo = t.checked && !!q; me = demo ? { lat: q.lat, lng: q.lng, acc: 0 } : null; render(); }
  if (t.id === 'file') try {
    const c = JSON.parse(await t.files[0].text());
    if (!c.name || !Array.isArray(c.holes) || !c.holes.every(h => h.tee && h.green?.center && h.green.front && h.green.back)) throw Error('Saknar name, holes, tee eller green (front/center/back)');
    S.courses[c.name] = c; S.course = c.name; S.hole = c.holes[0].number; save(); render(); $('#status').textContent = `Importerade ${c.name} (${c.holes.length} hål).`;
  } catch (err) { $('#status').textContent = 'Kunde inte läsa banguiden: ' + err.message; }
});
function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); }

// ---------- Start ----------
const wake = async () => { try { await navigator.wakeLock?.request('screen'); } catch { } };
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && wake());
navigator.serviceWorker?.register('sw.js').catch(() => { });
navigator.geolocation?.watchPosition(p => {
  if (demo) return;
  me = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy };
  const t = course()?.holes.find(h => h.number !== S.hole && h.tee && dist(me, h.tee) < 30); if (t && !S.pending) S.hole = t.number;
  render();
}, () => render(), { enableHighAccuracy: true, maximumAge: 1000 });

(async () => {
  wake();
  for (const f of ['demobana', 'lindodal']) try { const c = await (await fetch(`data/${f}.json`)).json(); if (!S.courses[c.name]) { S.courses[c.name] = c; S.course ??= c.name; save(); } } catch { }
  S.course ??= Object.keys(S.courses)[0];
  render();
})();
