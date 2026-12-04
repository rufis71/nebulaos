/* ATC Academy — speech normalization, scenarios and grading.
   Works in the extension page (window.ATC) and in Node (module.exports) for testing. */
(function (root) {
  'use strict';

  // ---------- helpers ----------
  const rand = (a) => a[Math.floor(Math.random() * a.length)];
  const rint = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // ---------- speech -> normalized text ----------
  const DIGIT_WORDS = {
    zero: 0, oh: 0, one: 1, won: 1, two: 2, three: 3, tree: 3, four: 4, fower: 4,
    five: 5, fife: 5, six: 6, seven: 7, eight: 8, ait: 8, nine: 9, niner: 9,
    ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
    sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  };
  const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const PHONETIC = {
    alpha: 'a', alfa: 'a', bravo: 'b', charlie: 'c', delta: 'd', echo: 'e', foxtrot: 'f', golf: 'g',
    hotel: 'h', india: 'i', juliet: 'j', juliett: 'j', kilo: 'k', lima: 'l', mike: 'm', november: 'n',
    oscar: 'o', papa: 'p', quebec: 'q', romeo: 'r', sierra: 's', tango: 't', uniform: 'u',
    victor: 'v', whiskey: 'w', whisky: 'w', xray: 'x', yankee: 'y', zulu: 'z',
  };

  function tokenize(raw) {
    let s = String(raw || '').toLowerCase();
    s = s.replace(/x-ray/g, 'xray').replace(/o['’]clock/g, ' oclock ');
    for (let i = 0; i < 3; i++) s = s.replace(/(\d)[.,:](\d)/g, '$1$2'); // 29.92 -> 2992, 5,000 -> 5000
    s = s.replace(/(\d)([a-z])/g, '$1 $2').replace(/([a-z])(\d)/g, '$1 $2'); // 25r -> 25 r
    s = s.replace(/[^a-z0-9\s]/g, ' ');
    const toks = [];
    for (const t of s.split(/\s+/).filter(Boolean)) {
      if (t in DIGIT_WORDS) toks.push({ v: String(DIGIT_WORDS[t]), num: true, w: true });
      else if (t in TENS) toks.push({ v: String(TENS[t]), num: true, w: true, tens: true });
      else if (t in PHONETIC) toks.push({ v: PHONETIC[t] });
      else if (t === 'point' || t === 'decimal' || t === 'dot') continue; // join 121 point 75
      else if (/^\d+$/.test(t)) toks.push({ v: t, num: true });
      else toks.push({ v: t });
    }
    // twenty five -> 25
    for (let i = 0; i < toks.length - 1; i++) {
      const a = toks[i], b = toks[i + 1];
      if (a.tens && b.num && b.w && +b.v < 10) { a.v = String(+a.v + +b.v); a.tens = false; toks.splice(i + 1, 1); }
    }
    // five thousand five hundred -> 5500
    for (let i = 1; i < toks.length; i++) {
      const p = toks[i - 1];
      if (toks[i].v === 'thousand' && p.num) {
        p.v = String(+p.v * 1000); p.w = true; toks.splice(i, 1);
        if (toks[i] && toks[i].num && toks[i + 1] && toks[i + 1].v === 'hundred') {
          p.v = String(+p.v + +toks[i].v * 100); toks.splice(i, 2);
        }
        i--;
      } else if (toks[i].v === 'hundred' && p.num) {
        p.v = String(+p.v * 100); p.w = true; toks.splice(i, 1); i--;
      }
    }
    return toks;
  }

  // Two variants: A collapses every run of numbers ("2 7" -> "27"),
  // B only collapses spoken / single digits, so "1234 25" stays two numbers.
  function normalizeVariants(raw) {
    const toks = tokenize(raw);
    const build = (canMerge) => {
      const out = [];
      for (const t of toks) {
        const last = out[out.length - 1];
        if (t.num && last && last.num && canMerge(last, t)) { last.v += t.v; last.w = last.w && t.w; last.s = last.s && t.v.length === 1; }
        else out.push({ v: t.v, num: !!t.num, w: !!t.w, s: t.num && t.v.length === 1 });
      }
      return out.map((t) => t.v).join(' ');
    };
    const small = (t) => t.w || t.s || t.v.length === 1;
    const a = build(() => true);
    const b = build((x, y) => small(x) && small(y));
    return a === b ? [a] : [a, b];
  }

  // ---------- regex builders (match against normalized text) ----------
  const SIDE = { L: '(l|left)', R: '(r|right)', C: '(c|center|centre)' };
  function rwyRe(rw) {
    const m = /^(\d{1,2})([LRC]?)$/.exec(rw);
    const side = m[2] ? '\\s*' + SIDE[m[2]] : '';
    return new RegExp('\\b0?' + m[1] + side + '\\b');
  }
  const freqRe = (f) => new RegExp('\\b' + f.replace('.', '') + '\\b');
  const numRe = (n) => new RegExp('\\b' + n + '\\b');
  const hdgRe = (h) => new RegExp('heading\\s*0*' + parseInt(h, 10) + '\\b');
  const R = (s) => new RegExp(s);

  // ---------- text -> speakable radio English ----------
  const DW = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'niner'];
  const PH = { A: 'Alpha', B: 'Bravo', C: 'Charlie', D: 'Delta', E: 'Echo', F: 'Foxtrot', G: 'Golf', H: 'Hotel', I: 'India', J: 'Juliett', K: 'Kilo', L: 'Lima', M: 'Mike', N: 'November', O: 'Oscar', P: 'Papa', Q: 'Quebec', R: 'Romeo', S: 'Sierra', T: 'Tango', U: 'Uniform', V: 'Victor', W: 'Whiskey', X: 'X-ray', Y: 'Yankee', Z: 'Zulu' };
  const digits = (s) => s.split('').map((d) => DW[+d]).join(' ');
  // Airline flight numbers are said in pairs like real pilots: 1234 -> "twelve thirty-four", 881 -> "eight eighty-one"
  const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
  const TEENS = ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const TENW = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  function pair(s) {
    const n = +s;
    if (s.length === 2 && s[0] === '0') return n === 0 ? 'hundred' : 'oh ' + ONES[n];
    if (n < 10) return ONES[n] || 'zero';
    if (n < 20) return TEENS[n - 10];
    return TENW[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
  }
  function flightNumber(s) {
    if (s.length <= 2) return pair(s);
    if (s.length === 3) return ONES[+s[0]] + ' ' + pair(s.slice(1));
    return pair(s.slice(0, 2)) + ' ' + pair(s.slice(2));
  }
  let AIRLINE_RE = null; // built once the airline list exists (below)
  function speakable(t) {
    if (!AIRLINE_RE) AIRLINE_RE = new RegExp('\\b(' + AIRLINES.map((a) => esc(a.name)).sort((x, y) => y.length - x.length).join('|') + ') (\\d{1,4})\\b', 'g');
    return String(t)
      .replace(AIRLINE_RE, (m, a, n) => a + ' ' + flightNumber(n))
      .replace(/\bFL\s?(\d{3})\b/g, (m, n) => 'flight level ' + digits(n))
      .replace(/altimeter (\d\d)\.(\d\d)/gi, (m, a, b) => 'altimeter ' + digits(a + b))
      .replace(/\b(\d{1,2})([LRC])\b/g, (m, n, s) => digits(n) + ' ' + { L: 'left', R: 'right', C: 'center' }[s])
      .replace(/\b(\d{1,4})([A-Z]{2})\b/g, (m, n, l) => digits(n) + ' ' + l.split('').map((c) => PH[c]).join(' '))
      .replace(/\b(\d{3})\.(\d{1,3})\b/g, (m, a, b) => digits(a) + ' point ' + digits(b))
      .replace(/\b(\d{1,2})000\b/g, (m, a) => digits(a) + ' thousand')
      .replace(/\b(\d{1,2})(\d)00\b/g, (m, a, b) => digits(a) + ' thousand ' + digits(b) + ' hundred')
      .replace(/\b\d+\b/g, (m) => digits(m));
  }

  // ---------- world data ----------
  const AIRPORTS = {
    KLAX: {
      id: 'KLAX', city: 'Los Angeles', re: 'los\\s*angeles|l\\s*a\\s*x|\\bla\\b', del: 'LA Clearance', gnd: 'LA Ground', twr: 'LA Tower', app: 'SoCal Approach',
      dep: ['25R', '24L'], arr: ['25L', '24R'], cross: { '25L': '25R', '24R': '24L' },
      freq: { del: '120.35', gnd: '121.75', twr: '120.95', app: '124.5', dep: '124.3' },
      twys: ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Kilo'], wind: [240, 270],
      sids: [{ name: 'Coastal Three', re: 'coastal\\s*3' }, { name: 'Gorman Six', re: 'gorman\\s*6' }],
      gates: ['22', '31', '45', '57', '64', '72'],
    },
    KSFO: {
      id: 'KSFO', city: 'San Francisco', re: 'san\\s*francisco|s\\s*f\\s*o', del: 'San Francisco Clearance', gnd: 'San Francisco Ground', twr: 'San Francisco Tower', app: 'NorCal Approach',
      dep: ['1L', '1R'], arr: ['28L', '28R'], cross: { '28L': '28R', '28R': '1L' },
      freq: { del: '118.2', gnd: '121.8', twr: '120.5', app: '135.65', dep: '135.1' },
      twys: ['Alpha', 'Bravo', 'Charlie', 'Echo', 'Foxtrot', 'Mike'], wind: [270, 300],
      sids: [{ name: 'Golden Gate Four', re: 'golden\\s*gate\\s*4' }, { name: 'Bay Five', re: '\\bbay\\s*5' }],
      gates: ['A3', 'B12', 'C8', 'D4', 'E6', 'G92'],
    },
    KJFK: {
      id: 'KJFK', city: 'New York', re: 'new\\s*york|kennedy|j\\s*f\\s*k', del: 'Kennedy Clearance', gnd: 'Kennedy Ground', twr: 'Kennedy Tower', app: 'New York Approach',
      dep: ['22R', '31L'], arr: ['22L', '31R'], cross: { '22L': '22R', '31R': '31L' },
      freq: { del: '135.05', gnd: '121.9', twr: '119.1', app: '132.4', dep: '135.9' },
      twys: ['Alpha', 'Bravo', 'Charlie', 'Kilo', 'Lima', 'Juliett'], wind: [200, 230],
      sids: [{ name: 'Kennedy Five', re: 'kennedy\\s*5' }, { name: 'Skyline Two', re: 'sky\\s*line\\s*2' }],
      gates: ['4', '8', '22', '31', '45', '60'],
    },
  };

  // name = what's said on the radio (the airline's own name), icao = 3-letter code for tags, hub = home city for long-haul flights
  const AIRLINES = [
    // United States
    { name: 'American', icao: 'AAL', types: ['A321', 'B738', 'B38M', 'B77W', 'B789'] },
    { name: 'United', icao: 'UAL', types: ['A320', 'B739', 'B39M', 'B772', 'B789'] },
    { name: 'Delta', icao: 'DAL', re: 'delta|d', types: ['A321', 'A21N', 'B752', 'A339', 'A359'] },
    { name: 'Southwest', icao: 'SWA', types: ['B737', 'B38M'] },
    { name: 'Alaska', icao: 'ASA', types: ['B739', 'B39M', 'E175'] },
    { name: 'JetBlue', icao: 'JBU', re: 'jet\\s*blue', types: ['A320', 'A321', 'BCS3'] },
    { name: 'Hawaiian', icao: 'HAL', hub: ['Honolulu', 'PHNL', 'honolulu|hawaii|phnl'], types: ['A332', 'A21N'] },
    { name: 'Spirit', icao: 'NKS', types: ['A320', 'A20N', 'A21N'] },
    { name: 'Frontier', icao: 'FFT', types: ['A20N', 'A21N'] },
    { name: 'Allegiant', icao: 'AAY', types: ['A320', 'B38M'] },
    { name: 'Sun Country', icao: 'SCX', types: ['B738'] },
    { name: 'Skywest', icao: 'SKW', re: 'sky\\s*west', types: ['CRJ9', 'E175'] },
    { name: 'FedEx', icao: 'FDX', re: 'fed\\s*ex', cargo: true, types: ['B763', 'MD11', 'B77L'] },
    { name: 'UPS', icao: 'UPS', re: 'u\\s*p\\s*s', cargo: true, types: ['B748', 'MD11', 'B763'] },
    // Europe
    { name: 'British Airways', icao: 'BAW', hub: ['London', 'EGLL', 'london|heathrow|egll'], types: ['B772', 'B789', 'A388', 'A35K'] },
    { name: 'Lufthansa', icao: 'DLH', re: 'luft\\s*hansa', hub: ['Frankfurt', 'EDDF', 'frankfurt|eddf'], types: ['B748', 'A346', 'A359'] },
    { name: 'Air France', icao: 'AFR', hub: ['Paris', 'LFPG', 'paris|charles\\s*de\\s*gaulle|lfpg'], types: ['A359', 'B77W', 'A35K'] },
    { name: 'KLM', icao: 'KLM', re: 'k\\s*l\\s*m', hub: ['Amsterdam', 'EHAM', 'amsterdam|schiphol|eham'], types: ['B789', 'B77W', 'B78X'] },
    { name: 'Virgin Atlantic', icao: 'VIR', hub: ['London', 'EGLL', 'london|heathrow|egll'], types: ['A35K', 'B789', 'A339'] },
    { name: 'Aer Lingus', icao: 'EIN', re: 'air\\s*lingus|aer\\s*lingus', hub: ['Dublin', 'EIDW', 'dublin|eidw'], types: ['A333', 'A21N'] },
    { name: 'Iberia', icao: 'IBE', hub: ['Madrid', 'LEMD', 'madrid|lemd'], types: ['A359', 'A332'] },
    { name: 'Swiss', icao: 'SWR', hub: ['Zurich', 'LSZH', 'zurich|lszh'], types: ['B77W', 'A333'] },
    { name: 'Turkish', icao: 'THY', hub: ['Istanbul', 'LTFM', 'istanbul|ltfm'], types: ['B77W', 'A359', 'B789'] },
    { name: 'Finnair', icao: 'FIN', hub: ['Helsinki', 'EFHK', 'helsinki|efhk'], types: ['A359'] },
    { name: 'SAS', icao: 'SAS', re: 's\\s*a\\s*s|scandinavian', hub: ['Copenhagen', 'EKCH', 'copenhagen|ekch'], types: ['A359', 'A333'] },
    // Middle East & Africa
    { name: 'Emirates', icao: 'UAE', hub: ['Dubai', 'OMDB', 'dubai|omdb'], types: ['A388', 'B77W'] },
    { name: 'Qatar', icao: 'QTR', re: 'qatar|katar|cutter', hub: ['Doha', 'OTHH', 'doha|othh'], types: ['B77W', 'A35K', 'A388'] },
    { name: 'Etihad', icao: 'ETD', re: 'etihad|eti\\s*had', hub: ['Abu Dhabi', 'OMAA', 'abu\\s*dhabi|omaa'], types: ['B789', 'B78X', 'A35K'] },
    { name: 'Saudia', icao: 'SVA', hub: ['Jeddah', 'OEJN', 'jeddah|oejn'], types: ['B77W', 'B789'] },
    { name: 'El Al', icao: 'ELY', re: 'el\\s*al', hub: ['Tel Aviv', 'LLBG', 'tel\\s*aviv|llbg'], types: ['B789', 'B772'] },
    { name: 'Ethiopian', icao: 'ETH', hub: ['Addis Ababa', 'HAAB', 'addis(\\s*ababa)?|haab'], types: ['B788', 'A359'] },
    // Asia-Pacific
    { name: 'Japan Airlines', icao: 'JAL', re: 'japan(\\s*air)?', hub: ['Tokyo', 'RJTT', 'tokyo|haneda|rjtt'], types: ['B789', 'A35K', 'B77W'] },
    { name: 'ANA', icao: 'ANA', re: 'a\\s*n\\s*a|ana|all\\s*nippon', hub: ['Tokyo', 'RJAA', 'tokyo|narita|rjaa'], types: ['B77W', 'B789'] },
    { name: 'Korean Air', icao: 'KAL', re: 'korean(\\s*air)?', hub: ['Seoul', 'RKSI', 'seoul|incheon|rksi'], types: ['B77W', 'A388', 'B789'] },
    { name: 'Singapore', icao: 'SIA', hub: ['Singapore', 'WSSS', 'singapore|changi|wsss'], types: ['A359', 'B78X', 'A388'] },
    { name: 'Cathay Pacific', icao: 'CPA', re: 'cathay(\\s*pacific)?', hub: ['Hong Kong', 'VHHH', 'hong\\s*kong|vhhh'], types: ['A35K', 'B77W', 'A359'] },
    { name: 'Qantas', icao: 'QFA', re: 'qantas|quantas|kantas', hub: ['Sydney', 'YSSY', 'sydney|yssy'], types: ['A388', 'B789', 'A333'] },
    { name: 'Air New Zealand', icao: 'ANZ', hub: ['Auckland', 'NZAA', 'auckland|nzaa'], types: ['B789', 'B77W'] },
    { name: 'Air India', icao: 'AIC', re: 'air\\s*(india|i)', hub: ['Delhi', 'VIDP', '(new\\s*)?delhi|vidp'], types: ['B77W', 'B788', 'A359'] },
    { name: 'Air China', icao: 'CCA', hub: ['Beijing', 'ZBAA', 'beijing|zbaa'], types: ['B77W', 'B789'] },
    { name: 'China Southern', icao: 'CSN', hub: ['Guangzhou', 'ZGGG', 'guangzhou|zggg'], types: ['B77W', 'B789'] },
    { name: 'EVA Air', icao: 'EVA', re: 'eva(\\s*air)?', hub: ['Taipei', 'RCTP', 'taipei|rctp'], types: ['B77W', 'B78X'] },
    { name: 'Philippine', icao: 'PAL', hub: ['Manila', 'RPLL', 'manila|rpll'], types: ['B77W', 'A359'] },
    // the Americas
    { name: 'Air Canada', icao: 'ACA', hub: ['Toronto', 'CYYZ', 'toronto|cyyz'], types: ['A321', 'B789', 'B38M', 'BCS3'] },
    { name: 'WestJet', icao: 'WJA', re: 'west\\s*jet', hub: ['Calgary', 'CYYC', 'calgary|cyyc'], types: ['B738', 'B789'] },
    { name: 'Aeromexico', icao: 'AMX', re: 'aero\\s*mexico', hub: ['Mexico City', 'MMMX', 'mexico(\\s*city)?|mmmx'], types: ['B789', 'B38M'] },
    { name: 'Volaris', icao: 'VOI', hub: ['Guadalajara', 'MMGL', 'guadalajara|mmgl'], types: ['A20N', 'A21N'] },
    { name: 'Copa', icao: 'CMP', hub: ['Panama City', 'MPTO', 'panama(\\s*city)?|mpto'], types: ['B38M', 'B738'] },
    { name: 'Avianca', icao: 'AVA', hub: ['Bogota', 'SKBO', 'bogota|skbo'], types: ['A320', 'B788'] },
    { name: 'LATAM', icao: 'LAN', re: 'latam|la\\s*tam', hub: ['Santiago', 'SCEL', 'santiago|scel'], types: ['B789', 'B763'] },
  ];
  for (const a of AIRLINES) {
    const base = a.re || a.name.toLowerCase().split(/\s+/).map(esc).join('\\s*');
    a.re = `(${base})(\\s*(airways|airlines|air\\s*lines))?`; // "Qatar" or "Qatar Airways" both count
  }
  // presidential / VIP flights: the callsign is the whole name, no flight number
  const VIPS = {
    'Air Force One': { icao: 'AF1', type: 'B742', re: 'air\\s*force\\s*(1|one|won)', who: 'The President' },
    'Air Force Two': { icao: 'AF2', type: 'C32', re: 'air\\s*force\\s*(2|two|to|too)', who: 'The Vice President' },
  };
  function vip(name) {
    const v = VIPS[name];
    return { display: name, short: name, tel: name, icao: v.icao, type: v.type, airline: 'U.S. Air Force', vip: true, who: v.who, re: R(`\\b(${v.re})\\b`) };
  }
  const DESTS = [
    { city: 'Phoenix', code: 'KPHX', re: 'phoenix|k?phx' },
    { city: 'Denver', code: 'KDEN', re: 'denver|k?den' },
    { city: 'Seattle', code: 'KSEA', re: 'seattle|k?sea' },
    { city: 'Las Vegas', code: 'KLAS', re: '(las\\s*)?vegas|k?las' },
    { city: 'Dallas', code: 'KDFW', re: 'dallas|k?dfw' },
    { city: 'Chicago', code: 'KORD', re: 'chicago|o\\s*hare|k?ord' },
    { city: 'Salt Lake', code: 'KSLC', re: 'salt\\s*lake|k?slc' },
    { city: 'Boston', code: 'KBOS', re: 'boston|k?bos' },
    { city: 'Atlanta', code: 'KATL', re: 'atlanta|k?atl' },
  ];
  const INFO = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel', 'India', 'Juliett', 'Kilo', 'Lima'];

  function airline() {
    const a = rand(AIRLINES);
    let n = a.hub ? rint(1, 999) : rint(101, 2989); if (n % 100 === 0) n += 7;
    return {
      display: `${a.name} ${n}`, short: `${a.name} ${n}`, tel: a.name, icao: a.icao + n, airline: a.name, cargo: !!a.cargo,
      hub: a.hub ? a.hub[0] : null, hubDest: a.hub ? { city: a.hub[0], code: a.hub[1], re: a.hub[2] } : null,
      type: rand(a.types), re: R(`\\b${a.re}\\s*${n}\\b`),
    };
  }
  function ga() {
    const maker = rand([{ n: 'Cessna', t: 'C172' }, { n: 'Piper', t: 'PA28' }, { n: 'Cirrus', t: 'SR22' }]);
    const L = 'ABCDEFGHJKLMPRSTWXYZ';
    const num = String(rint(100, 989)), lets = rand(L.split('')) + rand(L.split(''));
    const tail = num + lets, last3 = tail.slice(-3);
    const sp = (s) => s.toLowerCase().split('').join('\\s*');
    const re = R(`\\b(((${maker.n.toLowerCase()}|n|november)\\s*)?${num}\\s*${sp(lets)}|(${maker.n.toLowerCase()}|n|november)\\s*${sp(last3)})\\b`);
    return { display: `${maker.n} ${tail}`, short: `${maker.n} ${last3}`, type: maker.t, re, ga: true };
  }
  function squawk() { let s = ''; for (let i = 0; i < 4; i++) s += rint(i === 3 ? 1 : 0, 7); if (/^(7500|7600|7700|1200)$/.test(s)) return squawk(); return s; }
  function windFor(ap) { const d = Math.round(rint(ap.wind[0], ap.wind[1]) / 10) * 10; return { dir: String(d).padStart(3, '0'), kt: rint(5, 14) }; }
  function altimeter() { return (29.8 + Math.random() * 0.35).toFixed(2); }
  const twoTwys = (ap) => { const a = rand(ap.twys); let b = rand(ap.twys); while (b === a) b = rand(ap.twys); return [a, b]; };

  // elements every scenario uses
  const cs = (ac) => ({ label: 'Callsign', re: ac.re, say: 'Say again callsign' });
  const rwy = (r) => ({ label: `Runway ${r}`, re: rwyRe(r), say: 'Say again runway' });
  const ph = (label, re, say) => ({ label, re: R(re), say });
  const ackMayday = { label: 'Acknowledge "Mayday"', re: R('\\bmay\\s*day\\b'), say: 'Say again, did you copy our Mayday' };
  const ack = { label: 'Acknowledge (roger)', re: R('\\b(roger|copy|copied|understand|understood|wilco)\\b'), say: 'Say again, did you copy' };
  const equipment = { label: 'Emergency equipment standing by', re: R('\\b(equipment|fire|crash|rescue|trucks?|arff)\\b'), say: 'Say again, will equipment be standing by' };

  // ---------- scenarios ----------
  // step fields: pilot (what the aircraft says; null = you initiate), task, strip, expect[], forbid[],
  // readback (pilot's reply when you get it right), model (example controller phraseology)
  const SCENARIOS = [
    {
      id: 'del-ifr', pos: 'DEL', title: 'IFR clearance (CRAFT)',
      build(ap, w) {
        const ac = airline(), dest = ac.hubDest && ac.hubDest.code !== ap.id ? ac.hubDest : rand(DESTS.filter((d) => d.code !== ap.id)), sid = rand(ap.sids);
        const alt = rand([5000, 7000]), fl = rand(['310', '350', '370']), sq = squawk(), dep = ap.freq.dep;
        return {
          ac, kind: 'DEP', station: ap.del, freq: ap.freq.del, request: `IFR to ${dest.city}`,
          steps: [
            {
              pilot: `${ap.del}, ${ac.display}, IFR to ${dest.city}, with information ${w.info}, request clearance.`,
              task: 'Read the full IFR clearance: Clearance limit, Route, Altitude, Frequency, Transponder (C-R-A-F-T).',
              strip: { 'Clearance limit': `${dest.city} (${dest.code})`, Route: `${sid.name} departure, then as filed`, Altitude: `Maintain ${alt}, expect FL${fl} 10 min after`, 'Departure freq': dep, Squawk: sq },
              expect: [cs(ac),
                ph(`Cleared to ${dest.city}`, `clear(ed)?\\s*(to|2)?\\s*(the\\s*)?(${dest.re})`, 'Say again clearance limit'),
                ph(`${sid.name} departure`, sid.re, 'Say again the departure procedure'),
                { label: `Maintain ${alt}`, re: numRe(alt), say: 'Say again altitude' },
                { label: `Departure ${dep}`, re: freqRe(dep), say: 'Say again departure frequency' },
                { label: `Squawk ${sq}`, re: numRe(sq), say: 'Say again squawk' }],
              readback: `Cleared to ${dest.city}, ${sid.name} departure then as filed, maintain ${alt}, expect FL${fl} ten minutes after, departure ${dep}, squawk ${sq}, ${ac.display}.`,
              model: `${ac.display}, cleared to ${dest.city} airport via the ${sid.name} departure, then as filed. Maintain ${alt}, expect FL${fl} one zero minutes after departure. Departure frequency ${dep}, squawk ${sq}.`,
            },
            {
              pilot: null,
              task: 'The pilot just read the clearance back correctly. Confirm it.',
              strip: { Readback: 'Correct', Next: 'Pilot will call Ground when ready to taxi' },
              expect: [cs(ac), ph('"Readback correct"', 'read\\s*back\\s*(is\\s*)?correct', 'Say again')],
              forbid: [],
              readback: `${ac.display}, thanks, we'll call Ground when ready.`,
              model: `${ac.display}, readback correct.`,
            },
          ],
        };
      },
    },
    {
      id: 'gnd-taxi-out', pos: 'GND', title: 'Taxi for departure',
      build(ap, w) {
        const ac = airline(), r = rand(ap.dep), [t1, t2] = twoTwys(ap), gate = rand(ap.gates);
        return {
          ac, kind: 'DEP', station: ap.gnd, freq: ap.freq.gnd, request: 'Taxi for departure',
          steps: [{
            pilot: `${ap.gnd}, ${ac.display}, gate ${gate}, ready to taxi with information ${w.info}.`,
            task: `Taxi them to the departure runway using the route on the strip.`,
            strip: { Gate: gate, 'Departure runway': r, Route: `${t1}, ${t2}` },
            expect: [cs(ac), rwy(r), ph(`via ${t1}, ${t2}`, `via\\s*(taxiway\\s*)?${PHONETIC[t1.toLowerCase()]}\\b.*\\b${PHONETIC[t2.toLowerCase()]}\\b`, 'Say again taxi route')],
            readback: `Runway ${r}, taxi via ${t1}, ${t2}, ${ac.display}.`,
            model: `${ac.display}, runway ${r}, taxi via ${t1}, ${t2}.`,
          }],
        };
      },
    },
    {
      id: 'gnd-taxi-in', pos: 'GND', title: 'Taxi in, hold short, cross',
      build(ap, w) {
        const ac = airline(), arr = rand(ap.arr), x = ap.cross[arr], [t1] = twoTwys(ap), gate = rand(ap.gates);
        return {
          ac, kind: 'ARR', station: ap.gnd, freq: ap.freq.gnd, request: `Taxi to gate ${gate}`,
          steps: [
            {
              pilot: `${ap.gnd}, ${ac.display}, clear of ${arr} at ${t1}, taxi to gate ${gate}.`,
              task: `Taxi them toward the gate via ${t1}, but they must hold short of runway ${x} (active).`,
              strip: { 'Landed': arr, Gate: gate, Route: t1, 'Hold short': `Runway ${x}` },
              expect: [cs(ac), ph(`via ${t1}`, `\\b${PHONETIC[t1.toLowerCase()]}\\b`, 'Say again taxi route'), { label: `Hold short of ${x}`, re: R('hold\\s*short\\s*(of\\s*)?(runway\\s*)?' + rwyRe(x).source.replace(/^\\b/, '')), say: 'Say again hold short instructions' }],
              forbid: [{ re: R('\\bcross'), reply: `Uh, Ground, confirm ${ac.short} is cleared to cross? We show departures on ${x}.` }],
              readback: `${t1}, hold short of runway ${x}, ${ac.display}.`,
              model: `${ac.display}, taxi to the gate via ${t1}, hold short of runway ${x}.`,
            },
            {
              pilot: `${ap.gnd}, ${ac.display}, holding short ${x}.`,
              task: `Departure gap. Clear them to cross runway ${x}.`,
              strip: { 'Holding short': x, Traffic: 'None — gap in departures' },
              expect: [cs(ac), { label: `Cross runway ${x}`, re: R('cross\\s*(runway\\s*)?' + rwyRe(x).source.replace(/^\\b/, '')), say: 'Say again, are we cleared to cross' }],
              readback: `Cross runway ${x}, ${ac.display}.`,
              model: `${ac.display}, cross runway ${x}.`,
            },
          ],
        };
      },
    },
    {
      id: 'gnd-ga', pos: 'GND', title: 'VFR taxi (general aviation)',
      build(ap, w) {
        const ac = ga(), r = rand(ap.dep), [t1] = twoTwys(ap);
        return {
          ac, kind: 'DEP', station: ap.gnd, freq: ap.freq.gnd, request: 'VFR departure, northbound',
          steps: [{
            pilot: `${ap.gnd}, ${ac.display}, at the GA ramp, VFR northbound, with ${w.info}, ready to taxi.`,
            task: 'Taxi the light aircraft to the departure runway.',
            strip: { Position: 'GA ramp', 'Departure runway': r, Route: t1 },
            expect: [cs(ac), rwy(r), ph(`via ${t1}`, `\\b${PHONETIC[t1.toLowerCase()]}\\b`, 'Say again taxi route')],
            readback: `Runway ${r} via ${t1}, ${ac.short}.`,
            model: `${ac.display}, runway ${r}, taxi via ${t1}.`,
          }],
        };
      },
    },
    {
      id: 'twr-takeoff', pos: 'TWR', title: 'Takeoff clearance',
      build(ap, w) {
        const ac = airline(), r = rand(ap.dep), wd = windFor(ap);
        return {
          ac, kind: 'DEP', station: ap.twr, freq: ap.freq.twr, request: 'Ready for departure',
          steps: [{
            pilot: `${ap.twr}, ${ac.display}, holding short runway ${r}, ready for departure.`,
            task: 'Runway is clear. Clear them for takeoff (wind is a nice touch).',
            strip: { Runway: r, Wind: `${wd.dir} at ${wd.kt}`, Traffic: 'None' },
            expect: [cs(ac), rwy(r), ph('"Cleared for takeoff"', 'clear(ed)?\\s*(for|4)\\s*take\\s*off', 'Say again, are we cleared for takeoff')],
            forbid: [{ re: R('clear(ed)?\\s*(to|2)\\s*land'), reply: `Uh, Tower, ${ac.short} is holding short for departure. Say again?` }],
            readback: `Cleared for takeoff runway ${r}, ${ac.display}.`,
            model: `${ac.display}, wind ${wd.dir} at ${wd.kt}, runway ${r}, cleared for takeoff.`,
          }],
        };
      },
    },
    {
      id: 'twr-luaw', pos: 'TWR', title: 'Line up and wait, then takeoff',
      build(ap, w) {
        const ac = airline(), r = rand(ap.dep), wd = windFor(ap), prev = airline();
        return {
          ac, kind: 'DEP', station: ap.twr, freq: ap.freq.twr, request: 'Ready for departure',
          steps: [
            {
              pilot: `${ap.twr}, ${ac.display}, ready at runway ${r}.`,
              task: `${prev.short} is still rolling on ${r}. Get them onto the runway — but NOT cleared for takeoff yet.`,
              strip: { Runway: r, Traffic: `${prev.short} departing ahead` },
              expect: [cs(ac), rwy(r), ph('"Line up and wait"', 'line\\s*up\\s*(and|n)\\s*wait', 'Say again, line up and wait?')],
              forbid: [{ re: R('take\\s*off'), reply: `Tower, confirm cleared for takeoff? We still show traffic rolling on ${r}.` }],
              readback: `Runway ${r}, line up and wait, ${ac.display}.`,
              model: `${ac.display}, runway ${r}, line up and wait.`,
            },
            {
              pilot: null,
              task: `${prev.short} is airborne and turning. Clear ${ac.short} for takeoff.`,
              strip: { Runway: r, Wind: `${wd.dir} at ${wd.kt}`, Traffic: 'Clear' },
              expect: [cs(ac), rwy(r), ph('"Cleared for takeoff"', 'clear(ed)?\\s*(for|4)\\s*take\\s*off', 'Say again, are we cleared for takeoff')],
              readback: `Cleared for takeoff ${r}, ${ac.display}, rolling.`,
              model: `${ac.display}, wind ${wd.dir} at ${wd.kt}, runway ${r}, cleared for takeoff.`,
            },
          ],
        };
      },
    },
    {
      id: 'twr-land', pos: 'TWR', title: 'Landing clearance & hand-off',
      build(ap, w) {
        const ac = airline(), r = rand(ap.arr), wd = windFor(ap), [t1] = twoTwys(ap);
        return {
          ac, kind: 'ARR', station: ap.twr, freq: ap.freq.twr, request: 'Arrival',
          steps: [
            {
              pilot: `${ap.twr}, ${ac.display}, ten-mile final runway ${r}.`,
              task: 'Runway is clear. Clear them to land.',
              strip: { Runway: r, Wind: `${wd.dir} at ${wd.kt}`, Traffic: 'None' },
              expect: [cs(ac), rwy(r), ph('"Cleared to land"', 'clear(ed)?\\s*(to|2)\\s*land', 'Say again, are we cleared to land')],
              forbid: [{ re: R('take\\s*off'), reply: `Say again for ${ac.short}? We're on final.` }],
              readback: `Cleared to land ${r}, ${ac.display}.`,
              goAround: `${ac.display}, go around.`,
              model: `${ac.display}, wind ${wd.dir} at ${wd.kt}, runway ${r}, cleared to land.`,
            },
            {
              pilot: `${ap.twr}, ${ac.display}, clear of ${r} at ${t1}.`,
              task: `Hand them off to Ground on ${ap.freq.gnd}.`,
              strip: { Position: `Clear of ${r} at ${t1}`, 'Ground freq': ap.freq.gnd },
              expect: [cs(ac), ph('Contact Ground', '\\bground\\b', 'Say again, which frequency'), { label: `Freq ${ap.freq.gnd}`, re: freqRe(ap.freq.gnd), say: 'Say again the frequency' }],
              readback: `Ground ${ap.freq.gnd}, ${ac.display}, good day.`,
              model: `${ac.display}, contact Ground ${ap.freq.gnd}.`,
            },
          ],
        };
      },
    },
    {
      id: 'twr-goaround', pos: 'TWR', title: 'Go around!',
      build(ap, w) {
        const ac = ga(), r = rand(ap.arr), blocker = airline();
        return {
          ac, kind: 'ARR', station: ap.twr, freq: ap.freq.twr, request: 'Full stop',
          steps: [{
            pilot: `${ap.twr}, ${ac.display}, three-mile final ${r}, full stop.`,
            task: `${blocker.short} is stuck on runway ${r}. Send the Cessna around now!`,
            strip: { Runway: r, 'Runway status': `OCCUPIED — ${blocker.short}`, Action: 'Go around' },
            expect: [cs(ac), ph('"Go around"', 'go\\s*around', 'Say again?')],
            forbid: [{ re: R('clear(ed)?\\s*(to|2)\\s*land'), reply: `Tower, ${ac.short}, uh, we show an airliner on the runway. Confirm cleared to land?` }],
            readback: `Going around, ${ac.short}.`,
            model: `${ac.display}, go around, runway occupied.`,
          }],
        };
      },
    },
    {
      id: 'twr-pattern', pos: 'TWR', title: 'Pattern entry (VFR)',
      build(ap, w) {
        const ac = ga(), r = rand(ap.arr), side = rand(['left', 'right']);
        return {
          ac, kind: 'ARR', station: ap.twr, freq: ap.freq.twr, request: 'Inbound for landing',
          steps: [{
            pilot: `${ap.twr}, ${ac.display}, ten miles south at 2500, with ${w.info}, inbound for landing.`,
            task: `Have them enter ${side} downwind for runway ${r}.`,
            strip: { Runway: r, Entry: `${side[0].toUpperCase() + side.slice(1)} downwind`, Report: 'Midfield' },
            expect: [cs(ac), ph(`${side} downwind`, `${side}\\s*down\\s*wind`, 'Say again pattern entry'), rwy(r)],
            readback: `${side[0].toUpperCase() + side.slice(1)} downwind ${r}, ${ac.short}.`,
            model: `${ac.display}, enter ${side} downwind runway ${r}, report midfield.`,
          }],
        };
      },
    },
    {
      id: 'app-descent', pos: 'APP', title: 'Check-in & descent',
      build(ap, w) {
        const ac = airline(), alt = rand([6000, 7000, 8000]), alts = altimeter();
        return {
          ac, kind: 'ARR', station: ap.app, freq: ap.freq.app, request: `Arrival to ${ap.city}`,
          steps: [{
            pilot: `${ap.app}, ${ac.display}, level 11000, information ${w.info}.`,
            task: `Descend them to ${alt} and give the altimeter.`,
            strip: { Altitude: '11000 → ' + alt, Altimeter: alts },
            expect: [cs(ac), ph('"Descend"', 'descen[dt]', 'Say again, climb or descend?'), { label: `Maintain ${alt}`, re: numRe(alt), say: 'Say again altitude' }, { label: `Altimeter ${alts}`, re: numRe(alts.replace('.', '')), say: 'Say again altimeter' }],
            forbid: [{ re: R('\\bclimb'), reply: `Confirm climb for ${ac.short}? We're inbound for landing.` }],
            readback: `Descend and maintain ${alt}, altimeter ${alts}, ${ac.display}.`,
            model: `${ac.display}, ${ap.app}, descend and maintain ${alt}, ${ap.city} altimeter ${alts}.`,
          }],
        };
      },
    },
    {
      id: 'app-ils', pos: 'APP', title: 'Vectors to the ILS',
      build(ap, w) {
        const ac = airline(), r = rand(ap.arr), rh = parseInt(r, 10) * 10, hdg = String(((rh - 30 + 360) % 360) || 360).padStart(3, '0');
        return {
          ac, kind: 'ARR', station: ap.app, freq: ap.freq.app, request: `ILS ${r}`,
          steps: [
            {
              pilot: `${ap.app}, ${ac.display}, level 7000.`,
              task: `Vector to intercept: turn heading ${hdg}, descend to 3000.`,
              strip: { Heading: hdg, Altitude: '7000 → 3000', Approach: `ILS ${r}` },
              expect: [cs(ac), { label: `Heading ${hdg}`, re: hdgRe(hdg), say: 'Say again heading' }, { label: 'Maintain 3000', re: numRe(3000), say: 'Say again altitude' }],
              readback: `Heading ${hdg}, down to 3000, ${ac.display}.`,
              model: `${ac.display}, turn left heading ${hdg}, descend and maintain 3000.`,
            },
            {
              pilot: null,
              task: `They're 6 miles from the final approach fix. Clear them for the ILS ${r} approach.`,
              strip: { Position: '6 mi from FAF', Altitude: '3000', Approach: `ILS ${r}` },
              expect: [cs(ac), ph(`Cleared ILS ${r}`, 'clear(ed)?\\s*(for\\s*)?(the\\s*)?(ils|i\\s*l\\s*s)', 'Say again approach clearance'), rwy(r)],
              readback: `Maintain 3000 until established, cleared ILS ${r}, ${ac.display}.`,
              model: `${ac.display}, six miles from the fix, maintain 3000 until established, cleared ILS runway ${r} approach.`,
            },
            {
              pilot: null,
              task: `Established on the localizer. Hand them to Tower on ${ap.freq.twr}.`,
              strip: { 'Tower freq': ap.freq.twr },
              expect: [cs(ac), ph('Contact Tower', '\\btower\\b', 'Say again, which frequency'), { label: `Freq ${ap.freq.twr}`, re: freqRe(ap.freq.twr), say: 'Say again the frequency' }],
              readback: `Tower ${ap.freq.twr}, ${ac.display}, good day.`,
              model: `${ac.display}, contact ${ap.twr} ${ap.freq.twr}.`,
            },
          ],
        };
      },
    },
    {
      id: 'app-traffic', pos: 'APP', title: 'Traffic advisory & visual separation',
      build(ap, w) {
        const ac = airline(), clock = rint(1, 11), miles = rint(3, 8), alt = rand([5000, 6000, 8000]), other = rand(['Boeing 737', 'Airbus A320', 'regional jet']);
        const words = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'];
        return {
          ac, kind: 'OVR', station: ap.app, freq: ap.freq.app, request: 'En route',
          steps: [
            {
              pilot: null,
              task: `Call traffic: ${words[clock]} o'clock, ${miles} miles, ${alt}, a ${other}.`,
              strip: { Traffic: `${clock} o'clock, ${miles} mi`, 'Traffic alt': alt, Type: other },
              expect: [cs(ac), ph('"Traffic"', '\\btraffic\\b', 'Say again?'), ph(`${clock} o'clock`, `\\b${clock}\\s*(o\\s*)?clock`, 'Say again position of the traffic'), { label: `${alt}`, re: numRe(alt), say: 'Say again altitude of the traffic' }],
              readback: `Looking for the traffic, ${ac.display}.`,
              model: `${ac.display}, traffic ${words[clock]} o'clock, ${miles} miles, ${alt}, a ${other}.`,
            },
            {
              pilot: `${ap.app}, ${ac.display}, traffic in sight.`,
              task: 'They have the traffic. Tell them to maintain visual separation.',
              strip: { Traffic: 'In sight' },
              expect: [cs(ac), ph('"Maintain visual separation"', 'visual\\s*separation', 'Say again?')],
              readback: `Maintain visual separation, ${ac.display}.`,
              model: `${ac.display}, maintain visual separation.`,
            },
          ],
        };
      },
    },
    // ================= ALL STATIONS (only from the 📢 button) =================
    {
      id: 'all-stations', pos: 'BCAST', drill: 'bcast', manual: true, title: 'ALL STATIONS — major announcement',
      build(ap, w) {
        const listeners = [airline(), airline(), ga(), airline()];
        const asker = listeners[0];
        const ADDR = { label: 'Address "Attention all aircraft"', re: R('\\b(attention\\s*)?all\\s*(aircraft|stations|traffic|planes)\\b'), say: 'Say again, was that for all aircraft' };
        const mins = rand([15, 20, 30, 45]);
        const minsEl = (say) => ({ label: `${mins} minutes`, re: R(`\\b${mins}\\s*(minutes?|mins?)\\b`), say });
        const rw = (r) => rwyRe(r).source;
        const recip = (r) => { const m = /^(\d+)([LRC]?)$/.exec(r); const n = ((+m[1] + 17) % 36) + 1; return n + ({ L: 'R', R: 'L', C: 'C', '': '' })[m[2]]; };
        const kinds = [
          () => {
            const closed = rand(ap.arr), open = ap.arr.find((r) => r !== closed);
            return {
              what: `runway ${closed} is closed (a disabled aircraft is stuck on it) and arrivals should expect runway ${open}`,
              strip: { Announcement: 'Runway closure', Closed: closed, 'Use instead': open, Reason: 'Disabled aircraft on runway' },
              expect: [ADDR, { label: `Runway ${closed} closed`, re: R(`^(?=.*${rw(closed)}).*\\bclos(ed|ure|ing)\\b`), say: 'Say again, which runway is closed' },
                { label: `Expect runway ${open}`, re: R(`expect.*${rw(open)}`), say: 'Say again the runway to expect' }],
              model: `Attention all aircraft, ${ap.twr}. Runway ${closed} is closed due to a disabled aircraft. Arrivals expect runway ${open}.`,
              ack: (c) => rand([`Roger, expect ${open}, ${c}.`, `Copy the closure, ${c}.`, `${open}, ${c}.`]),
              q: { pilot: `${ap.twr}, ${asker.display}, any idea how long ${closed} will be closed?`, task: `Tell ${asker.short} to expect about ${mins} minutes.`,
                expect: [minsEl('Say again how long')], model: `${asker.display}, expect runway ${closed} closed for about ${mins} minutes.` },
            };
          },
          () => ({
            what: 'a thunderstorm is over the field, a ground stop is in effect, and all departures must hold at the gate',
            strip: { Announcement: 'Ground stop', Reason: 'Thunderstorm over the field', Departures: 'Hold at the gate' },
            expect: [ADDR, { label: '"Ground stop"', re: R('ground\\s*stop'), say: 'Say again, is that a ground stop' }, { label: 'Hold (departures)', re: R('\\bhold'), say: 'Say again the instructions for departures' }],
            model: `Attention all aircraft, ${ap.twr}. Thunderstorm over the field, a ground stop is in effect. All departures hold at the gate.`,
            ack: (c) => rand([`Roger, holding at the gate, ${c}.`, `Copy the ground stop, ${c}.`, `${c}, roger.`]),
            q: { pilot: `${ap.twr}, ${asker.display}, how long is the ground stop expected to last?`, task: `Tell ${asker.short} to expect about ${mins} minutes.`,
              expect: [minsEl('Say again how long')], model: `${asker.display}, expect the ground stop to last about ${mins} minutes.` },
          }),
          () => {
            const i = (INFO.indexOf(w.info) + 1) % INFO.length, info = INFO[i], letter = info[0].toLowerCase();
            const newRwy = recip(ap.dep[0]), alts = altimeter(), wind = String((parseInt(newRwy, 10) * 10) % 360 || 360).padStart(3, '0');
            return {
              what: `information ${info} is now current: the wind shifted to ${wind} at 12, altimeter ${alts}, and the airport is now landing and departing runway ${newRwy}`,
              strip: { Announcement: 'New ATIS + runway change', ATIS: `Information ${info}`, Wind: `${wind} at 12`, Altimeter: alts, 'New runway': newRwy },
              expect: [ADDR, { label: `Information ${info}`, re: R(`information\\s*(${letter}|${info.toLowerCase()})\\b`), say: 'Say again the ATIS letter' },
                { label: `Altimeter ${alts}`, re: R(`\\b${alts.replace('.', '')}\\b`), say: 'Say again the altimeter' }, { label: `Runway ${newRwy}`, re: rwyRe(newRwy), say: 'Say again the new runway' }],
              model: `Attention all aircraft, ${ap.twr}. Information ${info} is now current. Wind ${wind} at 12, altimeter ${alts}. Landing and departing runway ${newRwy}.`,
              ack: (c) => rand([`Copy ${info}, runway ${newRwy}, ${c}.`, `${c}, have ${info}.`, `Roger, ${newRwy}, ${c}.`]),
              q: { pilot: `${ap.twr}, ${asker.display}, say the altimeter again?`, task: `${asker.short} missed the altimeter. Give it again.`,
                expect: [{ label: `Altimeter ${alts}`, re: R(`\\b${alts.replace('.', '')}\\b`), say: 'Say again the altimeter' }], model: `${asker.display}, altimeter ${alts}.` },
            };
          },
          () => ({
            what: `the airport will close in ${mins} minutes for the arrival of Air Force One, and arrivals should expect holding`,
            strip: { Announcement: 'Airport closure (VIP)', Reason: 'Air Force One arrival', Closes: `in ${mins} minutes`, Arrivals: 'Expect holding' },
            expect: [ADDR, { label: '"Air Force One"', re: R('air\\s*force\\s*(1|one)'), say: 'Say again the reason' }, minsEl('Say again when the airport closes'), { label: 'Expect holding', re: R('\\bhold(ing)?\\b'), say: 'Say again, are we holding' }],
            model: `Attention all aircraft, ${ap.twr}. The airport will close in ${mins} minutes for the arrival of Air Force One. Arrivals expect holding.`,
            ack: (c) => rand([`Roger, expect holding, ${c}.`, `${c}, copy.`, `Copy, ${c}. Exciting day!`]),
            q: { pilot: `${ap.twr}, ${asker.display}, how long should we plan to hold?`, task: `Tell ${asker.short} to expect about 20 minutes of holding.`,
              expect: [{ label: '20 minutes', re: R('\\b20\\s*(minutes?|mins?)\\b'), say: 'Say again how long' }], model: `${asker.display}, expect about 20 minutes of holding.` },
          }),
        ];
        const k = rand(kinds)();
        const ac = { display: 'All stations', short: asker.short, speaker: asker.display, tel: 'Tower', icao: 'ALL', type: 'BROADCAST', re: ADDR.re };
        return {
          ac, kind: 'BCAST', station: ap.twr, freq: ap.freq.twr, request: 'Announcement to every aircraft on frequency',
          steps: [
            {
              pilot: null,
              task: `📢 Make an announcement to ALL aircraft. Start with "Attention all aircraft" and tell them ${k.what}.`,
              strip: k.strip, expect: k.expect, model: k.model,
              acks: listeners.map((c) => ({ cs: c.display, text: k.ack(c.short) })),
            },
            {
              pilot: k.q.pilot, task: k.q.task,
              strip: { From: asker.display, Question: k.q.pilot.split(', ').slice(2).join(', ') },
              expect: [cs(asker)].concat(k.q.expect),
              readback: rand([`Thanks, ${asker.short}.`, `Appreciate it, ${asker.short}.`, `Copy, ${asker.short}, thanks.`]),
              model: k.q.model,
            },
          ],
        };
      },
    },
    // ================= PRESIDENTIAL =================
    {
      id: 'vip-arrival', pos: 'TWR', drill: 'vip', rare: true, title: 'PRESIDENTIAL — arrival',
      build(ap, w) {
        const ac = vip(rand(['Air Force One', 'Air Force One', 'Air Force Two'])), r = rand(ap.arr), wd = windFor(ap), [t1] = twoTwys(ap);
        return {
          ac, kind: 'VIP', station: ap.twr, freq: ap.freq.twr, request: `${ac.who} arriving`,
          steps: [
            {
              pilot: `${ap.twr}, ${ac.display}, eight-mile final runway ${r}.`,
              task: `${ac.who} is on board. Other arrivals are being held and the runway is clear. Clear ${ac.display} to land.`,
              strip: { Status: `VIP — ${ac.who} on board`, Runway: r, Wind: `${wd.dir} at ${wd.kt}`, Airspace: 'Temporary flight restriction active' },
              expect: [cs(ac), rwy(r), ph('"Cleared to land"', 'clear(ed)?\\s*(to|2)\\s*land', 'Say again, are we cleared to land')],
              forbid: [{ re: R('take\\s*off'), reply: `Say again for ${ac.display}? We're on final.` }],
              readback: `Cleared to land ${r}, ${ac.display}.`,
              goAround: `${ac.display}, go around.`,
              model: `${ac.display}, wind ${wd.dir} at ${wd.kt}, runway ${r}, cleared to land.`,
            },
            {
              pilot: `${ap.twr}, ${ac.display}, clear of ${r} at ${t1}.`,
              task: `The motorcade is waiting at the ramp. Hand them to Ground on ${ap.freq.gnd}.`,
              strip: { Position: `Clear of ${r} at ${t1}`, 'Ground freq': ap.freq.gnd },
              expect: [cs(ac), ph('Contact Ground', '\\bground\\b', 'Say again, which frequency'), { label: `Freq ${ap.freq.gnd}`, re: freqRe(ap.freq.gnd), say: 'Say again the frequency' }],
              readback: `Ground ${ap.freq.gnd}, ${ac.display}. Thanks for the smooth arrival.`,
              model: `${ac.display}, contact Ground ${ap.freq.gnd}.`,
            },
          ],
        };
      },
    },
    {
      id: 'vip-departure', pos: 'TWR', drill: 'vip', rare: true, title: 'PRESIDENTIAL — departure',
      build(ap, w) {
        const ac = vip(rand(['Air Force One', 'Air Force One', 'Air Force Two'])), r = rand(ap.dep), wd = windFor(ap);
        const depName = ap.app.replace('Approach', 'Departure'), dep = ap.freq.dep;
        return {
          ac, kind: 'VIP', station: ap.twr, freq: ap.freq.twr, request: `${ac.who} departing`,
          steps: [
            {
              pilot: `${ap.twr}, ${ac.display}, holding short runway ${r}, ready for departure.`,
              task: `${ac.who} is on board. All other departures are held and the runway is clear. Clear ${ac.display} for takeoff.`,
              strip: { Status: `VIP — ${ac.who} on board`, Runway: r, Wind: `${wd.dir} at ${wd.kt}`, Traffic: 'All departures held' },
              expect: [cs(ac), rwy(r), ph('"Cleared for takeoff"', 'clear(ed)?\\s*(for|4)\\s*take\\s*off', 'Say again, are we cleared for takeoff')],
              forbid: [{ re: R('clear(ed)?\\s*(to|2)\\s*land'), reply: `Uh, Tower, ${ac.display} is holding short for departure. Say again?` }],
              readback: `Cleared for takeoff ${r}, ${ac.display}.`,
              model: `${ac.display}, wind ${wd.dir} at ${wd.kt}, runway ${r}, cleared for takeoff.`,
            },
            {
              pilot: null,
              task: `${ac.display} is airborne. Hand them to ${depName} on ${dep}.`,
              strip: { Status: 'Airborne', Departure: `${depName} ${dep}` },
              expect: [cs(ac), ph('Contact Departure', '\\bdepart', 'Say again, which frequency'), { label: `Freq ${dep}`, re: freqRe(dep), say: 'Say again the frequency' }],
              readback: `${depName} ${dep}, ${ac.display}. Good day.`,
              model: `${ac.display}, contact ${depName} ${dep}.`,
            },
          ],
        };
      },
    },
    // ================= EMERGENCIES & SECURITY =================
    {
      id: 'emg-mayday', pos: 'EMG', drill: 'mayday', title: 'MAYDAY — life-threatening emergency',
      build(ap, w) {
        const ac = airline(), r = rand(ap.arr), alts = altimeter(), hdg = randHdg(), alt = rand([4000, 5000, 6000]);
        const souls = rint(98, 186), fuel = rand(['one hour forty minutes', 'two hours ten minutes', 'two hours thirty minutes', 'one hour fifteen minutes']);
        const cause = rand([
          { what: 'engine failure', descent: false },
          { what: 'engine fire, number two engine', descent: false },
          { what: 'smoke in the cockpit', descent: false },
          { what: 'rapid decompression, emergency descent, leaving FL350', descent: true },
        ]);
        const step1 = cause.descent ? {
          task: 'MAYDAY = life-threatening, top priority. Acknowledge the Mayday, clear them down to 10000, and give the altimeter.',
          strip: { Status: 'MAYDAY — life-threatening', Problem: 'Rapid decompression', Altitude: 'FL350 → 10000', Altimeter: alts },
          expect: [cs(ac), ackMayday, { label: 'Maintain 10000', re: numRe(10000), say: 'Say again altitude' }, { label: `Altimeter ${alts}`, re: numRe(alts.replace('.', '')), say: 'Say again altimeter' }],
          readback: `Descending 10000, altimeter ${alts}, ${ac.display}.`,
          model: `${ac.display}, roger mayday, descend and maintain 10000, ${ap.city} altimeter ${alts}.`,
        } : {
          task: `MAYDAY = life-threatening, top priority. Acknowledge the Mayday, turn them heading ${hdg} toward the field, descend to ${alt}.`,
          strip: { Status: 'MAYDAY — life-threatening', Problem: cause.what, Heading: hdg, Altitude: alt },
          expect: [cs(ac), ackMayday, { label: `Heading ${hdg}`, re: hdgRe(hdg), say: 'Say again heading' }, { label: `Maintain ${alt}`, re: numRe(alt), say: 'Say again altitude' }],
          readback: `Heading ${hdg}, descending ${alt}, ${ac.display}.`,
          model: `${ac.display}, roger mayday, turn heading ${hdg}, descend and maintain ${alt}, vectors to runway ${r}.`,
        };
        return {
          ac, kind: 'EMG', station: ap.app, freq: ap.freq.app, request: `MAYDAY — ${cause.what}`,
          steps: [
            Object.assign({ pilot: `Mayday, mayday, mayday, ${ap.app}, ${ac.display}, ${cause.what}, request immediate return to ${ap.city}.` }, step1),
            soulsStep(ac, souls, fuel),
            {
              pilot: `${ap.app}, ${ac.display}, request ILS runway ${r}, and have the equipment standing by.`,
              task: `Clear them for the ILS ${r} and confirm emergency equipment will be standing by.`,
              strip: { Approach: `ILS ${r}`, ARFF: 'Alerted' },
              expect: [cs(ac), ph(`Cleared ILS`, 'clear(ed)?\\s*(for\\s*)?(the\\s*)?(ils|i\\s*l\\s*s)', 'Say again approach clearance'), rwy(r), equipment],
              readback: `Cleared ILS ${r}, thanks for the help, ${ac.display}.`,
              model: `${ac.display}, cleared ILS runway ${r} approach, emergency equipment will be standing by.`,
            },
          ],
        };
      },
    },
    {
      id: 'emg-panpan', pos: 'EMG', drill: 'panpan', title: 'PAN-PAN — urgent, not life-threatening',
      build(ap, w) {
        const ac = airline(), alt = rand([7000, 8000, 9000]);
        const souls = rint(98, 186), fuel = rand(['two hours', 'one hour fifty minutes', 'two hours twenty minutes']);
        // Pan-Pan = urgent, but nobody's life is in immediate danger and the aircraft is still flying normally
        const cause = rand(['medical', 'birdstrike', 'hydraulic', 'windshield']);
        const what = {
          medical: 'passenger feeling unwell, stable and conscious, would like medical to meet the aircraft',
          birdstrike: 'bird strike on departure, all engine indications normal, request precautionary return',
          hydraulic: 'single hydraulic system failure, backup system working normally',
          windshield: 'cracked outer windshield pane, pressurization normal',
        }[cause];
        const step2 = cause === 'medical' ? {
          pilot: null,
          task: 'Ask whether they want medical personnel (paramedics) to meet the aircraft.',
          strip: { Status: 'PAN-PAN — not life-threatening', Problem: 'Unwell passenger (stable)' },
          expect: [cs(ac), ph('Ask about medical / paramedics', '\\b(medic\\w*|paramedics?|ambulance|ems|medical)\\b', 'Say again?')],
          readback: `Affirmative, paramedics at the gate please, ${ac.display}.`,
          model: `${ac.display}, do you require medical personnel to meet the aircraft?`,
        } : soulsStep(ac, souls, fuel);
        return {
          ac, kind: 'URG', station: ap.app, freq: ap.freq.app, request: `PAN-PAN (urgent, not life-threatening) — ${cause}`,
          steps: [
            {
              pilot: `Pan-pan, pan-pan, pan-pan, ${ap.app}, ${ac.display}, ${what}, request priority handling direct ${ap.city}.`,
              task: `PAN-PAN = urgent but NOT life-threatening. Acknowledge the Pan-Pan, clear them direct ${ap.city}, and descend to ${alt}.`,
              strip: { Status: 'PAN-PAN — urgent, not life-threatening', Problem: what, Route: `Direct ${ap.id}`, Altitude: alt },
              expect: [cs(ac), ph('Acknowledge "pan-pan"', '\\b(pan\\s*pan|panpan|pan|pam)\\b', 'Say again, did you copy our pan-pan'), direct(ap), { label: `Maintain ${alt}`, re: numRe(alt), say: 'Say again altitude' }],
              readback: `Direct ${ap.city}, descending ${alt}, ${ac.display}.`,
              model: `${ac.display}, roger pan-pan, cleared direct ${ap.city} airport, descend and maintain ${alt}.`,
            },
            step2,
          ],
        };
      },
    },
    secScenario(1), secScenario(2), secScenario(3), secScenario(4),
  ];

  // shared emergency pieces
  function randHdg() { return String(rint(4, 33) * 10).padStart(3, '0'); }
  function soulsStep(ac, souls, fuel) {
    return {
      pilot: null,
      task: 'Ask for souls on board and fuel remaining.',
      strip: { Need: 'Souls on board, fuel remaining' },
      expect: [cs(ac), ph('Souls on board', '\\b(souls|people|persons|passengers)\\b', 'Say again, souls on board?'), ph('Fuel remaining', '\\bfuel\\b', 'Say again, fuel?')],
      readback: `${souls} souls on board, ${fuel} of fuel, ${ac.display}.`,
      model: `${ac.display}, when able, say souls on board and fuel remaining.`,
    };
  }
  function direct(ap) { return ph(`Cleared direct ${ap.city}`, `direct\\s*(to\\s*)?(the\\s*)?(${ap.re})`, 'Say again, cleared direct?'); }
  function lawEnf() { return ph('Law enforcement will meet you', '\\b(law\\s*enforcement|police|security)\\b', 'Say again, will law enforcement meet us?'); }

  function secScenario(level) {
    const L = { 1: 'one', 2: 'two', 3: 'three', 4: 'four' }[level];
    const titles = { 1: 'disruptive passenger', 2: 'physically abusive passenger', 3: 'life-threatening behavior', 4: 'flight deck breach — squawk 7500' };
    return {
      id: 'emg-sec' + level, pos: 'EMG', drill: 'sec' + level, title: `THREAT LEVEL ${level} — ${titles[level]}`,
      build(ap, w) {
        const ac = airline(), r = rand(ap.arr), alt = rand([5000, 6000, 7000]), hdg = randHdg();
        const base = { ac, kind: 'SEC', station: ap.app, freq: ap.freq.app, request: `Security — threat level ${level}` };
        if (level === 1) return Object.assign(base, { steps: [{
          pilot: `${ap.app}, ${ac.display}, be advised, we have a level ${L} threat on board, unruly passenger, situation contained. Request law enforcement meet the aircraft.`,
          task: 'Level 1 (verbal / disruptive). They are continuing normally. Acknowledge and confirm law enforcement will meet the aircraft.',
          strip: { Threat: 'LEVEL 1 — disruptive', Status: 'Contained', Plan: `Continue to ${ap.id}` },
          expect: [cs(ac), ack, lawEnf()],
          readback: `Thanks, ${ac.display}.`,
          model: `${ac.display}, roger, law enforcement will meet the aircraft on arrival. Advise if you need further assistance.`,
        }] });
        if (level === 2) return Object.assign(base, { steps: [{
          pilot: `${ap.app}, ${ac.display}, we have a level ${L} threat, passenger has become physically abusive, now restrained. Request priority handling to ${ap.city} and law enforcement on arrival.`,
          task: `Level 2 (physically abusive). Give priority: cleared direct ${ap.city}, descend to ${alt}, and confirm law enforcement will meet them.`,
          strip: { Threat: 'LEVEL 2 — physical', Route: `Direct ${ap.id}`, Altitude: alt },
          expect: [cs(ac), direct(ap), { label: `Maintain ${alt}`, re: numRe(alt), say: 'Say again altitude' }, lawEnf()],
          readback: `Direct ${ap.city}, down to ${alt}, ${ac.display}. Thanks.`,
          model: `${ac.display}, roger, cleared direct ${ap.city} airport, descend and maintain ${alt}. Law enforcement will meet the aircraft.`,
        }] });
        if (level === 3) return Object.assign(base, { kind: 'EMG', steps: [
          {
            pilot: `Mayday, mayday, mayday, ${ap.app}, ${ac.display}, level ${L} threat, passenger with a weapon, request immediate landing ${ap.city}.`,
            task: `Level 3 (life-threatening) — this is a Mayday. Acknowledge it, turn heading ${hdg}, descend to ${alt}.`,
            strip: { Threat: 'LEVEL 3 — life-threatening', Status: 'MAYDAY — life-threatening', Heading: hdg, Altitude: alt },
            expect: [cs(ac), ackMayday, { label: `Heading ${hdg}`, re: hdgRe(hdg), say: 'Say again heading' }, { label: `Maintain ${alt}`, re: numRe(alt), say: 'Say again altitude' }],
            readback: `Heading ${hdg}, descending ${alt}, ${ac.display}.`,
            model: `${ac.display}, roger mayday, turn heading ${hdg}, descend and maintain ${alt}, vectors runway ${r}.`,
          },
          {
            pilot: `${ap.app}, ${ac.display}, request ILS ${r}, we need police at the aircraft.`,
            task: `Clear them for the ILS ${r} and confirm law enforcement and equipment will be waiting.`,
            strip: { Approach: `ILS ${r}`, 'On the ground': 'Law enforcement + ARFF' },
            expect: [cs(ac), ph('Cleared ILS', 'clear(ed)?\\s*(for\\s*)?(the\\s*)?(ils|i\\s*l\\s*s)', 'Say again approach clearance'), rwy(r), lawEnf()],
            readback: `Cleared ILS ${r}, ${ac.display}.`,
            model: `${ac.display}, cleared ILS runway ${r} approach. Law enforcement and emergency equipment will be standing by.`,
          },
        ] });
        // level 4: silent hijack code
        return Object.assign(base, { kind: 'EMG', steps: [
          {
            pilot: null,
            task: `${ac.short}'s transponder just changed to 7500 (hijack). Calmly verify the code. Don't say "hijack" on frequency.`,
            strip: { Threat: 'LEVEL 4 — flight deck', Transponder: '7500', Voice: 'No report from crew' },
            expect: [cs(ac), ph('Verify / confirm', '\\b(verify|confirm)', 'Say again?'), { label: 'Squawk 7500', re: numRe(7500), say: 'Say again' }],
            forbid: [{ re: R('hijack'), reply: `${ap.app}... uh... ${ac.short}, say again?`, why: 'Never say "hijack" on frequency — just verify the 7500 code.' }],
            readback: `Affirmative, 7500, ${ac.display}.`,
            model: `${ac.display}, verify squawking 7500.`,
          },
          {
            pilot: `${ap.app}, ${ac.display}, request immediate landing, runway ${r}.`,
            task: `Accommodate the request: cleared direct ${ap.city}, descend to ${alt}, expect runway ${r}. Ask no unnecessary questions.`,
            strip: { Transponder: '7500 (confirmed)', Route: `Direct ${ap.id}`, Altitude: alt, Runway: r },
            expect: [cs(ac), direct(ap), { label: `Maintain ${alt}`, re: numRe(alt), say: 'Say again altitude' }, rwy(r)],
            readback: `Direct ${ap.city}, ${alt}, runway ${r}, ${ac.display}.`,
            model: `${ac.display}, roger, cleared direct ${ap.city} airport, descend and maintain ${alt}, expect runway ${r}.`,
          },
        ] });
      },
    };
  }

  // ---------- grading ----------
  function grade(step, candidates) {
    const list = (Array.isArray(candidates) ? candidates : [candidates]).filter((c) => c && c.trim());
    let best = null;
    for (const raw of list) {
      const vars = normalizeVariants(raw);
      const test = (re) => vars.some((v) => re.test(v));
      const forbidden = (step.forbid || []).find((f) => test(f.re)) || null;
      const results = step.expect.map((e) => ({ label: e.label, ok: test(e.re), say: e.say }));
      const missing = results.filter((r) => !r.ok);
      const ok = !forbidden && missing.length === 0;
      const scoreKey = (ok ? 1000 : 0) - (forbidden ? 100 : 0) - missing.length;
      if (!best || scoreKey > best.key) best = { key: scoreKey, ok, forbidden, results, missing, raw, normalized: vars[0] };
      if (ok) break;
    }
    return best;
  }

  // what the pilot says back when the call was wrong
  function pilotReply(g, ac) {
    if (g.forbidden) return g.forbidden.reply;
    const csMissing = g.missing.some((m) => m.label === 'Callsign');
    const others = g.missing.filter((m) => m.label !== 'Callsign');
    if (csMissing && others.length === g.results.length - 1) return `Station calling ${ac.tel || ac.short.split(' ')[0]}, say again.`;
    if (csMissing) return `Uh, was that for ${ac.short}? Say again.`;
    return `${others[0].say}, ${ac.short}.`;
  }

  // callsign object (display + matching regex) for a multiplayer pilot's chosen callsign
  function playerCallsign(kind, value) {
    value = String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (VIPS[kind]) return vip(kind);
    const a = AIRLINES.find((x) => x.name === kind);
    if (a) {
      const n = value.replace(/\D/g, '').slice(0, 4);
      if (!n) return null;
      return { display: `${a.name} ${n}`, short: `${a.name} ${n}`, tel: a.name, icao: a.icao + n, airline: a.name, cargo: !!a.cargo, hub: a.hub ? a.hub[0] : null, re: R(`\\b${a.re}\\s*${n}\\b`) };
    }
    const m = /^N?(\d{1,4})([A-Z]{0,2})$/.exec(value);
    if (!m) return null;
    const tail = m[1] + m[2], last3 = tail.slice(-3), mk = kind.toLowerCase();
    const sp = (x) => x.toLowerCase().split('').join('\\s*');
    return { display: `${kind} ${tail}`, short: `${kind} ${last3}`, ga: true,
      re: R(`\\b(((${mk}|n|november)\\s*)?${sp(tail)}|(${mk}|n|november)\\s*${sp(last3)})\\b`) };
  }
  const AIRLINE_NAMES = AIRLINES.map((a) => a.name);
  const VIP_NAMES = Object.keys(VIPS);

  const api = { playerCallsign, AIRLINE_NAMES, VIP_NAMES, normalizeVariants, grade, pilotReply, speakable, SCENARIOS, AIRPORTS, INFO, rand, rwyRe };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ATC = api;
})(typeof window !== 'undefined' ? window : globalThis);
