/* ATC Academy — chat with the AI pilots.
   Uses Chrome's built-in AI (Gemini Nano, via the Prompt API) when this computer supports it,
   and a simpler built-in conversation engine everywhere else. */
(() => {
  'use strict';
  const rand = (a) => a[Math.floor(Math.random() * a.length)];
  const rint = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));

  const NAMES = ['Maria', 'Dave', 'Priya', 'Tom', 'Keisha', 'Luis', 'Hannah', 'Ken', 'Sofia', 'Marcus', 'Aiko', 'Ben', 'Grace', 'Omar', 'Elena', 'Jake'];
  const MOODS = [
    { key: 'sunny', text: 'cheerful and chatty, loves the view from the flight deck and asks the controller questions back' },
    { key: 'veteran', text: 'a calm veteran captain with 25 years of flying and a dry sense of humor' },
    { key: 'rookie', text: 'an enthusiastic young pilot in one of their first airline jobs, still amazed by everything' },
    { key: 'foodie', text: 'laid-back and funny, a big foodie who always ends up talking about snacks and coffee' },
    { key: 'pro', text: 'precise and professional but warm, a former military pilot who loves aviation history' },
  ];
  const TYPE_NAMES = { B742: 'Boeing 747 (VC-25A)', C32: 'Boeing 757 (C-32A)', A388: 'Airbus A380', A35K: 'Airbus A350-1000', A359: 'Airbus A350', A346: 'Airbus A340-600', A333: 'Airbus A330', A332: 'Airbus A330', B772: 'Boeing 777', B77L: 'Boeing 777 freighter', B748: 'Boeing 747-8', B788: 'Boeing 787-8', B78X: 'Boeing 787-10', A20N: 'Airbus A320neo', A21N: 'Airbus A321neo', B38M: 'Boeing 737 MAX 8', B39M: 'Boeing 737 MAX 9', BCS3: 'Airbus A220', B737: 'Boeing 737', B738: 'Boeing 737-800', B739: 'Boeing 737-900', B752: 'Boeing 757', B763: 'Boeing 767', B789: 'Boeing 787 Dreamliner', B77W: 'Boeing 777', A320: 'Airbus A320', A321: 'Airbus A321', A339: 'Airbus A330neo', E175: 'Embraer 175', CRJ9: 'CRJ-900', MD11: 'MD-11', C172: 'Cessna 172', PA28: 'Piper Cherokee', SR22: 'Cirrus SR22' };
  const CITIES = ['Phoenix', 'Denver', 'Seattle', 'Las Vegas', 'Dallas', 'Chicago', 'Salt Lake City', 'Boston', 'Atlanta', 'Portland', 'Austin', 'Nashville'];

  const personas = new Map();   // aircraft display name -> persona
  const sessions = new Map();   // aircraft display name -> Promise<LanguageModel session>
  let mode = 'basic';           // 'ai' | 'basic'
  let availability = 'unavailable';
  const LM_OPTS = { expectedInputs: [{ type: 'text', languages: ['en'] }], expectedOutputs: [{ type: 'text', languages: ['en'] }] };

  // ---------- who the pilot is ----------
  function persona(ac, ctx) {
    let p = personas.get(ac.display);
    if (!p) {
      const ga = !!ac.ga;
      const city = ac.hub || rand(CITIES.filter((c) => !ctx.city.startsWith(c)));
      p = {
        name: rand(NAMES), rank: ac.vip ? 'Colonel' : ga ? 'pilot' : rand(['Captain', 'First Officer']), vip: !!ac.vip,
        mood: rand(MOODS), type: TYPE_NAMES[ac.type] || ac.type,
        pax: ga ? rint(0, 3) : ac.type === 'B763' || ac.type === 'MD11' ? 0 : rint(70, 180),
        cargo: !!ac.cargo || ac.type === 'MD11',
        route: ac.vip ? `flying ${ac.display} (${ac.who.toLowerCase()} is on board)` : ctx.kind === 'DEP' ? `departing ${ctx.city} for ${city}` : ctx.kind === 'OVR' ? `passing through on the way to ${city}` : `arriving into ${ctx.city} from ${city}`,
        other: city, years: rint(2, 30), ac,
      };
      personas.set(ac.display, p);
    }
    p.situation = ctx.situation; p.short = ctx.short || ''; p.city = ctx.city; p.apt = ctx.apt;
    return p;
  }
  const title = (p) => (p.rank === 'pilot' ? p.name : `${p.rank === 'Captain' ? 'Capt.' : 'F/O'} ${p.name}`);

  function systemPrompt(p) {
    return [
      `You are ${p.rank === 'pilot' ? '' : p.rank + ' '}${p.name}, flying ${p.ac.display}, ${/^[AEIOU]/.test(p.type) ? 'an' : 'a'} ${p.type}${p.cargo ? ' cargo flight' : `, with ${p.pax} ${p.pax === 1 ? 'passenger' : 'passengers'} on board`}, ${p.route}.`,
      `Right now: ${p.situation}.`,
      p.vip ? 'You are a U.S. Air Force pilot on a presidential flight. Never share details about passengers, schedules, routes or security — deflect politely, with humor.' : '',
      `You're chatting off-frequency with the air traffic controller at ${p.city} (${p.apt}) during a quiet moment. Your personality: ${p.mood.text}. You've been flying for ${p.years} years.`,
      'Rules: reply in 1 to 3 short, casual sentences, like a friendly text message. Stay in character as a real airline or private pilot.',
      'Keep it family-friendly and kind. It is fine to invent harmless details about your day, your crew, the view or the food.',
      'Never invent an emergency or a safety problem, and do not give real-world flying instructions. Do not use radio phraseology unless you are joking.',
    ].join(' ');
  }

  // ---------- Chrome built-in AI ----------
  async function init() {
    try {
      if (typeof LanguageModel === 'undefined') { availability = 'unavailable'; mode = 'basic'; return status(); }
      availability = await LanguageModel.availability(LM_OPTS);
      mode = availability === 'available' ? 'ai' : 'basic';
    } catch (e) { availability = 'unavailable'; mode = 'basic'; }
    return status();
  }
  // must be called from a click: starts the one-time model download
  async function enable(onProgress) {
    if (typeof LanguageModel === 'undefined') return status();
    try {
      const s = await LanguageModel.create(Object.assign({}, LM_OPTS, {
        monitor(m) { m.addEventListener('downloadprogress', (e) => onProgress && onProgress(e.loaded)); },
      }));
      s.destroy && s.destroy();
      availability = 'available'; mode = 'ai';
    } catch (e) { availability = 'unavailable'; mode = 'basic'; }
    return status();
  }
  function status() { return { mode, availability }; }

  async function aiSession(p) {
    if (!sessions.has(p.ac.display)) {
      sessions.set(p.ac.display, LanguageModel.create(Object.assign({}, LM_OPTS, {
        initialPrompts: [{ role: 'system', content: systemPrompt(p) }],
        temperature: 1.0, topK: 40,
      })));
    }
    return sessions.get(p.ac.display);
  }

  async function reply(p, text) {
    if (mode === 'ai') {
      try {
        const s = await aiSession(p);
        // remind the model where the flight is now, since the situation keeps changing
        const out = await s.prompt(`(Current situation: ${p.situation}.) The controller says: "${text}"`);
        const clean = String(out || '').replace(/^\s*["']|["']\s*$/g, '').replace(/\*+/g, '').trim();
        if (clean) return clean.slice(0, 400);
      } catch (e) { sessions.delete(p.ac.display); }
    }
    return basicReply(p, text);
  }

  // ---------- built-in conversation engine (works everywhere) ----------
  const JOKES = [
    'Why did the airplane get sent to its room? Bad altitude.',
    'I told my first officer a joke about a cloud. It went right over his head.',
    'What do you call a pilot who keeps checking the fuel gauge? A tank-ful person.',
    'Our autopilot is so good it asked for a raise yesterday.',
    'I tried to write a book about anti-gravity. Couldn’t put it down.',
    'How do you know someone is a pilot? Don’t worry, they’ll tell you.',
  ];
  const MOOD_LINES = {
    sunny: ['Honestly the view today is unreal.', 'Love days like this!'],
    veteran: ['Seen a lot of sunrises from up here, never gets old.', 'Quiet frequency, my favorite kind.'],
    rookie: ['Still can’t believe they pay me to do this!', 'Every landing still feels like the first one.'],
    foodie: ['The crew meal today is a mystery pasta. Brave times.', 'Already planning where to grab tacos after this.'],
    pro: ['Fun fact: the 747 first flew in 1969.', 'Smooth air, good crew, can’t ask for more.'],
  };
  const has = (t, re) => re.test(t);
  function basicReply(p, text) {
    const t = text.toLowerCase();
    const extra = () => (Math.random() < 0.4 ? ' ' + rand(MOOD_LINES[p.mood.key]) : '');
    const back = () => (Math.random() < 0.45 ? ' ' + rand(['How’s your shift going?', 'Busy day in the tower?', 'You ever get to fly yourself?', 'What got you into ATC?']) : '');
    if (has(t, /\b(hi|hello|hey|howdy|yo|good (morning|afternoon|evening)|sup)\b/)) return rand([`Hey there! ${title(p)} here on ${p.ac.display}.`, `Hi! Nice to chat with a real human for a change.`, `Hello from the flight deck!`]) + extra() + back();
    if (has(t, /how('?s| is| are)? (it going|you|things|the flight|your day)|how are (you|ya)|you good/)) return rand(['Doing great, thanks for asking!', 'Pretty good! Smooth ride so far.', 'Living the dream up here.']) + extra() + back();
    if (has(t, /\b(name|who are you|who's flying|whos flying)\b/)) return `I’m ${p.name}, ${p.rank === 'pilot' ? 'flying solo today' : p.rank.toLowerCase() + ' on this flight'}.` + back();
    if (has(t, /where.*(go|head|from|bound|flying)|destination|route/)) return `We’re ${p.route}.` + (p.short ? ` Right now we’re ${p.short}.` : '') + extra();
    if (has(t, /\b(weather|wind|turbulen\w*|bumpy|cloud\w*|sun\w*|rain)\b/)) return rand(['Few bumps earlier but it smoothed out nicely.', 'Clear skies and you can see forever today.', 'A little chop over the mountains, nothing crazy.', 'Bit of a headwind, so we’ll be a few minutes late — sorry, folks!']) + back();
    if (has(t, /\b(food|snack\w*|coffee|lunch|dinner|breakfast|hungry|eat|pretzel\w*|cookie\w*)\b/)) return rand(['Crew meal today was… let’s call it “creative.”', 'Coffee up here is surprisingly decent today.', 'I’d trade a lot for a good burrito right now.', 'We’ve got cookies on board. I may have had three.']) + back();
    if (p.vip && has(t, /\b(president|passenger\w*|who('?s| is) on|vice|schedule|where.*(go|head)|security|secret)\b/)) return rand(['Ha — you know I can’t talk about that one!', 'Classified, I’m afraid. But the snacks on board are excellent.', 'Nice try! My lips are sealed.']);
    if (has(t, /\b(passenger\w*|pax|people|folks|cabin|kids?)\b/)) return p.cargo ? 'No passengers today — just boxes. Very quiet boxes.' : `${p.pax} on board${p.pax > 120 ? ', pretty full' : ''}. Mostly napping, from the sound of it.` + extra();
    if (has(t, /\b(plane|aircraft|jet|airbus|boeing|cessna|737|a320|engine\w*)\b/)) return rand([`She’s a ${p.type} and she flies beautifully.`, `The ${p.type} is a great airplane — reliable and comfy.`, `Love this ${p.type}. Wouldn’t trade it.`]) + extra();
    if (has(t, /how long|years|experience|become a pilot|learn(ed)? to fly|training/)) return `Been flying about ${p.years} years. ${p.years < 6 ? 'Still learning something every day!' : 'Started in small planes like everyone else.'}` + back();
    if (has(t, /\b(joke|funny|laugh|bored)\b/)) return rand(JOKES);
    if (has(t, /\b(thank\w*|thx|appreciate)\b/)) return rand(['Anytime! You’re doing great down there.', 'Thank YOU — you’re the one keeping us all sorted.', 'Appreciate you too!']);
    if (has(t, /\b(bye|good ?day|see (you|ya)|later|cya|talk soon)\b/)) return rand(['Good day! Enjoy your break.', 'See you on frequency!', 'Cheers, catch you next time.']);
    if (has(t, /\b(favorite|best|coolest|fun\w*)\b/)) return rand(['Favorite part? Sunrise at cruise, hands down.', 'Best airport view is coming into San Diego over the city.', 'Coolest thing I’ve seen was the northern lights over Canada.']) + back();
    if (has(t, /\b(atc|controller|tower|your job)\b/)) return rand(['Honestly you folks are heroes. I couldn’t juggle all that traffic.', 'Controllers make our job so much easier — thank you!']) + back();
    if (has(t, /\?$/)) return rand(['Good question! Honestly not sure, but I like how you think.', 'Hmm, ask me again after landing — brain’s in flying mode.', 'Ha, I’ll have to get back to you on that one.']) + back();
    return rand(['Ha, love that.', 'Totally agree.', 'That’s awesome.', 'No way, really?', 'Ha! Good one.']) + extra() + back();
  }

  window.PilotChat = { init, enable, status, persona, reply, title };
})();
