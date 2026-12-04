/* ATC Academy — live traffic map (runways, approach paths, aircraft with data tags).
   Units are nautical miles; x = east, y = south. Headings are degrees magnetic-ish. */
(() => {
  'use strict';

  // physical runways: ends[0] is the designator for heading `h`, ends[1] the reciprocal
  const LAYOUT = {
    KLAX: { gate: { x: 0.1, y: 0 }, rwys: [
      { ends: ['24R', '6L'], h: 250, x: 0.0, y: -0.58, len: 1.6 },
      { ends: ['24L', '6R'], h: 250, x: 0.05, y: -0.42, len: 1.8 },
      { ends: ['25R', '7L'], h: 250, x: 0.2, y: 0.38, len: 1.8 },
      { ends: ['25L', '7R'], h: 250, x: 0.2, y: 0.54, len: 1.5 },
    ] },
    KSFO: { gate: { x: -1.25, y: -0.75 }, rwys: [
      { ends: ['28L', '10R'], h: 284, x: 0.0, y: 0.12, len: 2.0 },
      { ends: ['28R', '10L'], h: 284, x: 0.0, y: -0.08, len: 1.9 },
      { ends: ['1L', '19R'], h: 14, x: -0.78, y: -0.35, len: 1.4 },
      { ends: ['1R', '19L'], h: 14, x: -0.6, y: -0.35, len: 1.5 },
    ] },
    KJFK: { gate: { x: 0.05, y: 0.0 }, rwys: [
      { ends: ['4L', '22R'], h: 40, x: -0.85, y: -0.1, len: 2.2 },
      { ends: ['4R', '22L'], h: 40, x: 0.35, y: 0.45, len: 1.6 },
      { ends: ['13L', '31R'], h: 130, x: 0.6, y: -0.55, len: 1.9 },
      { ends: ['13R', '31L'], h: 130, x: 0.25, y: 0.95, len: 2.7 },
    ] },
  };
  const ICAO = { Southwest: 'SWA', United: 'UAL', Delta: 'DAL', American: 'AAL', Alaska: 'ASA', JetBlue: 'JBU', FedEx: 'FDX', Skywest: 'SKW' };
  const BG_CALLS = ['SWA', 'UAL', 'DAL', 'AAL', 'ASA', 'JBU', 'SKW', 'FDX', 'NKS', 'HAL', 'BAW', 'ACA'];

  const rad = (d) => (d * Math.PI) / 180;
  const dir = (h) => ({ x: Math.sin(rad(h)), y: -Math.cos(rad(h)) });
  const add = (a, b, k = 1) => ({ x: a.x + b.x * k, y: a.y + b.y * k });
  const perp = (d) => ({ x: -d.y, y: d.x });
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const rand = (a) => a[Math.floor(Math.random() * a.length)];
  // transponder codes are octal (digits 0-7); skip the special emergency/VFR codes
  function squawk() { let s = ''; for (let i = 0; i < 4; i++) s += Math.floor(Math.random() * 8); return /^(7500|7600|7700|1200|0000)$/.test(s) ? squawk() : s; }
  function icao(name, ga) { const m = /^(\D+?)\s+(\S+)$/.exec(name) || []; return ga ? 'N' + m[2] : (ICAO[m[1]] || (m[1] || '').slice(0, 3).toUpperCase()) + (m[2] || ''); }

  let cv, ctx, W = 0, H = 0, dpr = 1, scale = 30;
  let ap = null, lay = null, planes = [], focus = null, focusRwy = null, t = 0, spawnT = 0, lastTs = 0;

  // ---- runway geometry ----
  function endInfo(des) {
    for (const r of lay.rwys) {
      const i = r.ends.indexOf(des);
      if (i < 0) continue;
      const h = i === 0 ? r.h : (r.h + 180) % 360;
      const d = dir(h);
      const thr = add(r, d, -r.len / 2); // threshold = where you touch down / start the roll
      return { des, h, d, thr, len: r.len, far: add(r, d, r.len / 2) };
    }
    return null;
  }
  const holdPoint = (e) => add(add(e.thr, perp(e.d), 0.18), e.d, 0.05);

  // ---- aircraft ----
  function mk(o) {
    return Object.assign({ x: 0, y: 0, hdg: 0, spd: 0.1, alt: 0, targetAlt: null, path: [], end: 'hold', ground: false, trail: [], trailT: 0, emg: null, dead: false, glide: null }, o);
  }
  function setPath(p, pts, end) { p.path = pts; p.end = end || 'hold'; p.orbit = null; }

  // Background arrivals never land on their own: they wait in a holding pattern until it's their turn with you.
  function holdFixes() {
    const rx = (W / scale / 2) * 0.72, ry = (H / scale / 2) * 0.6;
    return [{ x: -rx, y: -ry }, { x: rx, y: -ry }, { x: -rx, y: ry }, { x: rx * 0.15, y: -ry }, { x: -rx * 0.35, y: ry }];
  }
  function spawnHolder() {
    const used = planes.filter((p) => p.holdFix != null && !p.dead).map((p) => p.holdFix);
    const fixes = holdFixes(), free = fixes.map((f, i) => i).filter((i) => !used.includes(i));
    if (!free.length) return null;
    const i = rand(free), f = fixes[i];
    const alt = rand([5000, 6000, 7000, 8000]);
    const p = mk({ tag: rand(BG_CALLS) + (100 + Math.floor(Math.random() * 2800)), sq: squawk(), x: f.x * 1.45, y: f.y * 1.6, arrow: '', rwy: 'HOLD', alt, targetAlt: alt, holdFix: i, life: 80 + Math.random() * 70, spd: 0.16 });
    setPath(p, [{ ...f, spd: 0.14 }], 'orbit');
    planes.push(p); return p;
  }
  function spawnDeparture(e) {
    const hp = holdPoint(e);
    const p = mk({ tag: rand(BG_CALLS) + (100 + Math.floor(Math.random() * 2800)), sq: squawk(), x: hp.x, y: hp.y, hdg: e.h, arrow: '↑', rwy: e.des, ground: true, spd: 0.03 });
    setPath(p, takeoffPath(e), 'remove');
    planes.push(p); return p;
  }
  const takeoffPath = (e) => [
    { ...e.thr, spd: 0.03, ground: true },
    { ...add(e.thr, e.d, e.len * 0.75), spd: 0.2, ground: true },
    { ...add(e.thr, e.d, 25), spd: 0.3, ground: false, climb: 9000 },
  ];

  // ---- focus aircraft (the one you are talking to) ----
  // a point just inside the visible map, so your aircraft shows up right away
  function edgePoint(seed) {
    const a = (seed != null ? seed : Math.random()) * Math.PI * 2;
    const rx = W / scale / 2 * 0.85, ry = H / scale / 2 * 0.8;
    return { x: Math.cos(a) * rx, y: Math.sin(a) * ry };
  }
  function plan(phase, fr, seed) {
    if (fr === undefined) fr = focusRwy;
    const arr = fr && fr.kind === 'arr' ? fr.e : endInfo(ap.arr[0]);
    const dep = fr && fr.kind === 'dep' ? fr.e : endInfo(ap.dep[0]);
    const pd = perp(arr.d);
    switch (phase) {
      case 'gate': return { spawn: lay.gate, ground: true, path: [], end: 'hold' };
      case 'taxi': return { spawn: lay.gate, ground: true, path: [{ ...holdPoint(dep), spd: 0.05, ground: true }], end: 'hold' };
      case 'hold': return { spawn: holdPoint(dep), ground: true, path: [], end: 'hold', hdg: dep.h };
      case 'lineup': return { spawn: holdPoint(dep), ground: true, path: [{ ...dep.thr, spd: 0.03, ground: true }], end: 'hold' };
      case 'takeoff': return { spawn: dep.thr, ground: true, path: takeoffPath(dep), end: 'remove' };
      // no landing clearance yet -> fly the final, then circle (360s) short of the runway until you clear them or send them around
      case 'final': return { spawn: add(arr.thr, arr.d, -5.5), alt: 1800, glide: arr.thr, path: [{ ...add(arr.thr, arr.d, -5.5), spd: 0.14 }, { ...add(arr.thr, arr.d, -2.6), spd: 0.11 }], end: 'orbit' };
      case 'shortfinal': return { spawn: add(arr.thr, arr.d, -3.4), glide: arr.thr, path: [{ ...add(arr.thr, arr.d, -1.6), spd: 0.07 }], end: 'orbit' };
      case 'land': return { glide: arr.thr, path: [{ ...arr.thr, spd: 0.1, ground: true }, { ...add(arr.thr, arr.d, arr.len * 0.6), spd: 0.05, ground: true }], end: 'hold' };
      case 'goaround': return { glide: null, path: [{ ...add(arr.thr, arr.d, arr.len), spd: 0.14, climb: 2000 }, { ...add(add(arr.thr, arr.d, arr.len + 3), pd, 2), spd: 0.16, climb: 3000 }, { ...add(add(arr.thr, arr.d, arr.len + 8), pd, 9), spd: 0.18 }], end: 'remove' };
      case 'inbound': {
        const e = add(add(arr.thr, arr.d, -5.5), pd, 1.6);
        return { spawn: edgePoint(seed), alt: 9000, targetAlt: 6000, path: [{ ...e, spd: 0.17 }], end: 'orbit' };
      }
      case 'overfly': {
        const y = (Math.random() - 0.5) * (H / scale) * 0.6, x0 = W / scale / 2 * 0.9;
        return { spawn: { x: -x0, y }, alt: 8000, path: [{ x: x0, y: y * -0.4, spd: 0.04 }], end: 'orbit' };
      }
      case 'rollout': return { spawn: add(arr.thr, arr.d, arr.len * 0.55), ground: true, hdg: arr.h, path: [], end: 'hold' };
      case 'taxiin': return { ground: true, path: [{ ...lay.gate, spd: 0.045, ground: true }], end: 'hold' };
      default: return plan('inbound');
    }
  }

  function setFocus(info) {
    // info: { name, ac, kind, rwy, rwyKind, emg, phase }
    if (focus) { focus.focus = false; if (focus.end !== 'remove') focus.dead = true; }
    const e = info.rwy && endInfo(info.rwy);
    focusRwy = e ? { e, kind: info.rwyKind } : null;
    const pl = plan(info.phase);
    let s = pl.spawn || lay.gate, adopt = null;
    // an arrival you're about to work comes out of the holding stack, if anyone's waiting
    if (['final', 'inbound', 'shortfinal'].includes(info.phase) && focusRwy) {
      const join = add(focusRwy.e.thr, focusRwy.e.d, -5.5); // where they'll join final
      adopt = planes.filter((p) => !p.focus && !p.dead && p.holdFix != null)
        .sort((a, b) => dist(a, join) - dist(b, join))[0] || null;
    }
    if (adopt) { s = { x: adopt.x, y: adopt.y }; adopt.dead = true; }
    const tag = info.icao || icao(info.name, info.ga);
    focus = mk({ tag, vip: !!info.vip, sq: info.squawk || squawk(), x: s.x, y: s.y, focus: true, emg: info.emg, arrow: info.rwyKind === 'arr' ? '↓' : info.rwyKind === 'dep' ? '↑' : '', rwy: e ? e.des : '', ground: !!pl.ground, alt: adopt ? adopt.alt : pl.alt || 0, targetAlt: pl.targetAlt || null, glide: pl.glide || null, hdg: adopt ? adopt.hdg : pl.hdg || 0 });
    setPath(focus, pl.path, pl.end);
    planes.push(focus);
  }
  function setPhase(phase) {
    if (!focus || focus.dead) return;
    const pl = plan(phase);
    if ('glide' in pl) focus.glide = pl.glide;
    if (phase === 'goaround') { focus.arrow = '↻'; focus.rwy = 'G/A'; }
    if (pl.targetAlt) focus.targetAlt = pl.targetAlt;
    setPath(focus, pl.path, pl.end);
  }
  function clearFocus() { if (focus) { focus.focus = false; focus.dead = true; focus = null; } focusRwy = null; }

  // ---- simulation ----
  function step(p, dt) {
    if (p.path.length) {
      const wp = p.path[0];
      const d = dist(p, wp);
      const want = wp.spd != null ? wp.spd : p.spd;
      p.spd += Math.max(-0.08 * dt, Math.min(0.08 * dt, want - p.spd));
      const mv = Math.max(p.spd, 0.01) * dt;
      if (d > 1e-4) {
        const tgt = (Math.atan2(wp.x - p.x, -(wp.y - p.y)) * 180) / Math.PI;
        let diff = ((tgt - p.hdg + 540) % 360) - 180;
        const turn = p.ground ? 180 : 40;
        p.hdg = (p.hdg + Math.max(-turn * dt, Math.min(turn * dt, diff)) + 360) % 360;
        const dd = dir(p.hdg);
        const k = Math.min(mv, d);
        // close the gap directly near the waypoint so planes never spiral around it
        if (d < 0.4) { p.x += ((wp.x - p.x) / d) * k; p.y += ((wp.y - p.y) / d) * k; }
        else { p.x += dd.x * k; p.y += dd.y * k; }
      }
      if (d <= mv + 1e-3) {
        if (wp.ground != null) p.ground = wp.ground;
        if (wp.climb) p.targetAlt = wp.climb;
        if (wp.ground) { p.glide = null; p.alt = 0; }
        p.path.shift();
      }
    } else if (p.end === 'remove') p.dead = true;
    else if (p.end === 'orbit') {
      if (!p.orbit) p.orbit = { cx: p.x - 0.7, cy: p.y, a: 0 };
      p.orbit.a += (0.12 / 0.7) * dt;
      const nx = p.orbit.cx + Math.cos(p.orbit.a) * 0.7, ny = p.orbit.cy + Math.sin(p.orbit.a) * 0.7;
      p.hdg = (Math.atan2(nx - p.x, -(ny - p.y)) * 180) / Math.PI;
      p.x = nx; p.y = ny;
    }
    // altitude
    if (!p.ground) {
      if (p.glide) p.alt = Math.max(0, Math.min(p.alt || 9000, dist(p, p.glide) * 318 + 50));
      else if (p.targetAlt != null) p.alt += Math.sign(p.targetAlt - p.alt) * Math.min(Math.abs(p.targetAlt - p.alt), 1500 * dt);
    }
    // history trail
    p.trailT += dt;
    if (p.trailT > 1.2) { p.trailT = 0; p.trail.push({ x: p.x, y: p.y }); if (p.trail.length > 5) p.trail.shift(); }
    const lim = Math.max(W, H) / scale;
    if (Math.abs(p.x) > lim || Math.abs(p.y) > lim) p.dead = true;
  }

  function spawner(dt) {
    if (!bgEnabled) return;
    spawnT -= dt;
    const bg = planes.filter((p) => !p.focus);
    // after a while in holding, a background flight gets handed off to another controller and leaves
    for (const p of bg) if (p.holdFix != null && (p.life -= dt) <= 0) {
      const f = holdFixes()[p.holdFix];
      p.holdFix = null; p.rwy = ''; setPath(p, [{ x: f.x * 3, y: f.y * 3, spd: 0.18 }], 'remove');
    }
    if (spawnT <= 0) {
      spawnT = 7 + Math.random() * 7;
      const holders = bg.filter((p) => p.holdFix != null && !p.dead).length, deps = bg.filter((p) => p.arrow === '↑').length;
      if (holders < 3 && (Math.random() < 0.6 || deps >= 2)) spawnHolder();
      else if (deps < 2) {
        const e = endInfo(rand(ap.dep));
        if (!planes.some((p) => p.rwy === e.des && p.ground && dist(p, holdPoint(e)) < 0.6)) spawnDeparture(e);
      }
    }
  }

  // ---- drawing ----
  const P = (pt) => ({ x: W / 2 + pt.x * scale, y: H / 2 + pt.y * scale });
  function draw() {
    const g = ctx;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#04100b'; g.fillRect(0, 0, W, H);
    // range rings every 5 NM
    g.strokeStyle = 'rgba(61,220,140,.12)'; g.lineWidth = 1;
    const c = P({ x: 0, y: 0 });
    for (let r = 2.5; r <= 15; r += 2.5) { g.beginPath(); g.arc(c.x, c.y, r * scale, 0, 7); g.stroke(); }
    g.fillStyle = 'rgba(61,220,140,.35)'; g.font = '10px ui-monospace, Menlo, monospace';
    for (let r = 2.5; r <= 5; r += 2.5) g.fillText(r + 'nm', c.x + 3, c.y - r * scale + 11);

    const HR = hotRunways();
    // extended centerlines for arrival runways
    for (const des of ap.arr) {
      const e = endInfo(des), h = HR[des], hot = h && h.kind === 'arr';
      const a = P(e.thr), b = P(add(e.thr, e.d, -14));
      g.setLineDash([6, 6]);
      g.strokeStyle = hot ? (h.emg ? 'rgba(255,93,108,.7)' : 'rgba(255,196,61,.65)') : 'rgba(95,180,255,.22)';
      g.lineWidth = hot ? 1.5 : 1;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      g.setLineDash([]);
    }
    // runways
    for (const r of lay.rwys) {
      const d = dir(r.h), a = P(add(r, d, -r.len / 2)), b = P(add(r, d, r.len / 2));
      const active = r.ends.find((x) => ap.arr.includes(x) || ap.dep.includes(x));
      const hk = r.ends.find((x) => HR[x]), hot = !!hk;
      g.lineCap = 'butt';
      if (hot) { g.strokeStyle = HR[hk].emg && blink() ? 'rgba(255,93,108,.55)' : 'rgba(255,196,61,.35)'; g.lineWidth = 12; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
      g.strokeStyle = active ? '#c9d3e0' : '#5e6b7d'; g.lineWidth = 5;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      // end labels
      g.font = 'bold 10px ui-monospace, Menlo, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      r.ends.forEach((des, i) => {
        const e = endInfo(des), side = /L$/.test(des) ? -1 : /R$/.test(des) ? 1 : 0;
        const lp = P(add(add(e.thr, e.d, -0.3), perp(e.d), side * 0.14));
        g.fillStyle = ap.arr.includes(des) ? '#ffc43d' : ap.dep.includes(des) ? '#5fb4ff' : '#7d8ea8';
        g.fillText(des, lp.x, lp.y);
      });
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    }
    // terminal
    const tg = P(lay.gate); g.fillStyle = 'rgba(223,232,245,.18)'; g.fillRect(tg.x - 9, tg.y - 6, 18, 12);

    // aircraft (focus last so it's on top)
    const list = planes.filter((p) => !p.focus).concat(planes.filter((p) => p.focus));
    for (const p of list) drawPlane(g, p);
    drawBroadcast(g);
  }
  let bcastT = -1;
  function broadcast() { bcastT = t; }
  function drawBroadcast(g) {
    if (bcastT < 0 || t - bcastT > 3.2) return;
    const c = P({ x: 0, y: 0 }), k = (t - bcastT) / 3.2, R = Math.max(W, H) * 0.7;
    for (let i = 0; i < 3; i++) {
      const f = (k * 1.6 + i * 0.25) % 1;
      g.strokeStyle = `rgba(195,155,255,${(1 - f) * (1 - k) * 0.9})`; g.lineWidth = 2;
      g.beginPath(); g.arc(c.x, c.y, 10 + f * R, 0, 7); g.stroke();
    }
  }
  // runways in use by the aircraft you're working (single player) or by any player (multiplayer)
  function hotRunways() {
    const m = {};
    if (focusRwy) m[focusRwy.e.des] = { kind: focusRwy.kind, emg: !!(focus && focus.emg && focus.emg !== 'PAN-PAN') };
    for (const p of planes) if (p.isPlayer && !p.dead && p.rwyKey && p.rwyKind) {
      const k = m[p.rwyKey] || { kind: p.rwyKind, emg: false };
      k.emg = k.emg || (!!p.emg && p.emg !== 'PAN-PAN'); m[p.rwyKey] = k;
    }
    return m;
  }
  const blink = () => Math.floor(t * 2.6) % 2 === 0;
  function drawPlane(g, p) {
    const q = P(p);
    const emg = !!p.emg, on = blink();
    let col = p.vip ? '#f6d36b' : p.focus ? '#7dffb6' : '#3ddc8c';
    const urg = p.emg === 'PAN-PAN';
    if (emg) col = urg ? (on ? '#ffc43d' : '#7a5a10') : on ? '#ff5d6c' : '#7a1d28';
    // trail
    g.fillStyle = emg ? (p.emg === 'PAN-PAN' ? 'rgba(255,196,61,.45)' : 'rgba(255,93,108,.45)') : 'rgba(61,220,140,.35)';
    for (const tr of p.trail) { const z = P(tr); g.fillRect(z.x - 1.5, z.y - 1.5, 3, 3); }
    // emergency halo
    if (emg) {
      const pulse = (t * 1.4) % 1;
      g.strokeStyle = p.emg === 'PAN-PAN' ? `rgba(255,196,61,${1 - pulse})` : `rgba(255,93,108,${1 - pulse})`; g.lineWidth = 2;
      g.beginPath(); g.arc(q.x, q.y, 8 + pulse * 18, 0, 7); g.stroke();
    }
    // symbol: arrow pointing along heading
    g.save(); g.translate(q.x, q.y); g.rotate(rad(p.hdg));
    g.fillStyle = col; g.beginPath();
    const s = p.focus ? 7 : 5.5;
    if (p.ground) { g.fillRect(-2.5, -2.5, 5, 5); }
    else { g.moveTo(0, -s); g.lineTo(s * 0.7, s * 0.8); g.lineTo(0, s * 0.35); g.lineTo(-s * 0.7, s * 0.8); g.closePath(); g.fill(); }
    g.restore();
    if (p.focus || p.mine) { g.strokeStyle = emg ? col : p.mine ? '#5fb4ff' : 'rgba(255,255,255,.85)'; g.lineWidth = p.mine ? 2 : 1.2; g.strokeRect(q.x - 11, q.y - 11, 22, 22); }
    if (p.mine) { g.font = 'bold 9px ui-monospace, Menlo, monospace'; g.fillStyle = '#5fb4ff'; g.fillText('YOU', q.x - 9, q.y + 21); }
    if (!p.focus && p.ground) return; // background traffic on the ground: symbol only, keeps the airport readable
    // data block
    const ox = 16, oy = -16;
    g.strokeStyle = col; g.lineWidth = 1; g.beginPath(); g.moveTo(q.x + 5, q.y - 5); g.lineTo(q.x + ox - 2, q.y + oy + 4); g.stroke();
    g.font = (p.focus ? 'bold ' : '') + '11px ui-monospace, Menlo, monospace';
    g.fillStyle = col;
    g.fillText(p.tag, q.x + ox, q.y + oy);
    const alt = p.ground ? 'GND' : String(Math.round(p.alt / 100)).padStart(3, '0');
    g.font = '10px ui-monospace, Menlo, monospace';
    g.fillText(`${p.arrow || ''}${p.rwy || ''} ${alt}`.trim(), q.x + ox, q.y + oy + 12);
    // line 3: squawk code (plus the emergency type when there is one)
    if (emg) { g.font = 'bold 10px ui-monospace, Menlo, monospace'; g.fillStyle = on ? '#fff' : p.emg === 'PAN-PAN' ? '#ffc43d' : '#ff5d6c'; g.fillText(p.sq === p.emg ? p.sq : `${p.sq} ${p.emg}`, q.x + ox, q.y + oy + 24); }
    else { g.fillStyle = p.focus ? col : 'rgba(61,220,140,.7)'; g.fillText(p.sq, q.x + ox, q.y + oy + 24); }
  }

  function frame(ts) {
    const dt = Math.min(0.1, (ts - (lastTs || ts)) / 1000); lastTs = ts; t += dt;
    if (ap) {
      spawner(dt);
      for (const p of planes) step(p, dt);
      planes = planes.filter((p) => !p.dead || p === focus && !p.dead);
      if (focus && focus.dead) focus = null;
      draw();
    }
    requestAnimationFrame(frame);
  }
  function resize() {
    const r = cv.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1;
    W = Math.max(200, r.width); H = Math.max(150, r.height);
    cv.width = W * dpr; cv.height = H * dpr;
    scale = Math.min(W / 13, H / 6.6);
  }

  function init(canvas) {
    cv = canvas; ctx = cv.getContext('2d');
    new ResizeObserver(resize).observe(cv); resize();
    requestAnimationFrame(frame);
  }
  function setAirport(airport) {
    ap = airport; lay = LAYOUT[ap.id]; planes = []; focus = null; focusRwy = null; bgEnabled = true;
    for (const k in players) delete players[k];
    // seed some traffic already in motion
    spawnHolder(); spawnHolder();
    spawnDeparture(endInfo(ap.dep[0]));
    spawnT = 3;
  }

  // ---- multiplayer: every player's aircraft, driven by the phase the room agrees on ----
  let bgEnabled = true;
  const players = {};
  function setBackground(on) { bgEnabled = on; if (!on) planes = planes.filter((p) => p.isPlayer || p.focus); }
  const playerEnd = (phase, end) => (phase === 'goaround' ? 'orbit' : end);
  function upsertPlayer(info) {
    // info: { id, tag, sq, emg, rwy, rwyKind, phase, seed, mine, highlight }
    let p = players[info.id];
    const e = info.rwy && endInfo(info.rwy);
    const fr = e ? { e, kind: info.rwyKind } : null;
    if (p && p.dead && p.phase === info.phase) return; // e.g. departed off the edge of the map
    if (!p || p.dead) {
      const pl = plan(info.phase, fr, info.seed);
      const s = pl.spawn || lay.gate;
      p = mk({ isPlayer: true, x: s.x, y: s.y, ground: !!pl.ground, alt: pl.alt || 0, targetAlt: pl.targetAlt || null, glide: pl.glide || null, hdg: pl.hdg || 0 });
      setPath(p, pl.path, playerEnd(info.phase, pl.end));
      planes.push(p); players[info.id] = p;
    } else if (p.phase !== info.phase || p.rwyKey !== (info.rwy || '')) {
      const pl = plan(info.phase, fr, info.seed);
      if ('glide' in pl) p.glide = pl.glide;
      if (pl.targetAlt) p.targetAlt = pl.targetAlt;
      if (info.phase === 'inbound' && !p.ground) p.glide = null;
      setPath(p, pl.path, playerEnd(info.phase, pl.end));
    }
    Object.assign(p, { phase: info.phase, rwyKey: info.rwy || '', rwyKind: info.rwyKind || null, tag: info.tag, sq: info.sq, emg: info.emg || null, vip: !!info.vip,
      rwy: info.rwy || '', arrow: info.rwyKind === 'arr' ? '↓' : info.rwyKind === 'dep' ? '↑' : '', focus: !!info.highlight, mine: !!info.mine });
    if (info.phase === 'goaround') { p.arrow = '↻'; p.rwy = 'G/A'; }
  }
  function removePlayer(id) { if (players[id]) { players[id].dead = true; delete players[id]; } }
  const runways = (id) => LAYOUT[id].rwys.flatMap((r) => r.ends);

  window.ATCMap = { init, setAirport, setFocus, setPhase, clearFocus, icao, squawk, setBackground, upsertPlayer, removePlayer, runways, broadcast };
})();
