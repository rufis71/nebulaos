/* ATC Academy — UI, radio audio, voice in/out, game loop */
(() => {
  'use strict';
  const { SCENARIOS, AIRPORTS, INFO, grade, pilotReply, speakable, rand, normalizeVariants } = window.ATC;
  const $ = (id) => document.getElementById(id);

  // ---------------- state ----------------
  const S = {
    airport: AIRPORTS.KLAX, pos: 'ALL', info: rand(INFO), staticOn: true,
    scen: null, built: null, stepIdx: 0, attempts: 0, hinted: false, lastId: null,
    session: 0, streak: 0, tx: 0, firstTry: 0, busy: false, voice: null,
    stats: { total: 0, bestStreak: 0 }, trainee: true,
  };
  const POS_NAME = { ALL: 'Mixed', DEL: 'Clearance', GND: 'Ground', TWR: 'Tower', APP: 'Approach', EMG: 'Emergency' };
  const KIND = { DEP: ['DEPARTURE', 'var(--blue)', ''], ARR: ['ARRIVAL', 'var(--amber)', 'arr'], OVR: ['OVERFLIGHT', 'var(--blue)', ''], EMG: ['EMERGENCY', 'var(--red)', 'emg'], BCAST: ['📢 ALL STATIONS', '#c39bff', 'bcast'], VIP: ['★ PRESIDENTIAL', '#e9c46a', 'vip'], URG: ['URGENCY', 'var(--amber)', 'urg'], SEC: ['SECURITY', 'var(--red)', 'sec'] };
  const RANKS = [[0, 'TRAINEE'], [800, 'DEVELOPMENTAL'], [2500, 'CERTIFIED (CPC)'], [6000, 'FLM'], [12000, 'TOWER CHIEF']];

  // ---------------- storage ----------------
  const store = {
    async get() {
      try { if (chrome?.storage?.local) return (await chrome.storage.local.get('atc')).atc || null; } catch (e) {}
      try { return JSON.parse(localStorage.getItem('atc') || 'null'); } catch (e) { return null; }
    },
    async set(v) {
      try { if (chrome?.storage?.local) return chrome.storage.local.set({ atc: v }); } catch (e) {}
      try { localStorage.setItem('atc', JSON.stringify(v)); } catch (e) {}
    },
  };

  // ---------------- radio sounds ----------------
  let ac = null, noiseBuf = null, bed = null;
  function audio() {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  function noise(gain, dur) {
    const a = audio();
    const src = a.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.7;
    const g = a.createGain(); g.gain.value = gain;
    src.connect(bp).connect(g).connect(a.destination); src.start();
    if (dur) { g.gain.setValueAtTime(gain, a.currentTime + dur - 0.03); g.gain.linearRampToValueAtTime(0, a.currentTime + dur); src.stop(a.currentTime + dur + 0.02); }
    return { stop: () => { try { g.gain.linearRampToValueAtTime(0, a.currentTime + 0.05); src.stop(a.currentTime + 0.08); } catch (e) {} } };
  }
  function squelch() { if (S.staticOn) noise(0.22, 0.14); }
  function beep(f = 1050, dur = 0.06) {
    if (!S.staticOn) return;
    const a = audio(), o = a.createOscillator(), g = a.createGain();
    o.frequency.value = f; g.gain.value = 0.05; o.connect(g).connect(a.destination);
    o.start(); o.stop(a.currentTime + dur);
  }

  // ---------------- text to speech (the pilots) ----------------
  // Rank the computer's voices so pilots get the most human-sounding ones available.
  const NOVELTY = /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|princess|deranged|hysterical|grandma|grandpa|eddy|flo|reed|rocko|sandy|shelley)\b/i;
  const GOOD_NAMES = /\b(samantha|ava|zoe|allison|evan|nathan|tom|daniel|karen|moira|tessa|serena|aaron|nicky|susan|joelle|noelle|oliver|arthur|martha|catherine|gordon|lee|aria|jenny|guy|davis|jane|jason|tony|nancy|sara|ryan|sonia|libby|natasha|william)\b/i;
  function voiceScore(v) {
    let s = 0;
    if (/natural|neural|premium|enhanced|online|wavenet|studio/i.test(v.name)) s += 100;
    if (/google/i.test(v.name)) s += 60;
    if (GOOD_NAMES.test(v.name)) s += 40;
    if (/^en[-_]US/i.test(v.lang)) s += 10; else if (/^en[-_](GB|AU|IE|CA|NZ)/i.test(v.lang)) s += 8;
    if (!v.localService) s += 5;
    if (/compact|espeak|robot/i.test(v.name)) s -= 80;
    return s;
  }
  let voices = [];
  function loadVoices() {
    const all = speechSynthesis.getVoices();
    let en = all.filter((v) => /^en([-_]|$)/i.test(v.lang) && !NOVELTY.test(v.name));
    if (!en.length) en = all.filter((v) => !NOVELTY.test(v.name));
    voices = en.map((v) => ({ v, score: voiceScore(v) })).sort((a, b) => b.score - a.score);
    fillVoiceSelect();
  }
  function fillVoiceSelect() {
    const sel = $('selVoice'); if (!sel) return;
    const keep = S.voiceName || sel.value || 'auto';
    sel.innerHTML = '<option value="auto">Auto — best voices, a different pilot each time</option>' +
      voices.map(({ v, score }) => `<option value="${escapeHtml(v.name)}">${escapeHtml(v.name)} (${v.lang})${score >= 100 ? ' ★' : ''}</option>`).join('');
    sel.value = [...sel.options].some((o) => o.value === keep) ? keep : 'auto';
  }
  if ('speechSynthesis' in window) { setTimeout(loadVoices, 0); speechSynthesis.onvoiceschanged = loadVoices; }
  function pickVoice() {
    let v = null;
    if (S.voiceName && S.voiceName !== 'auto') v = (voices.find((x) => x.v.name === S.voiceName) || {}).v || null;
    if (!v && voices.length) {
      // the top tier of voices (within 40 points of the best), up to six of them, for variety between aircraft
      const best = voices[0].score;
      const tier = voices.filter((x) => x.score >= best - 40).slice(0, 6);
      v = rand(tier).v;
    }
    // small natural variations; big pitch shifts are what make TTS sound robotic
    return { v, rate: 1.02 + Math.random() * 0.1, pitch: 0.96 + Math.random() * 0.08 };
  }
  // Light touches that make a TTS line sound spoken rather than read
  function humanize(text) {
    let t = text;
    if (Math.random() < 0.18 && !/^(uh|mayday|pan)/i.test(t)) t = rand(['Uh, ', 'Okay, ', 'Alright, ']) + t;
    return t.replace(/ — /g, ', ');
  }
  function say(text, opts = {}) {
    return new Promise((resolve) => {
      if (!('speechSynthesis' in window)) return resolve();
      speechSynthesis.cancel();
      const p = opts.voice || S.voice || pickVoice();
      // speak sentence by sentence with a short breath between: more natural, and avoids Chrome cutting off long lines
      const chunks = speakable(opts.raw ? text : humanize(text)).match(/[^.!?]+[.!?]*/g) || [text];
      let i = 0, done = false;
      const fin = () => { if (done) return; done = true; clearTimeout(safety); if (bed) { bed.stop(); bed = null; } squelch(); resolve(); };
      const next = () => {
        if (done) return;
        if (i >= chunks.length) return fin();
        const u = new SpeechSynthesisUtterance(chunks[i++].trim());
        if (p.v) u.voice = p.v;
        u.rate = p.rate; u.pitch = p.pitch;
        u.onend = () => setTimeout(next, 120 + Math.random() * 120);
        u.onerror = fin;
        speechSynthesis.speak(u);
      };
      squelch();
      setTimeout(() => { if (S.staticOn) bed = noise(0.016); next(); }, 160);
      const safety = setTimeout(fin, 5000 + text.length * 120);
    });
  }

  // ---------------- comms log ----------------
  function log(who, text, cls = '', forLabel = null) {
    const el = document.createElement('div');
    el.className = `msg ${who} ${cls}`;
    const label = forLabel || (who === 'pilot' ? (S.built?.ac.speaker || S.built?.ac.display || 'Pilot') : who === 'you' ? 'You (ATC)' : who === 'ai' ? '🤖 AI ATC' : '');
    el.innerHTML = (label ? `<span class="who">${label}</span>` : '') + escapeHtml(text);
    $('log').appendChild(el);
    $('log').scrollTop = $('log').scrollHeight;
    return el;
  }
  const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  async function pilotSay(text, label = null) {
    S.busy = true; setControls();
    const el = log('pilot', text, 'speaking', label);
    await say(text);
    el.classList.remove('speaking');
    S.busy = false; setControls();
  }

  // ---------------- UI renders ----------------
  function renderStrip() {
    const b = S.built, st = b.steps[S.stepIdx];
    const strip = $('strip');
    strip.className = 'strip ' + KIND[b.kind][2];
    const rows = Object.entries(st.strip).map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join('');
    const emgCode = /^7[57]00$/.test(b.ac.squawk);
    strip.innerHTML = `<div class="head"><span class="cs">${escapeHtml(b.ac.display)}</span><span class="type">${b.ac.type}</span></div>
      <div class="ids"><span><i>CALLSIGN</i><b>${escapeHtml(b.ac.icao)}</b></span><span><i>SQUAWK</i><b class="${emgCode ? 'sq-emg' : ''}">${b.ac.squawk}</b></span></div>
      <div class="req">${escapeHtml(b.request)} · step ${S.stepIdx + 1}/${b.steps.length}</div><dl>${rows}</dl>`;
    $('kindTag').textContent = KIND[b.kind][0];
    $('kindTag').style.color = KIND[b.kind][1];
    $('task').textContent = st.task;
    $('model').hidden = true; $('model').textContent = st.model;
    renderTrainee();
    $('freq').textContent = b.freq;
    $('station').textContent = b.station;
  }
  function renderTrainee() {
    const st = S.built && S.built.steps[S.stepIdx];
    $('traineeBtn').textContent = S.trainee ? 'Trainee mode: ON' : 'Trainee mode: OFF';
    $('traineeBtn').classList.toggle('on', S.trainee);
    $('say').hidden = !S.trainee || !st;
    $('hintBtn').hidden = S.trainee;
    if (!st) return;
    $('sayText').textContent = '“' + st.model + '”';
    $('sayAlt').hidden = !st.goAround;
    if (st.goAround) $('sayAlt').innerHTML = 'Or, to send them around: <b>“' + escapeHtml(st.goAround) + '”</b>';
  }
  function renderStats() {
    // remember score, streak and accuracy between sessions
    Object.assign(S.stats, { session: S.session, streak: S.streak, tx: S.tx, firstTry: S.firstTry });
    store.set(S.stats);
    $('score').textContent = S.session;
    $('streak').textContent = S.streak;
    $('acc').textContent = S.tx ? Math.round((S.firstTry / S.tx) * 100) + '%' : '—';
    const total = S.stats.total;
    $('rank').textContent = RANKS.filter(([n]) => total >= n).pop()[1];
    $('rank').title = `Career points: ${total} · Best streak: ${S.stats.bestStreak}`;
  }
  function renderGrade(g, pts) {
    const items = g.results.map((r) => `<li class="${r.ok ? 'ok' : 'no'}"><span class="mark">${r.ok ? '✓' : '✗'}</span>${escapeHtml(r.label)}</li>`).join('');
    const forb = g.forbidden ? `<li class="no"><span class="mark">!</span>${escapeHtml(g.forbidden.why || 'Wrong instruction for this situation')}</li>` : '';
    $('grade').innerHTML = `<div class="verdict ${g.ok ? 'ok' : 'no'}">${g.ok ? 'READBACK ✓' : 'SAY AGAIN ✗'} ${g.ok ? `<span class="pts">+${pts}</span>` : ''}</div>
      <ul>${items}${forb}</ul>
      <div class="heard">Heard: <code>${escapeHtml(g.raw)}</code></div>`;
  }
  function setControls() {
    const live = !!S.built && !S.paused;
    $('ptt').disabled = !live;
    const typeable = chatMode ? S.recent.length > 0 : live;
    $('typedInput').disabled = !typeable; $('typedBtn').disabled = !typeable;
    $('replayBtn').disabled = !live || S.busy;
    $('skipBtn').disabled = !live;
    $('hintBtn').disabled = !live || S.hinted;
  }

  // ---------------- game loop ----------------
  function nextScenario() {
    if (S.suspended && !S.pendingDrill && S.suspended.stepIdx >= S.suspended.built.steps.length) {
      log('sys', `✓ ${S.suspended.built.ac.display} complete`); S.suspended = null; // they were already done
    }
    if (S.suspended && !S.pendingDrill) {
      const r = S.suspended; S.suspended = null;
      Object.assign(S, { built: r.built, scen: r.scen, stepIdx: r.stepIdx, voice: r.voice });
      log('sys', `✈ Back to ${r.built.ac.display} — they're still waiting on you`);
      $('hdrPos').textContent = POS_NAME[S.scen.pos === 'EMG' ? 'APP' : S.scen.pos] || 'Tower';
      mapFocus(); const ph = PHASES[S.scen.id]; if (ph && ph[S.stepIdx]) MAP.setPhase(ph[S.stepIdx]);
      updateBcastBtn(); runStep();
      return;
    }
    let pool;
    if (S.pendingDrill) { pool = SCENARIOS.filter((s) => s.drill === S.pendingDrill); S.pendingDrill = null; S.pendingDrillUsed = true; }
    else if (S.pos === 'ALL') {
      // mixed shifts: roughly 1 in 7 aircraft has an emergency
      const emg = Math.random() < 0.15;
      pool = SCENARIOS.filter((s) => !s.manual && (emg ? s.pos === 'EMG' : s.pos !== 'EMG') && s.id !== S.lastId);
    } else pool = SCENARIOS.filter((s) => !s.manual && s.pos === S.pos && s.id !== S.lastId);
    if (!S.pendingDrillUsed) {
      const rare = pool.filter((s) => s.rare), common = pool.filter((s) => !s.rare);
      pool = rare.length && (Math.random() < 0.08 || !common.length) ? rare : common;
    }
    S.pendingDrillUsed = false;
    S.scen = rand(pool); S.lastId = S.scen.id;
    $('hdrPos').textContent = POS_NAME[S.pos === 'EMG' || S.scen.pos === 'EMG' ? 'APP' : S.scen.pos] || 'Tower';
    S.built = S.scen.build(S.airport, { info: S.info });
    S.stepIdx = 0; S.voice = pickVoice();
    log('sys', `— ${S.scen.title} · ${S.built.station} ${S.built.freq} —`, S.scen.id === 'emg-panpan' ? 'urg' : S.scen.pos === 'EMG' ? 'alert' : '');
    if (S.scen.pos === 'EMG') { beep(660, 0.12); setTimeout(() => beep(660, 0.12), 180); }
    // callsign + transponder code for the strip and the map tag
    const b = S.built, id = S.scen.id;
    b.ac.icao = b.ac.icao || MAP.icao(b.ac.display, !!b.ac.ga);
    const assigned = b.steps.map((st) => st.strip.Squawk).find(Boolean);
    b.ac.squawk = b.kind === 'BCAST' ? '—' : id === 'emg-sec4' ? '7500' : (id === 'emg-mayday' || id === 'emg-sec3') ? '7700' : assigned || MAP.squawk();
    mapFocus();
    rememberForChat();
    updateBcastBtn();
    runStep();
  }
  async function runStep() {
    S.attempts = 0; S.hinted = false; S.stepReady = false;
    renderStrip(); setControls();
    const st = S.built.steps[S.stepIdx];
    if (st.pilot) {
      await new Promise((r) => setTimeout(r, 500));
      await pilotSay(st.pilot);
      $('live').textContent = 'Your turn — hold to transmit.';
    } else {
      $('live').textContent = 'Your call — you initiate this transmission.';
      beep(880, 0.08);
    }
    $('live').classList.remove('hot');
    S.stepReady = true;
    if (S.paused) $('live').textContent = '⏸ Paused — the AI controller is working this one.';
  }

  // ---------------- chat with the AI pilots ----------------
  S.recent = [];
  let chatMode = false;
  const PC = window.PilotChat;
  function rememberForChat() {
    const b = S.built;
    if (b.kind === 'BCAST') return;
    S.recent = [{ key: b.ac.display, ac: b.ac, kind: b.kind, title: S.scen.title, request: b.request, voice: S.voice, built: b }]
      .concat(S.recent.filter((r) => r.key !== b.ac.display)).slice(0, 5);
    const sel = $('chatWith');
    sel.innerHTML = S.recent.map((r, i) => `<option value="${i}">${escapeHtml(r.key)}${i === 0 ? ' (current)' : ''}</option>`).join('');
    sel.value = '0';
    setControls();
  }
  function situationFor(r) {
    if (r.built === S.built && S.built) {
      const st = S.built.steps[S.stepIdx];
      return `${r.request} — ${r.title.toLowerCase()}; the controller is about to: ${st.task.replace(/\.$/, '').toLowerCase()}`;
    }
    return `you already finished talking to this controller on frequency earlier (${r.title.toLowerCase()}), and things went fine`;
  }
  function setChatMode(on) {
    chatMode = on;
    document.querySelectorAll('.mode').forEach((b) => b.classList.toggle('on', (b.dataset.mode === 'chat') === on));
    $('chatBar').hidden = !on;
    $('typedInput').placeholder = on ? 'Say something to the pilot…' : '…or type your transmission and press Enter';
    setControls();
    if (on && !S.recent.length) $('chatStatus').textContent = 'Start a shift to meet some pilots.';
    else if (on) showChatStatus();
  }
  document.querySelectorAll('.mode').forEach((b) => b.addEventListener('click', () => { setChatMode(b.dataset.mode === 'chat'); if (!$('typedInput').disabled) $('typedInput').focus(); }));
  function showChatStatus() {
    const st = PC.status();
    $('aiEnable').hidden = !(st.mode !== 'ai' && (st.availability === 'downloadable' || st.availability === 'downloading'));
    $('chatStatus').textContent = st.mode === 'ai' ? '🧠 Smart AI pilots on (Chrome built-in AI)'
      : st.availability === 'unavailable' ? 'Basic pilot chat — Chrome’s built-in AI isn’t available on this computer'
      : 'Basic pilot chat';
  }
  $('aiEnable').addEventListener('click', async () => {
    $('aiEnable').disabled = true; $('chatStatus').textContent = 'Downloading Chrome’s AI model (one time)…';
    await PC.enable((f) => { $('chatStatus').textContent = `Downloading Chrome’s AI model… ${Math.round(f * 100)}%`; });
    $('aiEnable').disabled = false; showChatStatus();
  });
  function chatBubble(label, text, mine, extra = '') {
    const el = document.createElement('div');
    el.className = 'msg chat' + (mine ? ' mine' : '') + extra;
    el.innerHTML = `<span class="who">💬 ${escapeHtml(label)}</span>${escapeHtml(text)}`;
    $('log').appendChild(el); $('log').scrollTop = $('log').scrollHeight;
    return el;
  }
  async function sendChat(text) {
    const r = S.recent[+$('chatWith').value || 0]; if (!r) return;
    const current = r.built === S.built && S.built;
    const short = !current ? 'all done with you on frequency — thanks for the help'
      : { DEP: 'waiting on our clearance down there', ARR: 'setting up to come in and land', OVR: 'just passing through your airspace', EMG: 'dealing with a situation, but we’ve got it under control', URG: 'handling a minor issue, nothing too serious', SEC: 'sorting out a cabin issue, all under control' }[r.kind] || 'flying along';
    const p = PC.persona(r.ac, { city: S.airport.city, apt: S.airport.id, kind: r.kind, situation: situationFor(r), short });
    chatBubble('You', text, true);
    const label = `${PC.title(p)} · ${r.key}`;
    const typing = chatBubble(label, '…', false, ' typing');
    const reply = await PC.reply(p, text);
    typing.classList.remove('typing');
    typing.innerHTML = `<span class="who">💬 ${escapeHtml(label)}</span>${escapeHtml(reply)}`;
    $('log').scrollTop = $('log').scrollHeight;
    // read it out in that pilot's voice (no radio static — this is off-frequency)
    if ('speechSynthesis' in window && !S.busy) {
      const u = new SpeechSynthesisUtterance(reply);
      if (r.voice && r.voice.v) u.voice = r.voice.v;
      u.rate = 1.05; speechSynthesis.speak(u);
    }
  }
  PC.init().then(showChatStatus);

  // every aircraft on frequency answers an "all stations" call, one after another, each in their own voice
  async function playAcks(acks) {
    MAP.broadcast();
    const keep = S.voice;
    for (const a of acks) {
      if (!S.built) break;
      S.voice = pickVoice();
      await pilotSay(a.text, a.cs);
      await new Promise((r) => setTimeout(r, 250));
    }
    S.voice = keep;
  }

  // ---------------- pause: the AI controller takes the frequency ----------------
  let aiVoice = null;
  async function aiHandle() {
    if (!S.paused || !S.built || S.busy || S.aiBusy || !S.stepReady) return;
    S.aiBusy = true;
    try {
      await new Promise((r) => setTimeout(r, 1300));
      if (!S.paused || !S.built || S.busy) return;
      const b = S.built, st = b.steps[S.stepIdx];
      log('ai', st.model);
      if (!aiVoice) aiVoice = pickVoice();
      S.busy = true; setControls();
      await say(st.model, { voice: aiVoice, raw: true });
      S.busy = false;
      if (S.built !== b) return;
      mapAdvance();
      if (st.acks) await playAcks(st.acks); else await pilotSay(st.readback);
      if (S.built !== b) return;
      S.stepIdx++;
      if (S.stepIdx < b.steps.length) setTimeout(runStep, 700);
      else { log('sys', '✓ AI controller handled that one'); S.built = null; setControls(); setTimeout(nextScenario, 1500); }
    } finally { S.aiBusy = false; }
  }
  setInterval(aiHandle, 600);
  function setPaused(on) {
    S.paused = on;
    $('pauseBtn').textContent = on ? '▶ Resume' : '⏸ Pause';
    $('pauseBtn').classList.toggle('on', on);
    $('pauseBanner').hidden = !on;
    setChatMode(on);
    if (on) { pttStop(); log('sys', '⏸ You\'re on break — the AI controller has the frequency. Say hi to your pilots in 💬 Chat!'); $('live').textContent = '⏸ Paused — the AI controller is working the traffic.'; }
    else { log('sys', '▶ You have the frequency again.'); $('live').textContent = 'Your frequency — hold to transmit.'; }
    setControls();
  }
  async function handleTransmission(candidates) {
    candidates = candidates.map((c) => c.trim()).filter(Boolean);
    if (!candidates.length) { $('live').textContent = "Didn't catch that — hold the button while you speak."; return; }
    if (!S.built || S.busy && !S.built) return;
    const st = S.built.steps[S.stepIdx];
    // landing steps: "go around" is your call to make, instead of a landing clearance
    const gaCall = st.goAround && candidates.find((c) => normalizeVariants(c).some((v) => /\bgo\s*around\b/.test(v) && st.expect[0].re.test(v)));
    if (gaCall) {
      S.attempts++; if (S.attempts === 1) { S.tx++; S.firstTry++; S.streak++; }
      log('you', gaCall);
      const pts = 50; S.session += pts; S.stats.total += pts; store.set(S.stats); renderStats();
      $('grade').innerHTML = `<div class="verdict ok">GO AROUND ✓ <span class="pts">+${pts}</span></div><p class="muted">You sent ${escapeHtml(S.built.ac.short)} around instead of clearing them to land. They'll be re-sequenced.</p><div class="heard">Heard: <code>${escapeHtml(gaCall)}</code></div>`;
      MAP.setPhase('goaround');
      await pilotSay(`Going around, ${S.built.ac.short}.`);
      log('sys', '↻ Sent around — next traffic incoming'); S.built = null; setControls(); setTimeout(nextScenario, 1800);
      return;
    }
    const g = grade(st, candidates);
    S.attempts++;
    log('you', g.raw, g.ok ? '' : 'bad');
    if (S.attempts === 1) S.tx++;
    if (g.ok) {
      let pts = Math.max(25, 100 - 25 * (S.attempts - 1)); if (S.hinted && !S.trainee) pts = Math.max(10, pts - 30);
      if (S.attempts === 1) { S.firstTry++; S.streak++; } else S.streak = 0;
      if (S.streak >= 5 && S.attempts === 1) pts += 10;
      S.session += pts; S.stats.total += pts; S.stats.bestStreak = Math.max(S.stats.bestStreak, S.streak);
      store.set(S.stats); renderGrade(g, pts); renderStats();
      mapAdvance();
      const worked = S.built;
      S.stepIdx++; // this step is done and scored, even if you switch away during the readback
      if (st.acks) await playAcks(st.acks); else await pilotSay(st.readback);
      if (S.built !== worked) return; // you switched aircraft mid-readback
      if (S.stepIdx < S.built.steps.length) { setTimeout(runStep, 700); }
      else { log('sys', '✓ Aircraft complete — next traffic incoming'); S.built = null; setControls(); setTimeout(nextScenario, 1800); }
    } else {
      S.streak = 0; renderGrade(g, 0); renderStats();
      const worked = S.built;
      await pilotSay(pilotReply(g, S.built.ac));
      if (S.built !== worked) return;
      if (S.attempts >= 3) { $('model').hidden = false; $('live').textContent = 'Tough one — the hint is shown on the left. Try again or skip.'; }
    }
  }

  // ---------------- speech recognition (push to talk) ----------------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, pttDown = false, finals = [], interim = '', micReady = false;
  async function ensureMic() {
    if (micReady) return true;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
      micReady = true; return true;
    } catch (e) {
      $('live').textContent = 'Microphone blocked — allow it in the address bar, or type your transmissions.';
      return false;
    }
  }
  function buildCandidates() {
    // primary transcript + versions using alternative guesses for each segment
    const primary = finals.map((f) => f[0]).join(' ') + ' ' + interim;
    const out = [primary];
    finals.forEach((alts, i) => alts.slice(1).forEach((alt) => {
      out.push(finals.map((f, j) => (j === i ? alt : f[0])).join(' ') + ' ' + interim);
    }));
    return out;
  }
  async function pttStart() {
    if (pttDown || !S.built || S.paused) return;
    pttDown = true;
    speechSynthesis.cancel();
    $('ptt').classList.add('on'); $('live').classList.add('hot'); $('live').textContent = '● Transmitting…';
    beep(1200, 0.04);
    if (!SR) { $('live').textContent = 'Voice input not supported in this browser — type instead.'; return; }
    if (!(await ensureMic())) { pttDown = false; $('ptt').classList.remove('on'); return; }
    finals = []; interim = '';
    rec = new SR();
    rec.lang = 'en-US'; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 3;
    rec.onresult = (e) => {
      interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finals.push(Array.from(r).map((a) => a.transcript));
        else interim += r[0].transcript;
      }
      $('live').textContent = '● ' + (finals.map((f) => f[0]).join(' ') + ' ' + interim).trim();
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed') $('live').textContent = 'Microphone not allowed — check site permissions, or type.';
      else if (e.error === 'network') $('live').textContent = 'Speech service unreachable (needs internet) — type instead.';
    };
    rec.onend = () => {
      const c = buildCandidates();
      rec = null;
      if (!pttDown) handleTransmission(c);
      else { pttDown = false; $('ptt').classList.remove('on'); handleTransmission(c); }
    };
    try { rec.start(); } catch (e) {}
    if (!pttDown) rec.stop(); // released before we got going
  }
  function pttStop() {
    if (!pttDown) return;
    pttDown = false;
    $('ptt').classList.remove('on'); $('live').classList.remove('hot');
    squelch();
    if (rec) setTimeout(() => rec && rec.stop(), 250); // small tail so the last word isn't clipped
  }

  // ---------------- traffic map ----------------
  const MAP = window.ATCMap;
  MAP.init($('map'));
  // where the aircraft is on the map at each step of each scenario: [step0, after step0, after step1, ...]
  const PHASES = {
    'del-ifr': ['gate', 'gate', 'gate'], 'gnd-taxi-out': ['gate', 'taxi'], 'gnd-ga': ['gate', 'taxi'],
    'gnd-taxi-in': ['rollout', 'taxiin', 'taxiin'], 'twr-takeoff': ['hold', 'takeoff'], 'twr-luaw': ['hold', 'lineup', 'takeoff'],
    'twr-land': ['final', 'land', 'taxiin'], 'twr-goaround': ['shortfinal', 'goaround'], 'twr-pattern': ['inbound', 'final'],
    'app-descent': ['inbound', 'inbound'], 'app-ils': ['inbound', 'inbound', 'final', 'final'], 'app-traffic': ['overfly', 'overfly', 'overfly'],
    'vip-arrival': ['final', 'land', 'taxiin'], 'vip-departure': ['hold', 'takeoff', 'takeoff'],
    'emg-mayday': ['inbound', 'inbound', 'inbound', 'final'], 'emg-panpan': ['inbound', 'inbound', 'final'],
    'emg-sec1': ['inbound', 'final'], 'emg-sec2': ['inbound', 'final'], 'emg-sec3': ['inbound', 'inbound', 'final'], 'emg-sec4': ['inbound', 'inbound', 'final'],
  };
  function scenarioRunway(b) {
    for (const st of b.steps) for (const e of st.expect) { const m = /^Runway (\S+)$/.exec(e.label); if (m) return m[1]; }
    for (const st of b.steps) for (const k of ['Runway', 'Departure runway', 'Landed', 'Approach']) {
      const m = st.strip[k] && /(\d{1,2}[LRC]?)$/.exec(String(st.strip[k])); if (m) return m[1];
    }
    return null;
  }
  function mapFocus() {
    const b = S.built, id = S.scen.id;
    if (b.kind === 'BCAST') { MAP.clearFocus(); MAP.broadcast(); return; }
    let rw = scenarioRunway(b);
    let rk = rw && S.airport.dep.includes(rw) ? 'dep' : rw && S.airport.arr.includes(rw) ? 'arr' : null;
    if (b.kind === 'ARR' || ['EMG', 'URG', 'SEC'].includes(b.kind)) { if (rk !== 'arr') { rw = S.airport.arr[0]; rk = 'arr'; } }
    if (b.kind === 'DEP' && !rk) { rw = S.airport.dep[0]; rk = 'dep'; }
    if (b.kind === 'OVR') { rw = null; rk = null; }
    if (id === 'gnd-taxi-in') rk = 'arr';
    const emg = b.kind === 'URG' ? 'PAN-PAN' : id === 'emg-sec4' ? '7500' : b.kind === 'SEC' ? 'SECURITY' : b.kind === 'EMG' ? 'MAYDAY' : null;
    MAP.setFocus({ icao: b.ac.icao, vip: !!b.ac.vip, name: b.ac.display, ga: !!b.ac.ga, squawk: b.ac.squawk, rwy: rw, rwyKind: rk, emg, phase: (PHASES[id] || ['inbound'])[0] });
  }
  const mapAdvance = () => { const ph = PHASES[S.scen.id]; if (ph && ph[S.stepIdx + 1]) MAP.setPhase(ph[S.stepIdx + 1]); };

  // ---------------- wiring ----------------
  $('startBtn').addEventListener('click', async () => {
    S.airport = AIRPORTS[$('selAirport').value];
    S.pos = $('selPos').value;
    S.staticOn = $('optStatic').checked;
    S.voiceName = $('selVoice').value; S.stats.voiceName = S.voiceName;
    S.trainee = $('optTrainee').checked; S.stats.trainee = S.trainee; store.set(S.stats);
    S.info = rand(INFO);
    audio();
    $('hdrAirport').textContent = S.airport.id;
    $('hdrAtis').textContent = S.info;
    $('mapApt').textContent = S.airport.id;
    if (MAP._apt !== S.airport.id) { MAP.setAirport(S.airport); MAP._apt = S.airport.id; }
    $('start').hidden = true;
    if (SR) ensureMic();
    if (!S.built) { $('log').innerHTML = ''; nextScenario(); }
  });
  $('pauseBtn').addEventListener('click', () => { if (!$('start').hidden) return; setPaused(!S.paused); });
  $('settingsBtn').addEventListener('click', () => { speechSynthesis.cancel(); S.built = null; setControls(); $('start').hidden = false; $('startBtn').textContent = 'Resume with new settings'; });

  const ptt = $('ptt');
  ptt.addEventListener('pointerdown', (e) => { e.preventDefault(); ptt.setPointerCapture(e.pointerId); pttStart(); });
  ptt.addEventListener('pointerup', pttStop);
  ptt.addEventListener('pointercancel', pttStop);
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

  $('typed').addEventListener('submit', (e) => {
    e.preventDefault();
    if (chatMode) { const t = $('typedInput').value.trim(); $('typedInput').value = ''; if (t) sendChat(t); return; }
    const v = $('typedInput').value.trim(); if (!v || !S.built) return;
    $('typedInput').value = '';
    speechSynthesis.cancel(); squelch();
    handleTransmission([v]);
  });
  $('replayBtn').addEventListener('click', () => {
    const st = S.built?.steps[S.stepIdx];
    if (st?.pilot) pilotSay(st.pilot); else $('live').textContent = 'This step is your call — the pilot is waiting on you.';
  });
  $('skipBtn').addEventListener('click', () => {
    speechSynthesis.cancel(); S.streak = 0; renderStats();
    MAP.clearFocus();
    log('sys', `Skipped. Example: "${S.built.steps[S.stepIdx].model}"`);
    S.built = null; setControls(); updateBcastBtn(); setTimeout(nextScenario, 600);
  });
  document.querySelectorAll('[data-drill]').forEach((btn) => btn.addEventListener('click', () => {
    const drill = btn.dataset.drill;
    const inBroadcast = S.built && S.built.kind === 'BCAST';
    if (drill === 'bcast' && inBroadcast) { // "✈ Back to aircraft"
      speechSynthesis.cancel();
      log('sys', '✈ Announcement ended — back to individual aircraft');
      S.built = null; setControls(); updateBcastBtn(); setTimeout(nextScenario, 300);
      return;
    }
    S.pendingDrill = drill;
    if (!$('start').hidden) { $('startBtn').click(); return; }
    speechSynthesis.cancel();
    if (S.built && drill === 'bcast') {
      // keep the aircraft you were working; you'll come straight back to it
      S.suspended = { built: S.built, scen: S.scen, stepIdx: S.stepIdx, voice: S.voice };
      log('sys', `📢 ${S.built.ac.display} is standing by while you make the announcement`);
    } else if (S.built && !inBroadcast) log('sys', '⚠ Emergency drill — current aircraft handed to another controller');
    S.built = null; setControls(); setTimeout(nextScenario, 300);
  }));
  function updateBcastBtn() {
    const on = !!(S.built && S.built.kind === 'BCAST');
    document.querySelectorAll('.bcast-btn').forEach((b) => {
      b.textContent = on ? '✈ Back to aircraft' : '📢 All Stations';
      b.classList.toggle('on', on);
      b.title = on ? 'End the announcement and go back to individual aircraft' : 'Make a major announcement to all aircraft on frequency';
    });
  }
  // reset: first click arms it, second click within 3 s confirms (no pop-up dialogs)
  let resetArmed = null;
  $('resetBtn').addEventListener('click', () => {
    const btn = $('resetBtn');
    if (!resetArmed) {
      btn.classList.add('armed'); btn.textContent = 'Reset? Click again';
      resetArmed = setTimeout(() => { resetArmed = null; btn.classList.remove('armed'); btn.textContent = '↺'; }, 3000);
      return;
    }
    clearTimeout(resetArmed); resetArmed = null;
    btn.classList.remove('armed'); btn.textContent = '↺';
    S.session = 0; S.streak = 0; S.tx = 0; S.firstTry = 0;
    S.stats.total = 0; S.stats.bestStreak = 0;
    renderStats();
    log('sys', 'Score, streak, accuracy and rank reset.');
  });
  $('testVoice').addEventListener('click', () => {
    audio(); S.voiceName = $('selVoice').value;
    say('LA Tower, Southwest 1234, ten-mile final runway 24R.', { voice: pickVoice(), raw: true });
  });
  $('traineeBtn').addEventListener('click', () => {
    S.trainee = !S.trainee; S.stats.trainee = S.trainee; store.set(S.stats);
    $('optTrainee').checked = S.trainee; renderTrainee();
  });
  $('hintBtn').addEventListener('click', () => { S.hinted = true; $('model').hidden = false; setControls(); });

  if (!SR) $('micNote').textContent = 'Voice input isn\'t available in this browser — you can still type transmissions and hear the pilots.', $('micNote').classList.add('warn');

  store.get().then((v) => {
    if (v) S.stats = Object.assign(S.stats, v);
    S.session = S.stats.session || 0; S.streak = S.stats.streak || 0; S.tx = S.stats.tx || 0; S.firstTry = S.stats.firstTry || 0;
    S.voiceName = S.stats.voiceName || 'auto'; fillVoiceSelect();
    // trainee mode defaults on until you rank up, unless you've chosen otherwise
    S.trainee = typeof S.stats.trainee === 'boolean' ? S.stats.trainee : S.stats.total < 800;
    $('optTrainee').checked = S.trainee;
    renderStats(); renderTrainee();
  });
  setControls();
})();
