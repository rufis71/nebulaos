/* ATC Academy — online multiplayer.
   Topology: the ATC player's browser is the room host (PeerJS id = PREFIX + room code).
   Game state lives on the host and is broadcast to pilots over WebRTC data channels.
   Voice is a WebRTC audio mesh; microphones are muted except while push-to-talk is held. */
(() => {
  'use strict';
  const { normalizeVariants, speakable, AIRPORTS, playerCallsign, AIRLINE_NAMES, VIP_NAMES } = window.ATC;
  const MAP = window.ATCMap;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clip = (s, n) => String(s == null ? '' : s).slice(0, n);
  const PREFIX = 'atcacademy-v1-';
  const MAX_PILOTS = 8;
  const GA_MAKERS = ['Cessna', 'Piper', 'Cirrus'];

  const M = {
    role: null, name: '', peer: null, isHost: false, code: null, myId: null,
    conns: {}, csRe: {}, hostConn: null, state: null,
    mic: null, noMic: false, calls: {}, remote: {}, talking: {}, mapIds: new Set(),
    lastClrTs: 0,
  };

  // ======================= audio: radio sounds, remote voices, TTS =======================
  let ac = null, noiseBuf = null;
  function audio() {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  const staticOn = () => $('optStatic').checked;
  function squelch() {
    if (!staticOn()) return;
    const a = audio(), src = a.createBufferSource(), bp = a.createBiquadFilter(), g = a.createGain();
    src.buffer = noiseBuf; bp.type = 'bandpass'; bp.frequency.value = 1800; g.gain.value = 0.2;
    src.connect(bp).connect(g).connect(a.destination);
    g.gain.setValueAtTime(0.2, a.currentTime + 0.1); g.gain.linearRampToValueAtTime(0, a.currentTime + 0.14);
    src.start(); src.stop(a.currentTime + 0.15);
  }
  function beep(f = 1000, dur = 0.07, vol = 0.05) {
    const a = audio(), o = a.createOscillator(), g = a.createGain();
    o.frequency.value = f; g.gain.value = vol; o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + dur);
  }
  const chime = () => { beep(880, 0.08); setTimeout(() => beep(1320, 0.1), 110); };
  const alarm = () => { for (let i = 0; i < 3; i++) setTimeout(() => beep(660, 0.14, 0.07), i * 220); };

  function playRemote(id, stream) {
    dropRemote(id);
    const a = audio();
    // Chrome only starts pulling a remote WebRTC stream once it's attached to a media element
    const el = new Audio(); el.srcObject = stream; el.muted = true; el.play().catch(() => {});
    const src = a.createMediaStreamSource(stream);
    const hp = a.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 300;
    const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3400;
    const g = a.createGain(); g.gain.value = 1.5;
    src.connect(hp).connect(lp).connect(g).connect(a.destination);
    M.remote[id] = { el, src, g };
  }
  function dropRemote(id) {
    const r = M.remote[id]; if (!r) return;
    try { r.src.disconnect(); r.el.srcObject = null; } catch (e) {}
    delete M.remote[id];
  }

  // text-to-speech for typed messages; each person gets a consistent voice
  const NOVELTY = /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|princess|deranged|hysterical|grandma|grandpa|eddy|flo|reed|rocko|sandy|shelley)\b/i;
  let voices = [];
  function loadVoices() {
    const score = (v) => (/natural|neural|premium|enhanced|online/i.test(v.name) ? 100 : 0) + (/google/i.test(v.name) ? 60 : 0) + (/^en[-_]US/i.test(v.lang) ? 10 : 0);
    voices = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang) && !NOVELTY.test(v.name)).sort((a, b) => score(b) - score(a));
  }
  if ('speechSynthesis' in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
  function voiceFor(id) {
    if (!voices.length) return null;
    const tier = voices.slice(0, 6); let h = 0;
    for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return tier[h % tier.length];
  }
  function ttsSay(text, id) {
    if (!('speechSynthesis' in window) || !text) return;
    const u = new SpeechSynthesisUtterance(speakable(text));
    const v = voiceFor(id); if (v) u.voice = v;
    u.rate = 1.05; squelch();
    u.onend = squelch;
    speechSynthesis.speak(u);
  }

  // ======================= connection helpers =======================
  function peerOpts() {
    const s = ($('serverInput').value || '').trim();
    const base = { debug: 1 };
    if (!s) return base;
    const m = /^(?:(wss?|https?):\/\/)?([^:/\s]+)(?::(\d+))?(\/\S*)?$/.exec(s);
    if (!m) return base;
    const host = m[2];
    const secure = m[1] ? /s$/.test(m[1]) : !/^(localhost|127\.|192\.168\.|10\.)/.test(host);
    return Object.assign(base, { host, port: m[3] ? +m[3] : secure ? 443 : 80, path: m[4] || '/', secure });
  }
  const genCode = () => Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
  function msg(text, err) { const el = $('lobbyMsg'); el.textContent = text; el.className = 'note' + (err ? ' err' : ''); }
  async function getMic() {
    if (M.mic) return;
    try {
      M.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      M.mic = audio().createMediaStreamDestination().stream; M.noMic = true; // silent stream so we can still receive audio
    }
    M.mic.getAudioTracks().forEach((t) => (t.enabled = false));
  }
  function connError(err) {
    const type = err && err.type;
    if (!M.state) {
      const hint = type === 'network' || type === 'server-error' || type === 'socket-error'
        ? ' The connection server could not be reached — check your internet, or set a server under Advanced.' : '';
      msg(`Couldn't connect (${type || err}).${hint}`, true);
      $('createBtn').disabled = $('joinBtn').disabled = false;
    } else if (type !== 'peer-unavailable') sysLocal(`Connection issue: ${type || err}`);
  }
  function setupPeerCommon(peer) {
    peer.on('call', (call) => {
      if (!M.state || !roomIds().includes(call.peer)) { call.close(); return; }
      if (M.calls[call.peer]) M.calls[call.peer].close();
      call.answer(M.mic); attachCall(call);
    });
    peer.on('disconnected', () => { if (!peer.destroyed) setTimeout(() => peer.reconnect(), 1500); });
    window.addEventListener('beforeunload', () => peer.destroy());
  }

  // ======================= lobby =======================
  let chosenRole = null;
  document.querySelectorAll('.role').forEach((b) => b.addEventListener('click', () => {
    chosenRole = b.dataset.role;
    document.querySelectorAll('.role').forEach((x) => x.classList.toggle('sel', x === b));
    $('atcForm').hidden = chosenRole !== 'ATC'; $('pilotForm').hidden = chosenRole !== 'PILOT';
    msg('');
  }));
  const opts = (list) => list.map((n) => `<option>${esc(n)}</option>`).join('');
  $('csAirline').innerHTML = `<optgroup label="Airlines">${opts([...AIRLINE_NAMES].sort())}</optgroup>`
    + `<optgroup label="Presidential">${opts(VIP_NAMES)}</optgroup><optgroup label="Private / general aviation">${opts(GA_MAKERS)}</optgroup>`;
  const csKindChanged = () => {
    const k = $('csAirline').value, isVip = VIP_NAMES.includes(k);
    $('csNumber').disabled = isVip; $('csNumber').placeholder = isVip ? 'no number needed' : GA_MAKERS.includes(k) ? '345CP' : '1234';
    if (k === 'Air Force One') $('acType').value = 'B742';
    else if (k === 'Air Force Two') $('acType').value = 'C32';
    else if (['B742', 'C32'].includes($('acType').value)) $('acType').value = GA_MAKERS.includes(k) ? 'C172' : 'B738'; // only presidential crews fly those
  };
  $('csAirline').addEventListener('change', csKindChanged);
  try {
    $('nameInput').value = localStorage.getItem('atc-mp-name') || '';
    $('serverInput').value = localStorage.getItem('atc-mp-server') || '';
    const cs = JSON.parse(localStorage.getItem('atc-mp-cs') || 'null');
    if (cs) { $('csAirline').value = cs.kind; $('csNumber').value = cs.value; $('acType').value = cs.type || 'B737'; csKindChanged(); }
    const code = new URLSearchParams(location.search).get('room');
    if (code) { $('codeInput').value = code; document.querySelector('.role[data-role="PILOT"]').click(); }
  } catch (e) {}
  function cleanName() {
    const n = clip($('nameInput').value.trim().replace(/\s+/g, ' '), 20);
    try { localStorage.setItem('atc-mp-name', n); localStorage.setItem('atc-mp-server', $('serverInput').value.trim()); } catch (e) {}
    return n;
  }

  $('createBtn').addEventListener('click', async () => {
    const name = cleanName(); if (!name) return msg('Enter your name first.', true);
    if (typeof Peer === 'undefined') return msg('Networking library failed to load.', true);
    $('createBtn').disabled = true; audio();
    await getMic();
    const ap = AIRPORTS[$('mpAirport').value];
    let tries = 0;
    const tryCode = () => {
      const code = genCode();
      msg('Connecting to the server…');
      const peer = new Peer(PREFIX + code.toLowerCase(), peerOpts());
      peer.on('open', (id) => {
        Object.assign(M, { peer, myId: id, code, isHost: true, role: 'ATC', name });
        M.state = { airport: ap.id, pos: $('mpPos').value, atc: { id, name }, players: {} };
        setupPeerCommon(peer);
        peer.on('connection', hostAccept);
        enterRoom(); onState(M.state);
        sysLocal(`Room ${code} is open. Share the code — pilots join from Multiplayer → Pilot.`);
      });
      peer.on('error', (err) => {
        if (err.type === 'unavailable-id' && !M.state && tries++ < 4) { peer.destroy(); tryCode(); }
        else connError(err);
      });
    };
    tryCode();
  });

  $('joinBtn').addEventListener('click', async () => {
    const name = cleanName(); if (!name) return msg('Enter your name first.', true);
    const code = $('codeInput').value.trim().toUpperCase();
    if (!/^[A-Z0-9]{4,6}$/.test(code)) return msg('Enter the room code your controller gave you.', true);
    const kind = $('csAirline').value, value = $('csNumber').value.trim();
    const cs = playerCallsign(kind, value);
    if (!cs) return msg(GA_MAKERS.includes(kind) ? 'Enter a tail number like 345CP.' : 'Enter a flight number like 1234.', true);
    M.myVip = !!cs.vip;
    try { localStorage.setItem('atc-mp-cs', JSON.stringify({ kind, value, type: $('acType').value })); } catch (e) {}
    if (typeof Peer === 'undefined') return msg('Networking library failed to load.', true);
    $('joinBtn').disabled = true; audio();
    await getMic();
    msg('Connecting to the server…');
    const peer = new Peer(peerOpts());
    peer.on('open', (id) => {
      Object.assign(M, { peer, myId: id, role: 'PILOT', name, code, myCs: cs.display });
      setupPeerCommon(peer);
      msg(`Looking for room ${code}…`);
      const conn = peer.connect(PREFIX + code.toLowerCase(), { reliable: true });
      M.hostConn = conn;
      setTimeout(() => { if (!M.state) { msg('Room not found — check the code and that your controller is still online.', true); $('joinBtn').disabled = false; } }, 15000);
      conn.on('open', () => conn.send({ t: 'hello', name, cs: { kind, value }, type: $('acType').value, intent: $('intent').value }));
      conn.on('data', pilotOnData);
      conn.on('close', () => roomClosed('The controller left — the room is closed.'));
    });
    peer.on('error', (err) => {
      if (err.type === 'peer-unavailable' && !M.state) { msg(`Room ${code} not found — check the code and that your controller is online.`, true); $('joinBtn').disabled = false; peer.destroy(); }
      else connError(err);
    });
  });

  function enterRoom() {
    $('lobby').hidden = true;
    const ap = AIRPORTS[M.state.airport];
    $('hdrRoom').textContent = M.code;
    $('hdrAirport').textContent = ap.id;
    $('hdrRole').textContent = M.role === 'ATC' ? `ATC · ${M.name}` : `${M.myCs || ''} · ${M.name}`;
    $('hdrConn').textContent = 'online'; $('hdrConn').style.color = 'var(--green)';
    $('atcBoard').hidden = M.role !== 'ATC'; $('pilotPanel').hidden = M.role !== 'PILOT';
    $('howAtc').hidden = M.role !== 'ATC'; $('howPilot').hidden = M.role !== 'PILOT'; $('howNone').hidden = true;
    $('leaveBtn').hidden = false;
    $('codeText').textContent = M.code; $('roomCode').hidden = false;
    $('ptt').disabled = false; $('typedInput').disabled = false; $('typedBtn').disabled = false;
    $('live').textContent = M.noMic ? 'No microphone found — you can listen and type.' : 'Hold to talk. Everyone on frequency hears you.';
    const pos = M.state.pos || 'twr';
    $('freq').textContent = ap.freq[pos]; $('station').textContent = ap[pos];
    $('mapApt').textContent = ap.id;
  }
  function roomClosed(reason) {
    if (!M.state) return;
    sysLocal(reason, 'alert');
    $('ptt').disabled = true; $('typedInput').disabled = true; $('typedBtn').disabled = true;
    $('hdrConn').textContent = 'offline'; $('hdrConn').style.color = 'var(--red)';
    $('live').textContent = reason + ' Click "Leave room" to start again.';
  }
  $('leaveBtn').addEventListener('click', () => { try { M.peer && M.peer.destroy(); } catch (e) {} location.href = 'mp.html'; });
  $('copyCode').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(M.code); $('copyCode').textContent = 'Copied!'; } catch (e) { $('copyCode').textContent = M.code; }
    setTimeout(() => ($('copyCode').textContent = 'Copy'), 1500);
  });

  // ======================= host (ATC) =======================
  const roomIds = () => (M.state ? [M.state.atc.id, ...Object.keys(M.state.players)] : []);
  const ap = () => AIRPORTS[M.state.airport];
  const station = () => ap()[M.state.pos || 'twr'];
  const rndSq = () => MAP.squawk();

  function newPlayer(id, name, kind, cs, type, intent) {
    const p = { id, name, kind, cs: cs.display, short: cs.short, ga: !!cs.ga, vip: !!cs.vip, icao: cs.icao || MAP.icao(cs.display, !!cs.ga), type };
    return resetFlight(p, intent);
  }
  function resetFlight(P, intent) {
    const a = ap();
    return Object.assign(P, {
      intent, phase: intent === 'DEP' ? 'gate' : 'inbound',
      rwy: intent === 'DEP' ? a.dep[0] : a.arr[0], rwyKind: intent === 'DEP' ? 'dep' : 'arr',
      sq: rndSq(), prevSq: null, emg: null, clr: {}, last: null, seed: Math.random(),
    });
  }

  function hostAccept(conn) {
    conn.on('data', (d) => hostOnData(conn, d));
    conn.on('close', () => hostDrop(conn.peer));
    conn.on('error', () => hostDrop(conn.peer));
  }
  function hostDrop(id) {
    const P = M.state && M.state.players[id];
    delete M.conns[id]; delete M.csRe[id];
    if (M.calls[id]) { M.calls[id].close(); delete M.calls[id]; }
    dropRemote(id);
    if (P) { delete M.state.players[id]; sys(`${P.cs} (${P.name}) left the frequency`); broadcast(); }
  }
  function hostOnData(conn, d) {
    if (!d || typeof d !== 'object' || !M.state) return;
    const id = conn.peer, P = M.state.players[id];
    switch (d.t) {
      case 'hello': {
        if (P) return;
        const reject = (why) => { conn.send({ t: 'reject', why }); setTimeout(() => conn.close(), 800); };
        if (Object.keys(M.state.players).length >= MAX_PILOTS) return reject('Room is full.');
        const kind = String(d.cs && d.cs.kind || '');
        if (!AIRLINE_NAMES.includes(kind) && !GA_MAKERS.includes(kind) && !VIP_NAMES.includes(kind)) return reject('Invalid callsign.');
        const cs = playerCallsign(kind, String(d.cs.value || ''));
        if (!cs) return reject('Invalid callsign.');
        if (Object.values(M.state.players).some((p) => p.cs === cs.display)) return reject(`${cs.display} is already on frequency — pick another number.`);
        M.conns[id] = conn; M.csRe[id] = cs.re;
        const name = clip(String(d.name || 'Pilot').replace(/\s+/g, ' '), 20);
        M.state.players[id] = newPlayer(id, name, kind, cs, clip(d.type, 6).replace(/[^A-Z0-9]/gi, ''), d.intent === 'ARR' ? 'ARR' : 'DEP');
        conn.send({ t: 'welcome', you: id, code: M.code });
        sys(`${cs.display} (${name}) joined — ${d.intent === 'ARR' ? 'arrival' : 'departure'}`);
        broadcast();
        break;
      }
      case 'tx': if (P) relayTx(id, P.cs, clip(d.text, 300), !!d.voice); break;
      case 'ptt': if (P) { setTalking(id, !!d.on); sendAll({ t: 'ptt', id, on: !!d.on }, id); } break;
      case 'phase': if (P) applyPhase(P, String(d.phase)); break;
      case 'emg': if (P) applyEmg(P, String(d.emg || '')); break;
      case 'squawk': if (P && /^[0-7]{4}$/.test(d.sq)) { P.sq = d.sq; broadcast(); } break;
      case 'chat': if (P) relayChat(id, `${P.name} · ${P.cs}`, clip(String(d.text || ''), 300)); break;
      case 'newflight': if (P) { resetFlight(P, d.intent === 'ARR' ? 'ARR' : 'DEP'); sys(`${P.cs} started a new ${P.intent === 'ARR' ? 'arrival' : 'departure'}`); broadcast(); } break;
    }
  }
  function sendAll(obj, exceptId) { for (const [id, c] of Object.entries(M.conns)) if (id !== exceptId && c.open) c.send(obj); }
  function broadcast() { sendAll({ t: 'state', state: M.state }); onState(M.state); }
  function sys(text, cls) { sendAll({ t: 'sys', text, cls }); sysLocal(text, cls); }
  function relayChat(id, from, text) {
    if (!text.trim()) return;
    const m = { t: 'chat', id, from, text };
    sendAll(m, id); showChat(m);
  }
  function relayTx(id, from, text, voice) {
    const m = { t: 'tx', id, from, text, voice };
    sendAll(m, id); showTx(m);
  }

  // which phase changes are allowed, from where, and which clearance each one needs
  const FROM = { taxi: ['gate'], lineup: ['taxi'], takeoff: ['taxi', 'lineup'], final: ['inbound', 'goaround'], land: ['final'], goaround: ['final'], inbound: ['goaround'], taxiin: ['land'] };
  const NEED = { taxi: ['taxi'], lineup: ['luaw', 'takeoff'], takeoff: ['takeoff'], land: ['land'], taxiin: ['taxi'] };
  const PHASE_TEXT = { gate: 'At gate', taxi: 'Taxiing', lineup: 'Lined up', takeoff: 'Departed', inbound: 'Inbound', final: 'On final', land: 'Landed', taxiin: 'Taxiing to gate', goaround: 'Going around' };
  function applyPhase(P, ph) {
    if (!FROM[ph] || !FROM[ph].includes(P.phase)) return;
    if (NEED[ph] && !NEED[ph].some((k) => P.clr[k])) return;
    P.phase = ph;
    if (ph === 'taxi' && P.intent === 'DEP') delete P.clr.taxi;
    if (ph === 'lineup') delete P.clr.luaw;
    if (ph === 'takeoff') { delete P.clr.takeoff; delete P.clr.luaw; sys(`↑ ${P.cs} departing runway ${P.rwy}`); }
    if (ph === 'land') { delete P.clr.land; sys(`↓ ${P.cs} landed runway ${P.rwy}`); }
    if (ph === 'taxiin') delete P.clr.taxi;
    if (ph === 'goaround') { delete P.clr.land; sys(`↻ ${P.cs} going around`, 'alert'); }
    broadcast();
  }
  function applyEmg(P, emg) {
    if (!['MAYDAY', 'PAN-PAN', '7500', ''].includes(emg)) return;
    if (emg && !P.emg) P.prevSq = P.sq;
    P.emg = emg || null;
    if (emg === 'MAYDAY') P.sq = '7700';
    else if (emg === '7500') P.sq = '7500';
    else if (!emg && P.prevSq) { P.sq = P.prevSq; P.prevSq = null; }
    const what = { MAYDAY: 'MAYDAY — life-threatening emergency', 'PAN-PAN': 'PAN-PAN — urgent, not life-threatening', 7500: 'SQUAWKING 7500 (hijack)' }[emg];
    sys(emg ? `⚠ ${P.cs}: ${what}` : `${P.cs} cancelled the emergency`, emg ? (emg === 'PAN-PAN' ? 'urg' : 'alert') : '');
    broadcast();
  }

  // ---- clearance detection from what the controller says ----
  const CLR = [
    ['takeoff', /clear(ed)?\s*(for|4)\s*take\s*off/],
    ['land', /clear(ed)?\s*(to|2)\s*land/],
    ['luaw', /line\s*up\s*(and|n)\s*wait/],
    ['goaround', /\bgo\s*around\b/],
    ['taxi', /\btaxi\b/],
    ['approach', /clear(ed)?\s*(for\s*)?(the\s*)?(ils|i\s*l\s*s|visual|rnav|approach)/],
    ['holdshort', /hold\s*short/],
    ['cross', /\bcross\b/],
    ['contact', /\bcontact\b/],
  ];
  const CLR_LABEL = { takeoff: 'CLEARED FOR TAKEOFF', land: 'CLEARED TO LAND', luaw: 'LINE UP AND WAIT', goaround: 'GO AROUND', taxi: 'TAXI', approach: 'CLEARED FOR APPROACH', holdshort: 'HOLD SHORT', cross: 'CROSS RUNWAY', contact: 'FREQUENCY CHANGE' };
  function parseRunway(vars) {
    const valid = MAP.runways(M.state.airport);
    for (const v of vars) {
      const m = /\brunway\s*0?(\d{1,2})\s*(l|left|r|right|c|center|centre)?\b/.exec(v);
      if (!m) continue;
      const des = m[1] + (m[2] ? m[2][0].toUpperCase() : '');
      if (valid.includes(des)) return des;
    }
    return null;
  }
  function issue(P, kind, rwy) {
    if (['taxi', 'luaw', 'takeoff', 'land', 'approach'].includes(kind)) P.clr[kind] = true;
    if (kind === 'goaround') delete P.clr.land;
    if (rwy && ['luaw', 'takeoff'].includes(kind)) { P.rwy = rwy; P.rwyKind = 'dep'; }
    if (rwy && ['land', 'approach'].includes(kind)) { P.rwy = rwy; P.rwyKind = 'arr'; }
    if (rwy && kind === 'taxi' && P.intent === 'DEP' && P.phase === 'gate') { P.rwy = rwy; P.rwyKind = 'dep'; }
    P.last = { kind, rwy: rwy || P.rwy, ts: Date.now() };
  }
  function detectClearances(candidates) {
    const vars = [...new Set(candidates.flatMap((c) => normalizeVariants(c)))];
    const found = [];
    for (const [id, P] of Object.entries(M.state.players)) {
      const re = M.csRe[id];
      if (!re || !vars.some((v) => re.test(v))) continue;
      let kinds = CLR.filter(([, r]) => vars.some((v) => r.test(v))).map(([k]) => k);
      if (kinds.includes('goaround')) kinds = kinds.filter((k) => k !== 'land');
      if (kinds.includes('takeoff')) kinds = kinds.filter((k) => k !== 'luaw');
      if (!kinds.length) continue;
      const rwy = parseRunway(vars);
      kinds.forEach((k) => issue(P, k, rwy));
      found.push(`${P.cs} → ${kinds.map((k) => CLR_LABEL[k].toLowerCase()).join(', ')}${rwy ? ' · runway ' + rwy : ''}`);
    }
    if (found.length) broadcast();
    return found;
  }
  // strip buttons: issue a clearance without (or in addition to) saying it
  const BTN_PHRASE = {
    taxi: (P) => (P.intent === 'DEP' ? `${P.cs}, runway ${P.rwy}, taxi via Alpha.` : `${P.cs}, taxi to the gate.`),
    luaw: (P) => `${P.cs}, runway ${P.rwy}, line up and wait.`,
    takeoff: (P) => `${P.cs}, runway ${P.rwy}, cleared for takeoff.`,
    approach: (P) => `${P.cs}, cleared ILS runway ${P.rwy} approach.`,
    land: (P) => `${P.cs}, runway ${P.rwy}, cleared to land.`,
    goaround: (P) => `${P.cs}, go around.`,
  };
  $('strips').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]'); if (!b || !M.isHost) return;
    const P = M.state.players[b.dataset.id]; if (!P) return;
    const kind = b.dataset.act;
    issue(P, kind, null);
    const text = BTN_PHRASE[kind](P);
    const m = { t: 'tx', id: M.myId, from: station(), text, voice: false, det: [`${P.cs} → ${CLR_LABEL[kind].toLowerCase()} (button)`] };
    sendAll(m); showTx(m);
    broadcast();
  });

  // ======================= pilot =======================
  function pilotOnData(d) {
    if (!d || typeof d !== 'object') return;
    switch (d.t) {
      case 'welcome': M.myId = d.you; break;
      case 'reject': msg(d.why || 'Rejected by the room.', true); $('joinBtn').disabled = false; try { M.peer.destroy(); } catch (e) {} break;
      case 'state': { const first = !M.state; M.state = d.state; if (first) { enterRoom(); sysLocal(`You're on frequency with ${station()}. Call them up!`); } onState(d.state); break; }
      case 'tx': showTx(d); break;
      case 'chat': showChat(d); break;
      case 'ptt': setTalking(d.id, !!d.on); if (d.on) squelch(); break;
      case 'sys': sysLocal(clip(d.text, 200), d.cls); break;
    }
  }
  const pSend = (o) => { if (M.hostConn && M.hostConn.open) M.hostConn.send(o); };
  const ACTIONS = {
    DEP: { gate: [['taxi', 'TAXI', ['taxi']]], taxi: [['lineup', 'LINE UP', ['luaw', 'takeoff']], ['takeoff', 'TAKE OFF', ['takeoff']]], lineup: [['takeoff', 'TAKE OFF', ['takeoff']]], takeoff: [] },
    ARR: { inbound: [['final', 'JOIN FINAL', null]], final: [['land', 'LAND', ['land']], ['goaround', 'GO AROUND', null]], goaround: [['inbound', 'REJOIN', null]], land: [['taxiin', 'TAXI TO GATE', ['taxi']]], taxiin: [] },
  };
  const NEED_TEXT = { taxi: 'needs taxi clearance', luaw: 'needs line up / takeoff clearance', takeoff: 'needs takeoff clearance', land: 'needs landing clearance' };
  $('actions').addEventListener('click', (e) => { const b = e.target.closest('button[data-ph]'); if (b && !b.disabled) pSend({ t: 'phase', phase: b.dataset.ph }); });
  document.querySelectorAll('[data-emg]').forEach((b) => b.addEventListener('click', () => pSend({ t: 'emg', emg: b.dataset.emg })));
  $('sqSet').addEventListener('click', () => {
    const v = $('sqInput').value.trim();
    if (/^[0-7]{4}$/.test(v)) pSend({ t: 'squawk', sq: v }); else { $('sqInput').value = ''; $('sqInput').placeholder = '0-7 only'; }
  });
  $('newFlightBtn').addEventListener('click', () => pSend({ t: 'newflight', intent: $('nextIntent').value }));

  // ======================= shared rendering =======================
  const emgLabel = (P) => (P.emg === '7500' ? '7500' : P.emg || null);
  function onState(state) {
    const a = AIRPORTS[state.airport];
    if (!M.mapReady || MAP._apt !== state.airport) { MAP.setAirport(a); MAP.setBackground(false); MAP._apt = state.airport; M.mapIds.clear(); M.mapReady = true; }
    const prev = M.prevPlayers || {};
    const ids = new Set(Object.keys(state.players));
    for (const [id, P] of Object.entries(state.players)) {
      MAP.upsertPlayer({ id, vip: !!P.vip, tag: P.icao, sq: P.sq, emg: emgLabel(P), rwy: P.rwy, rwyKind: P.rwyKind, phase: P.phase, seed: P.seed, mine: id === M.myId, highlight: M.role === 'ATC' });
      if (P.emg && (!prev[id] || prev[id].emg !== P.emg)) (P.emg === 'PAN-PAN' ? chime : alarm)();
    }
    for (const id of M.mapIds) if (!ids.has(id)) MAP.removePlayer(id);
    M.mapIds = ids;
    M.prevPlayers = JSON.parse(JSON.stringify(state.players));
    renderRoster();
    renderBreak();
    if (M.role === 'ATC') renderStrips(); else renderCockpit();
    connectAudio();
  }
  function renderBreak() {
    $('bcastBtn').hidden = !M.isHost;
    const on = !!M.state.aiAtc;
    $('breakBtn').hidden = !M.isHost;
    $('breakBtn').textContent = on ? '▶ Back to work' : '☕ Take a break';
    $('breakBtn').classList.toggle('on', on);
    $('breakBanner').hidden = !on;
    if (on) $('breakBanner').innerHTML = M.isHost
      ? '☕ <b>You\'re on break.</b> 🤖 The AI controller is clearing your traffic. Chat with your pilots in 💬 Chat — you can still key the radio any time. Press <b>Back to work</b> to take over.'
      : `☕ <b>${esc(M.state.atc.name)} is on break</b> — 🤖 an AI controller has the frequency and will clear you. Say hi in 💬 Chat!`;
  }
  function renderRoster() {
    const st = M.state, items = [];
    items.push(`<li class="${M.talking[st.atc.id] ? 'talking' : ''}"><span class="mic"></span><span class="who atc">${esc(station())}${st.aiAtc ? ' 🤖 AI' : ''}</span><span class="nm">${esc(st.atc.name)}${st.aiAtc ? ' ☕' : ''}${st.atc.id === M.myId ? ' (you)' : ''}</span></li>`);
    for (const P of Object.values(st.players)) {
      items.push(`<li class="${M.talking[P.id] ? 'talking' : ''}"><span class="mic"></span><span class="who">${esc(P.cs)}</span><span class="nm">${esc(P.name)}${P.id === M.myId ? ' (you)' : ''}</span></li>`);
    }
    $('roster').innerHTML = items.join('');
    $('rosterCount').textContent = 1 + Object.keys(st.players).length;
  }
  function renderStrips() {
    const list = Object.values(M.state.players);
    $('stripCount').textContent = `${list.length} aircraft`;
    if (!list.length) { $('strips').innerHTML = `<p class="muted">Waiting for pilots. Share room code <b>${esc(M.code)}</b>.</p>`; return; }
    // emergencies first, then arrivals, then departures
    const rank = (P) => (P.emg === 'MAYDAY' || P.emg === '7500' ? 2 : P.emg ? 1 : 0);
    list.sort((a, b) => (rank(b) - rank(a)) || (a.intent === 'ARR' ? -1 : 1) - (b.intent === 'ARR' ? -1 : 1));
    $('strips').innerHTML = list.map((P) => {
      const btn = (k, label, cls = '') => `<button data-act="${k}" data-id="${esc(P.id)}" class="${cls}">${label}</button>`;
      let btns = '';
      if (P.intent === 'DEP') {
        if (P.phase === 'gate') btns = btn('taxi', 'Taxi');
        else if (P.phase === 'taxi' || P.phase === 'lineup') btns = btn('luaw', 'LUAW') + btn('takeoff', 'Takeoff');
      } else {
        if (P.phase === 'inbound' || P.phase === 'goaround') btns = btn('approach', 'Clr approach') + btn('land', 'Land');
        else if (P.phase === 'final') btns = btn('land', 'Land') + btn('goaround', 'Go around', 'ga');
        else if (P.phase === 'land') btns = btn('taxi', 'Taxi to gate');
      }
      const clr = Object.keys(P.clr || {}).filter((k) => P.clr[k]).map((k) => CLR_LABEL[k].toLowerCase());
      return `<div class="mstrip ${P.vip ? 'vip' : ''} ${P.intent === 'ARR' ? 'arr' : ''} ${P.emg === 'PAN-PAN' ? 'urg' : P.emg ? 'emg' : ''}">
        <div class="r1"><span class="cs">${esc(P.cs)}</span><span>${esc(P.type)}</span></div>
        <div class="r2"><span><i>CS</i> ${esc(P.icao)}</span><span><i>SQ</i> ${esc(P.sq)}</span><span>${P.intent === 'ARR' ? '↓ ARR' : '↑ DEP'} ${esc(P.rwy)}</span><span>${esc(PHASE_TEXT[P.phase] || P.phase)}</span>${P.emg ? `<span class="emgtag ${P.emg === 'PAN-PAN' ? 'urg' : ''}">${esc({ MAYDAY: 'MAYDAY · life-threatening', 'PAN-PAN': 'PAN-PAN · not life-threatening', 7500: 'SQUAWK 7500' }[P.emg])}</span>` : ''}<span><i>pilot</i> ${esc(P.name)}</span></div>
        ${clr.length ? `<div class="clr">✓ ${esc(clr.join(' · '))}</div>` : ''}
        ${btns ? `<div class="btns">${btns}</div>` : ''}
      </div>`;
    }).join('');
  }
  function renderCockpit() {
    const P = M.state.players[M.myId];
    if (!P) { $('myStrip').innerHTML = '<div class="head"><span class="cs">Joining…</span></div>'; return; }
    $('myIntent').textContent = P.intent === 'ARR' ? 'ARRIVAL' : 'DEPARTURE';
    $('myStrip').className = 'strip ' + (P.emg ? 'emg' : P.intent === 'ARR' ? 'arr' : '');
    $('myStrip').innerHTML = `<div class="head"><span class="cs">${esc(P.cs)}</span><span class="type">${esc(P.type)}</span></div>
      <div class="ids"><span><i>CALLSIGN</i><b>${esc(P.icao)}</b></span><span><i>SQUAWK</i><b class="${/^7[57]00$/.test(P.sq) ? 'sq-emg' : ''}">${esc(P.sq)}</b></span></div>
      <dl><dt>Status</dt><dd>${esc(PHASE_TEXT[P.phase] || P.phase)}${P.phase === 'takeoff' || P.phase === 'taxiin' ? ' ✓' : ''}</dd>
      <dt>Runway</dt><dd>${esc(P.rwy)}</dd><dt>Station</dt><dd>${esc(station())} ${esc(ap().freq[M.state.pos || 'twr'])}</dd>
      ${P.emg ? `<dt>Emergency</dt><dd>${esc({ MAYDAY: 'MAYDAY (life-threatening)', 'PAN-PAN': 'PAN-PAN (not life-threatening)', 7500: 'Squawk 7500' }[P.emg])}</dd>` : ''}</dl>`;
    if (document.activeElement !== $('sqInput')) $('sqInput').value = P.sq;
    // clearance banner
    const b = $('clrBanner');
    if (P.last) {
      b.hidden = false;
      b.className = 'clr-banner' + (P.last.kind === 'goaround' ? ' warn' : '');
      b.innerHTML = `${esc(CLR_LABEL[P.last.kind])}${P.last.rwy && !['goaround', 'contact'].includes(P.last.kind) ? ' · RWY ' + esc(P.last.rwy) : ''}<small>Read it back, then act on it.</small>`;
      if (P.last.ts !== M.lastClrTs) { M.lastClrTs = P.last.ts; P.last.kind === 'goaround' ? alarm() : chime(); }
    } else b.hidden = true;
    // action buttons
    const acts = (ACTIONS[P.intent] || {})[P.phase] || [];
    $('actions').innerHTML = acts.map(([ph, label, need]) => {
      const ok = !need || need.some((k) => P.clr[k]);
      const sub = need ? (ok ? 'cleared ✓' : NEED_TEXT[need[0]]) : '';
      return `<button class="act ${ph === 'goaround' ? 'ga' : ''}" data-ph="${ph}" ${ok ? '' : 'disabled'}>${label}${sub ? `<small>${sub}</small>` : ''}</button>`;
    }).join('') || `<p class="muted">${P.phase === 'takeoff' ? 'You\'re airborne — flight complete! Start a new flight below.' : 'Parked at the gate — flight complete! Start a new flight below.'}</p>`;
  }

  // ======================= radio log =======================
  function logEl(cls, label, html) {
    const el = document.createElement('div');
    el.className = 'msg ' + cls;
    el.innerHTML = (label ? `<span class="who">${esc(label)}</span>` : '') + html;
    $('log').appendChild(el); $('log').scrollTop = $('log').scrollHeight;
  }
  function sysLocal(text, cls = '') { logEl('sys ' + cls, '', esc(text)); }
  function showTx(m) {
    const mine = m.id === M.myId, isAtc = M.state && m.id === M.state.atc.id;
    const body = m.voice ? `🎙 ${esc(m.text || '(voice)')}` : esc(m.text);
    const det = (m.det || []).map((d) => `<span class="det">✓ ${esc(d)}</span>`).join('');
    if (m.bcast) {
      logEl('bcast', `📢 ALL STATIONS · ${m.from}`, body);
      if (!mine) { chime(); setTimeout(chime, 260); }
      if (M.role === 'PILOT') {
        const b = $('bcastBanner'); b.hidden = false;
        b.innerHTML = `📢 ANNOUNCEMENT FROM ${esc(m.from)}<small>${esc(m.text || 'Voice announcement — listen in!')} · Acknowledge with your callsign.</small>`;
        clearTimeout(M.bcTimer); M.bcTimer = setTimeout(() => (b.hidden = true), 30000);
      }
      if (!m.voice && !mine && $('optRead').checked) ttsSay(m.text, m.id);
      return;
    }
    logEl(m.id === 'ai-atc' ? 'ai' : mine ? 'mine' : isAtc ? 'atc' : 'pilot', mine ? `You · ${m.from}` : m.from, body + det);
    if (!m.voice && !mine && $('optRead').checked) ttsSay(m.text, m.id);
  }
  function showChat(m) {
    const mine = m.id === M.myId;
    logEl('chat' + (mine ? ' mine' : ''), `💬 ${mine ? 'You' : m.from}`, esc(m.text));
    if (!mine) beep(1500, 0.03, 0.03);
  }
  function setTalking(id, on) {
    M.talking[id] = on;
    const anyone = Object.entries(M.talking).filter(([k, v]) => v && k !== M.myId).map(([k]) => k);
    const names = anyone.map((k) => (M.state.players[k] ? M.state.players[k].cs : station()));
    $('onAir').hidden = !names.length; $('onAir').textContent = names.length ? `● ${names.join(', ')} transmitting` : '';
    if (M.state) renderRoster();
  }

  // ======================= voice mesh =======================
  function connectAudio() {
    if (!M.mic || !M.peer) return;
    const ids = roomIds();
    // the peer with the smaller id places the call, so each pair connects exactly once
    for (const id of ids) if (id !== M.myId && !M.calls[id] && M.myId < id) {
      try { const c = M.peer.call(id, M.mic); if (c) attachCall(c); } catch (e) {}
    }
    for (const id of Object.keys(M.calls)) if (!ids.includes(id)) { M.calls[id].close(); delete M.calls[id]; dropRemote(id); }
  }
  function attachCall(c) {
    M.calls[c.peer] = c;
    c.on('stream', (s) => playRemote(c.peer, s));
    const gone = () => { if (M.calls[c.peer] === c) delete M.calls[c.peer]; dropRemote(c.peer); };
    c.on('close', gone); c.on('error', gone);
  }

  // ======================= push to talk + transcription =======================
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let pttDown = false, rec = null, finals = [], interim = '';
  function micOn(on) { if (M.mic) M.mic.getAudioTracks().forEach((t) => (t.enabled = on)); }
  function sendPtt(on) { if (M.isHost) sendAll({ t: 'ptt', id: M.myId, on }); else pSend({ t: 'ptt', on }); }
  function pttStart() {
    if (pttDown || !M.state || $('ptt').disabled) return;
    pttDown = true; speechSynthesis.cancel();
    $('ptt').classList.add('on'); $('live').classList.add('hot'); $('live').textContent = '● On air…';
    beep(1200, 0.04); micOn(true); sendPtt(true); setTalking(M.myId, true);
    finals = []; interim = '';
    if (!SR || M.noMic) return;
    rec = new SR(); rec.lang = 'en-US'; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 3;
    rec.onresult = (e) => {
      interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finals.push(Array.from(r).map((x) => x.transcript)); else interim += r[0].transcript;
      }
      $('live').textContent = '● ' + (finals.map((f) => f[0]).join(' ') + ' ' + interim).trim();
    };
    rec.onend = () => { rec = null; if (!pttDown) finishTx(); };
    try { rec.start(); } catch (e) {}
  }
  function pttStop() {
    if (!pttDown) return;
    pttDown = false;
    $('ptt').classList.remove('on'); $('live').classList.remove('hot');
    squelch();
    setTimeout(() => { if (!pttDown) micOn(false); }, 300); // tail so the last word gets through
    sendPtt(false); setTalking(M.myId, false);
    if (rec) setTimeout(() => rec && rec.stop(), 300); else finishTx();
  }
  function finishTx() {
    const primary = (finals.map((f) => f[0]).join(' ') + ' ' + interim).trim();
    const cands = [primary];
    finals.forEach((alts, i) => alts.slice(1).forEach((alt) => cands.push(finals.map((f, j) => (j === i ? alt : f[0])).join(' ') + ' ' + interim)));
    transmit(cands.filter((c) => c.trim()), true);
    $('live').textContent = 'Hold to talk. Everyone on frequency hears you.';
  }
  function transmit(cands, voice) {
    const text = clip(cands[0] || '', 300);
    if (!voice && !text) return;
    if (M.isHost) {
      const det = text ? detectClearances(cands) : [];
      const m = { t: 'tx', id: M.myId, from: station(), text, voice, det, bcast: M.bcastNext };
      if (M.bcastNext) { setBcast(false); sysLocal('✈ Announcement sent — back to individual aircraft'); }
      sendAll(m); showTx(m);
    } else {
      pSend({ t: 'tx', text, voice });
      showTx({ id: M.myId, from: M.myCs, text, voice });
    }
  }

  const ptt = $('ptt');
  ptt.addEventListener('pointerdown', (e) => { e.preventDefault(); ptt.setPointerCapture(e.pointerId); pttStart(); });
  ptt.addEventListener('pointerup', pttStop);
  ptt.addEventListener('pointercancel', pttStop);
  const typing = (el) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName);
  // Space = push-to-talk. Block the browser's default (page scroll, or "clicking" a focused button) on
  // every key event — including the auto-repeats Chrome sends while the key is held down.
  const typingIn = (el) => el && (['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName) || el.isContentEditable);
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || typingIn(e.target)) return;
    e.preventDefault();
    if (!e.repeat) pttStart();
  }, { capture: true });
  window.addEventListener('keyup', (e) => {
    if (e.code !== 'Space' || typingIn(e.target)) return;
    e.preventDefault(); pttStop();
  }, { capture: true });
  window.addEventListener('blur', () => pttStop()); // let go of the key in another window -> stop transmitting
  let mode = 'radio';
  function setMode(m) {
    mode = m;
    document.querySelectorAll('.mode').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
    $('typedInput').placeholder = m === 'chat' ? 'Chat with everyone in the room (off-frequency)…' : '…or type a transmission (read aloud to others)';
  }
  document.querySelectorAll('.mode').forEach((b) => b.addEventListener('click', () => { setMode(b.dataset.mode); $('typedInput').focus(); }));
  $('typed').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = clip($('typedInput').value.trim(), 300); if (!v || !M.state) return;
    $('typedInput').value = '';
    if (mode === 'chat') {
      if (M.isHost) relayChat(M.myId, `${M.name} · ATC`, v);
      else { pSend({ t: 'chat', text: v }); showChat({ id: M.myId, text: v }); }
      return;
    }
    squelch(); transmit([v], false);
  });

  // ======================= break: AI controller =======================
  const aiLast = {}, aiAck = {};
  let aiRunwayTs = 0;
  function setBcast(on) {
    M.bcastNext = on;
    $('bcastBtn').classList.toggle('on', on);
    $('bcastBtn').textContent = on ? '✈ Back to aircraft' : '📢 All Stations';
    $('bcastBtn').title = on ? 'Cancel — go back to talking to individual aircraft' : 'Your next transmission goes out as an announcement to every aircraft';
    document.querySelector('#ptt .ptt-label').textContent = on ? '📢 HOLD TO ANNOUNCE TO ALL' : 'HOLD TO TRANSMIT';
    $('live').textContent = on ? '📢 Your next transmission goes to ALL aircraft. Changed your mind? Click "Back to aircraft".' : 'Hold to talk. Everyone on frequency hears you.';
  }
  $('bcastBtn').addEventListener('click', () => setBcast(!M.bcastNext));
  $('breakBtn').addEventListener('click', () => {
    if (!M.isHost) return;
    M.state.aiAtc = !M.state.aiAtc;
    const now = Date.now();
    for (const id of Object.keys(M.state.players)) aiLast[id] = now - 3500; // start soon, not all at once
    sys(M.state.aiAtc ? `☕ ${M.name} is on break — 🤖 the AI controller has the frequency. Say hi in 💬 Chat!` : `▶ ${M.name} is back on frequency.`);
    setMode(M.state.aiAtc ? 'chat' : 'radio');
    broadcast();
  });
  function aiTx(text, det) {
    const m = { t: 'tx', id: 'ai-atc', from: `🤖 ${station()} (AI)`, text, voice: false, det: det ? [det] : [] };
    sendAll(m); showTx(m);
  }
  function aiTick() {
    if (!M.isHost || !M.state || !M.state.aiAtc) return;
    const now = Date.now(), a = ap();
    const rank = (P) => (P.emg === 'MAYDAY' || P.emg === '7500' ? 2 : P.emg ? 1 : 0);
    const list = Object.values(M.state.players).sort((x, y) => rank(y) - rank(x));
    for (const P of list) {
      if (now - (aiLast[P.id] || 0) < 6000) continue;
      const go = (kinds, text) => {
        kinds.forEach((k) => issue(P, k, null));
        aiLast[P.id] = now;
        aiTx(text, `${P.cs} → ${kinds.length ? kinds.map((k) => CLR_LABEL[k].toLowerCase()).join(', ') : 'acknowledged'} (AI)`);
        broadcast();
      };
      // emergencies first: Mayday gets cleared to land with the trucks rolling, Pan-Pan gets priority
      if (P.emg && aiAck[P.id] !== P.emg) {
        aiAck[P.id] = P.emg;
        const arrAirborne = P.intent === 'ARR' && !['land', 'taxiin'].includes(P.phase);
        if (P.emg === 'PAN-PAN') go(arrAirborne ? ['approach'] : [], `${P.cs}, roger pan-pan, priority handling approved, cleared direct ${a.city}, expect runway ${P.intent === 'ARR' ? P.rwy : a.arr[0]}.`);
        else if (P.emg === '7500') go([], `${P.cs}, verify squawking 7500.`);
        else go(arrAirborne ? ['approach', 'land'] : [], `${P.cs}, roger Mayday. ${arrAirborne ? `Runway ${P.rwy}, cleared to land, ` : ''}emergency equipment standing by.`);
        return; // one transmission per tick, like a real frequency
      }
      if (!P.emg) delete aiAck[P.id];
      const wind = `wind ${String(Math.round((a.wind[0] + a.wind[1]) / 20) * 10).padStart(3, '0')} at 8`;
      if (P.intent === 'DEP') {
        if (P.phase === 'gate' && !P.clr.taxi) { go(['taxi'], `${P.cs}, runway ${P.rwy}, taxi via Alpha.`); return; }
        if ((P.phase === 'taxi' || P.phase === 'lineup') && !P.clr.takeoff && now - aiRunwayTs > 14000) {
          aiRunwayTs = now; go(['takeoff'], `${P.cs}, ${wind}, runway ${P.rwy}, cleared for takeoff.`); return;
        }
      } else {
        if ((P.phase === 'inbound' || P.phase === 'goaround') && !P.clr.approach) { go(['approach'], `${P.cs}, cleared ILS runway ${P.rwy} approach.`); return; }
        if (P.phase === 'final' && !P.clr.land && now - aiRunwayTs > 12000) {
          aiRunwayTs = now; go(['land'], `${P.cs}, ${wind}, runway ${P.rwy}, cleared to land.`); return;
        }
        if (P.phase === 'land' && !P.clr.taxi) { go(['taxi'], `${P.cs}, turn left next taxiway, taxi to the gate.`); return; }
      }
    }
  }
  setInterval(aiTick, 2500);

  window.__mp = M; // handy for debugging in the console
  setInterval(() => { if (M.state) connectAudio(); }, 5000); // retry any voice links that didn't connect
  MAP.init($('map'));
  MAP.setAirport(AIRPORTS.KLAX); MAP._apt = 'KLAX'; // idle preview behind the lobby
})();
