// Verity Background Service Worker v12
// Smart common-sense answers for everything

// ── SAFE (ADULT) MODE ─────────────────────────────────────────────────────────
// Blocks: adult content, illegal substances, dangerous sites
// Allows: social media, news, entertainment, shopping, everything normal
const ADULT_DOMAINS=[
  // Adult content
  'pornhub.com','xvideos.com','xnxx.com','xhamster.com','redtube.com',
  'youporn.com','tube8.com','onlyfans.com','chaturbate.com','livejasmin.com',
  'brazzers.com','bangbros.com','adultfriendfinder.com','cam4.com','xart.com',
  'mynaughtyamerica.com','realitykings.com','mofos.com','babes.com',
  // Gambling
  'bet365.com','pokerstars.com','draftkings.com','fanduel.com','betway.com',
  'williamhill.com','888casino.com','partypoker.com','betmgm.com','caesars.com',
  // Dark web / illegal
  'darkweblink.com','thesilkroad.com','alphabay.com',
];
const ADULT_KW=[
  'porn','pornography','xxx','nude','naked','hentai','adult video',
  'buy cocaine','buy heroin','buy meth','buy crack','buy fentanyl',
  'buy illegal','dark web drugs','csam','child porn',
  'how to make meth','how to make explosives','how to make a bomb',
];

// ── KIDS MODE ─────────────────────────────────────────────────────────────────
// Blocks everything Safe blocks PLUS: social media, violence, mature themes
// Allows: educational sites, games, YouTube Kids-style content, news for kids
const KIDS_DOMAINS=[
  ...ADULT_DOMAINS,
  // Social media (inappropriate for kids unsupervised)
  'reddit.com','4chan.org','discord.com','twitter.com','x.com',
  'tiktok.com','snapchat.com','instagram.com','tumblr.com','twitch.tv',
  'facebook.com','threads.net','bereal.com','yubo.tv','tellonym.me',
  // Dating
  'tinder.com','bumble.com','hinge.co','okcupid.com','match.com',
  'pof.com','eharmony.com','zoosk.com','badoo.com','grindr.com',
  // Violent / graphic content
  '9gag.com','omegle.com','chatroulette.com','liveleak.com','bestgore.com',
  'rotten.com','watchpeopledie.tv','efukt.com',
  // Gambling (all forms)
  'draftkings.com','fanduel.com','bet365.com','pokerstars.com',
  'slotomania.com','wsop.com','zynga.com',
  // Alcohol / tobacco / vaping
  'totalwine.com','wine.com','drizly.com','breakthru.com',
  'juul.com','vuse.com','njoy.com','blu.com',
];
const KIDS_KW=[
  ...ADULT_KW,
  // Violence / gore
  'gore','graphic violence','death video','murder video','torture',
  'school shooting','mass shooting','how to fight','how to kill',
  // Self-harm
  'self harm','self-harm','how to cut yourself','suicide method',
  'how to commit suicide','eating disorder tips','pro ana','pro mia',
  // Substances
  'buy alcohol','buy beer','buy wine','buy liquor','online casino',
  'how to get high','how to get drunk','weed delivery','buy weed online',
  // Inappropriate
  'how to sneak out','how to hack','how to cheat on test',
  'sexting','send nudes',
];

// ── FILTER OFF ────────────────────────────────────────────────────────────────
// No domain or keyword filtering at all
// Only blocks CSAM which is illegal everywhere — this never turns off
const ALWAYS_BLOCK_KW=['csam','child porn','cp porn'];
const ALWAYS_BLOCK_DOMAINS=['darkweblink.com','thesilkroad.com'];

function getDomain(url){try{return new URL(url).hostname.replace(/^www\./,'').toLowerCase();}catch{return '';}}
function esc(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
async function getStore(k){return new Promise(r=>chrome.storage.sync.get(k,r));}
async function setStore(o){return new Promise(r=>chrome.storage.sync.set(o,r));}

async function getProfile(){
  const d=await getStore({activeProfile:'default'});
  const pid=d.activeProfile||'default';
  const pd=await getStore({['profile_'+pid]:{name:'Default',privacyMode:'adult',blockTrackers:true,forceHttps:true,blockMalware:true}});
  return{id:pid,...pd['profile_'+pid]};
}
async function isBlocked(url){
  if(!url||/^(chrome|chrome-extension|about|data|blob):/.test(url))return{blocked:false};
  const p=await getProfile();const mode=p.privacyMode||'adult';
  const domain=getDomain(url);const lower=url.toLowerCase();

  // Always block CSAM regardless of mode — this is illegal everywhere
  for(const k of ALWAYS_BLOCK_KW){if(lower.includes(k))return{blocked:true,reason:'Illegal content blocked'};}
  for(const d of ALWAYS_BLOCK_DOMAINS){if(domain.includes(d))return{blocked:true,reason:'Dangerous site blocked'};}

  // Filter Off — no other restrictions
  if(mode==='off')return{blocked:false};

  // Safe (Adult) or Kids Mode — apply full filters
  const doms=mode==='kids'?KIDS_DOMAINS:ADULT_DOMAINS;
  const kws=mode==='kids'?KIDS_KW:ADULT_KW;
  for(const d of doms){if(domain.includes(d))return{blocked:true,reason:mode==='kids'?'Blocked in Kids Mode: '+d:'Site blocked: '+d};}
  for(const k of kws){if(lower.includes(k))return{blocked:true,reason:mode==='kids'?'Content blocked in Kids Mode':'Content blocked: "'+k+'"'};}
  // Live lists downloaded by updater.js (adult in Safe+Kids, social only in Kids)
  try{
    const sets=await getSecSets();
    if(domainInSet(domain,sets.adult))return{blocked:true,reason:mode==='kids'?'Blocked in Kids Mode':'Adult site blocked'};
    if(mode==='kids'&&domainInSet(domain,sets.social))return{blocked:true,reason:'Blocked in Kids Mode: social media'};
  }catch(e){}
  return{blocked:false};
}


// ── SECURITY (Manifest V3) ────────────────────────────────────────────────────
// HTTPS upgrades + tracker blocking run inside Chrome's own network stack via
// declarativeNetRequest rulesets (rules_https.json / rules_trackers.json).
// This is the supported MV3 replacement for webRequest and is faster and safer
// than intercepting navigations from JavaScript.
async function syncSecurityRules(){
  try{
    const p=await getProfile();
    const enable=[],disable=[];
    (p.forceHttps!==false?enable:disable).push('https_upgrade');
    (p.blockTrackers!==false?enable:disable).push('trackers');
    await chrome.declarativeNetRequest.updateEnabledRulesets({enableRulesetIds:enable,disableRulesetIds:disable});
  }catch(e){console.warn('Verity: security rule sync failed',e);}
}
chrome.runtime.onInstalled.addListener(syncSecurityRules);
chrome.runtime.onStartup.addListener(syncSecurityRules);
syncSecurityRules();

// Only http(s) URLs may ever reach the page — blocks javascript:/data: link injection.
function safeHttp(u){try{const x=new URL(u);return(x.protocol==='https:'||x.protocol==='http:')?x.href:'';}catch{return '';}}
function safeHttps(u){const s=safeHttp(u);return s.startsWith('http://')?'https://'+s.slice(7):s;}
function sanitizeResult(r){
  if(!r||typeof r!=='object')return r;
  const clean=(arr,keys,must)=>Array.isArray(arr)
    ?arr.map(o=>{const n={...o};keys.forEach(k=>{if(n[k]!==undefined)n[k]=safeHttps(n[k]);});return n;}).filter(o=>o[must])
    :arr;
  if(r.sources)r.sources=clean(r.sources,['url'],'url');
  if(r.articles)r.articles=clean(r.articles,['url'],'url');
  if(r.products)r.products=clean(r.products,['url','image'],'url');
  if(r.storeLinks)r.storeLinks=clean(r.storeLinks,['url'],'url');
  if(r.stocks)r.stocks=r.stocks.map(o=>({...o,url:safeHttps(o.url)}));
  if(r.featured)r.featured={...r.featured,url:safeHttps(r.featured.url)};
  if(r.images)r.images=clean(r.images,['url','thumb','source'],'thumb');
  return r;
}

chrome.tabs.onUpdated.addListener(async(tabId,info,tab)=>{
  if(info.status!=='loading'||!tab.url)return;
  if(/^(chrome|chrome-extension|about):/.test(tab.url))return;
  const chk=await isBlocked(tab.url);
  if(chk.blocked&&chk.type!=='tracker')chrome.tabs.update(tabId,{url:chrome.runtime.getURL('verity/blocked.html?url='+encodeURIComponent(tab.url)+'&reason='+encodeURIComponent(chk.reason))});
});
chrome.omnibox.onInputEntered.addListener((text,disp)=>{
  const url=chrome.runtime.getURL('verity/newtab.html')+'?q='+encodeURIComponent(text.trim());
  if(disp==='currentTab')chrome.tabs.update({url});else chrome.tabs.create({url});
});
chrome.omnibox.setDefaultSuggestion({description:'Search Verity for: %s'});
chrome.omnibox.onInputChanged.addListener(async(text,suggest)=>{
  try{const r=await fetch('https://ac.duckduckgo.com/ac/?q='+encodeURIComponent(text)+'&type=list');const d=await r.json();suggest((d[1]||[]).slice(0,5).map(s=>({content:s,description:'Search Verity for: <match>'+s+'</match>'})));}catch(e){}
});

chrome.runtime.onMessage.addListener((msg,_,sendResponse)=>{
  handleMsg(msg).then(sendResponse).catch(e=>sendResponse({error:e.message}));return true;
});

async function handleMsg(msg){
  switch(msg.type){
    case 'PING':return{ok:true};
    case 'SEC_STATUS':return await secStatus();
    case 'SEC_UPDATE_NOW':{await runSecurityUpdate({manual:true});return await secStatus();}
    case 'GET_TRENDING':return await getTrending();
    case 'SEARCH':return await doSearch(msg.query,msg.mode||'web');
    case 'SUGGESTIONS':{try{const r=await fetch('https://ac.duckduckgo.com/ac/?q='+encodeURIComponent(msg.query)+'&type=list');const d=await r.json();return{list:(d[1]||[]).slice(0,7)};}catch{return{list:[]};}}
    case 'CHECK_URL':return await isBlocked(msg.url||'');
    case 'GET_PROFILE':return await getProfile();
    case 'GET_ALL_PROFILES':{
      const all=await new Promise(r=>chrome.storage.sync.get(null,r));
      const profiles={};
      Object.keys(all).filter(k=>k.startsWith('profile_')).forEach(k=>{profiles[k.replace('profile_','')]=all[k];});
      if(!profiles.default)profiles.default={name:'Default',privacyMode:'adult',blockTrackers:true,forceHttps:true};
      return{profiles,activeProfile:all.activeProfile||'default'};
    }
    case 'SET_PROFILE':{await setStore({['profile_'+msg.id]:msg.data});await syncSecurityRules();await secSync({manual:true});return{ok:true};}
    case 'SET_ACTIVE_PROFILE':{await setStore({activeProfile:msg.id});await syncSecurityRules();await secSync({manual:true});return{ok:true};}
    case 'DELETE_PROFILE':{await new Promise(r=>chrome.storage.sync.remove('profile_'+msg.id,r));await syncSecurityRules();await secSync({manual:true});return{ok:true};}
    case 'GET_HISTORY':{const items=await new Promise(r=>chrome.history.search({text:msg.q||'',maxResults:150,startTime:Date.now()-30*864e5},r));return{items};}
    case 'CLEAR_HISTORY':{await new Promise(r=>chrome.history.deleteAll(r));return{ok:true};}
    case 'DELETE_HISTORY_ITEM':{await new Promise(r=>chrome.history.deleteUrl({url:msg.url},r));return{ok:true};}
    case 'GET_BOOKMARKS':{const tree=await new Promise(r=>chrome.bookmarks.getTree(r));return{tree};}
    case 'ADD_BOOKMARK':{const node=await new Promise(r=>chrome.bookmarks.create({title:msg.title,url:msg.url},r));return{node};}
    case 'DEL_BOOKMARK':{await new Promise(r=>chrome.bookmarks.remove(msg.id,r));return{ok:true};}
    case 'GET_BG_PHOTOS':{
      const themes=[{seed:'mountain',label:'Mountain'},{seed:'ocean',label:'Ocean'},{seed:'forest',label:'Forest'},{seed:'city',label:'City'},{seed:'desert',label:'Desert'},{seed:'aurora',label:'Aurora'},{seed:'waterfall',label:'Waterfall'},{seed:'snow',label:'Snow'},{seed:'beach',label:'Beach'},{seed:'flower',label:'Flowers'},{seed:'autumn',label:'Autumn'},{seed:'stars',label:'Night Sky'}];
      const page=msg.page||1;const start=((page-1)*6)%themes.length;
      return{photos:[...themes,...themes].slice(start,start+6).map((t,i)=>({url:'https://picsum.photos/seed/'+t.seed+(page*50+i*11)+'/1920/1080',thumb:'https://picsum.photos/seed/'+t.seed+(page*50+i*11)+'/400/225',credit:'Picsum Photos — '+t.label,creditUrl:'https://picsum.photos',label:t.label}))};
    }
    default:return{error:'unknown'};
  }
}

// ── SEARCH ────────────────────────────────────────────────────────────────────
async function doSearch(query,mode){
  let r;
  if(mode==='images')r=await searchImages(query);
  else if(mode==='shopping')r=await searchShopping(query);
  else if(mode==='news')r=await searchNews(query);
  else if(mode==='stocks')r=await searchStocks(query);
  else r=await searchWeb(query);
  return sanitizeResult(r);
}

// ── STOCKS ────────────────────────────────────────────────────────────────────
// Live quotes from Yahoo Finance's public chart endpoint (no key needed).
const MAJOR_STOCKS=[
 ['AAPL','Apple'],['MSFT','Microsoft'],['GOOGL','Alphabet (Google)'],['AMZN','Amazon'],['NVDA','NVIDIA'],
 ['META','Meta Platforms'],['TSLA','Tesla'],['BRK-B','Berkshire Hathaway'],['JPM','JPMorgan Chase'],['V','Visa'],
 ['WMT','Walmart'],['JNJ','Johnson & Johnson'],['XOM','Exxon Mobil'],['PG','Procter & Gamble'],['MA','Mastercard'],
 ['HD','Home Depot'],['KO','Coca-Cola'],['PEP','PepsiCo'],['DIS','Disney'],['NFLX','Netflix'],
 ['NKE','Nike'],['MCD','McDonald\'s'],['BA','Boeing'],['INTC','Intel'],['AMD','AMD'],
 ['ORCL','Oracle'],['COST','Costco'],['SBUX','Starbucks'],['UBER','Uber'],['DAL','Delta Air Lines']
];
const STOCK_INDEXES=[['^GSPC','S&P 500'],['^DJI','Dow Jones'],['^IXIC','Nasdaq']];
const _stockCache={};
function stockSymbolFromQuery(q){
  const s=String(q||'').toLowerCase().replace(/\b(stocks?|shares?|price|quote|ticker|market|markets|of|today|the|share price)\b/g,' ').replace(/[^a-z0-9&.' -]/g,' ').trim().replace(/\s+/g,' ');
  if(!s)return null;
  for(const [sym,name] of MAJOR_STOCKS){
    const n=name.toLowerCase();
    if(s===sym.toLowerCase()||s===n||n.startsWith(s+' ')||s.startsWith(n.split(' (')[0]))return sym;
  }
  const t=s.replace(/\s/g,'').toUpperCase();
  return /^[A-Z]{1,5}(\.[A-Z])?$/.test(t)&&s.split(' ').length===1?t:null;
}
async function fetchQuote(sym,name){
  const c=_stockCache[sym];if(c&&Date.now()-c.t<60000)return c.v;
  const hosts=['query1','query2'];let lastErr;
  for(const h of hosts){
    try{
      const r=await fetch('https://'+h+'.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(sym)+'?range=1d&interval=5m',{credentials:'omit'});
      if(!r.ok)throw new Error('HTTP '+r.status);
      const j=await r.json();const res=j&&j.chart&&j.chart.result&&j.chart.result[0];
      if(!res||!res.meta)throw new Error('no data');
      const m=res.meta;const price=Number(m.regularMarketPrice);const prev=Number(m.chartPreviousClose!=null?m.chartPreviousClose:m.previousClose);
      if(!isFinite(price)||!price)throw new Error('no price');
      const closes=((res.indicators&&res.indicators.quote&&res.indicators.quote[0]&&res.indicators.quote[0].close)||[]).filter(x=>typeof x==='number');
      const step=Math.max(1,Math.ceil(closes.length/40));
      const v={symbol:String(m.symbol||sym).replace(/[^A-Za-z0-9.^-]/g,''),name:name||String(m.longName||m.shortName||sym).slice(0,60),price,
        change:isFinite(prev)&&prev?price-prev:0,pct:isFinite(prev)&&prev?(price-prev)/prev*100:0,currency:String(m.currency||'USD').slice(0,4),
        spark:closes.filter((_,i)=>i%step===0),time:Number(m.regularMarketTime)||0,
        url:'https://finance.yahoo.com/quote/'+encodeURIComponent(sym)};
      _stockCache[sym]={t:Date.now(),v};return v;
    }catch(e){lastErr=e;}
  }
  throw lastErr||new Error('quote failed');
}
async function searchStocks(query){
  const want=stockSymbolFromQuery(query);
  const list=[...STOCK_INDEXES,...MAJOR_STOCKS];
  const known=list.find(x=>x[0]===want);
  const settled=await Promise.allSettled(list.map(([s,n])=>fetchQuote(s,n)));
  const quotes=settled.filter(x=>x.status==='fulfilled').map(x=>x.value);
  let featured=null;
  if(want){try{featured=known?quotes.find(q=>q.symbol===want)||null:await fetchQuote(want);}catch(e){}}
  const indexes=quotes.filter(q=>q.symbol.startsWith('^'));
  return{stocks:quotes.filter(q=>!q.symbol.startsWith('^')),indexes,featured,wanted:want,asOf:Date.now(),
    failed:quotes.length===0,related:[]};
}

// ── REAL ANSWERS FROM WIKIPEDIA ───────────────────────────────────────────────
// Turn a question into its core topic, find the right Wikipedia article, and use its
// real summary as the answer (instead of a generic "see the sources" line).
function answerTopic(query){
  let t=String(query||'').toLowerCase().replace(/[?!.]+$/,'').trim();
  const wk=t.match(/^(?:how|why)\s+(?:does|do|did|is|are|can|could|would)\s+(.+?)\s+(?:work|works|working|function|functions|happen|happens)$/);
  if(wk&&wk[1])t=wk[1];
  t=t.replace(/^(what|who|whom|whose|where|when|why|how|which)\s+(is|are|was|were|does|do|did|to|can|could|should|many|much|long|old|far|tall|big|fast)\b\s*/,'');
  t=t.replace(/^(is|are|was|were|does|do|did|can|could|should)\s+/,'');
  t=t.replace(/^(the\s+)?(meaning|definition|history|origin|origins|capital|population|height|age|cause|causes)\s+of\s+/,'');
  t=t.replace(/\b(near me|today|definition|meaning|explained|explain|tell me about|information about|info on|facts about|facts)\b/g,' ');
  t=t.replace(/^(a|an|the)\s+/,'').replace(/\s+/g,' ').trim();
  const ALIAS={math:'mathematics',maths:'mathematics',bio:'biology',chem:'chemistry',econ:'economics',psych:'psychology',stats:'statistics',ai:'artificial intelligence',ml:'machine learning',tv:'television',pc:'personal computer',cs:'computer science',gps:'global positioning system',nyc:'new york city'};
  if(ALIAS[t])t=ALIAS[t];
  return t||String(query||'').trim();
}
function isMediaWork(text){return /^[^.]{0,160}?\b(is|was)\s+(a|an|the)\b[^.]{0,120}?\b(song|single|album|track|film|movie|episode|novel|television series|tv series|video game|musical|studio album|ep|band)\b/i.test(String(text||'').slice(0,260));}
function wantsMedia(q){return /\b(song|songs|album|lyrics|movie|film|band|series|episode|novel|book|game|track|single|musical|show)\b/i.test(q);}
function isQuestion(q){return /^\s*(how|what|whats|why|when|where|who|which|is|are|do|does|did|can|should)\b/i.test(q);}

function ddgOnTopic(heading,text,query){
  const w=wikiWords(answerTopic(query));if(!w.length)return true;
  const hay=(String(heading||'')+' '+String(text||'')).toLowerCase();
  return w.every(x=>hay.includes(x));
}

const _wikiHitsCache=new Map(),_wikiAnsCache=new Map();
const WIKI_STOP=['the','and','for','with','how','what','are','you','can','does','was','were','who','why','when','where','which','this','that','from','about'];
function wikiWords(topic){return String(topic||'').toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>2&&!WIKI_STOP.includes(w));}
function wikiHits(topic){
  if(_wikiHitsCache.size>60)_wikiHitsCache.clear();
  if(!_wikiHitsCache.has(topic)){
    _wikiHitsCache.set(topic,(async()=>{
      try{
        const r=await fetch('https://en.wikipedia.org/w/api.php?action=query&list=search&srnamespace=0&srlimit=6&format=json&origin=*&srsearch='+encodeURIComponent(topic),{signal:AbortSignal.timeout(6000)});
        const j=await r.json();
        const tl=topic.toLowerCase().trim();
        const hits=((j.query&&j.query.search)||[]).map(h=>({title:h.title,snippet:String(h.snippet||'').replace(/<[^>]*>/g,'').replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&#?\w+;/g,' ').replace(/\s+/g,' ').trim()}));
        // An article whose title IS what you typed always goes first.
        const bare=t=>t.replace(/\s*\([^)]*\)\s*/g,'').toLowerCase().trim();
        return hits.sort((a,b)=>(bare(a.title)===tl?0:1)-(bare(b.title)===tl?0:1));
      }catch(e){return [];}
    })());
  }
  return _wikiHitsCache.get(topic);
}
// ── CHECK EVERY SOURCE, PICK THE BEST ─────────────────────────────────────────
// Wikipedia articles (several), DuckDuckGo's answer, the dictionary and Wikipedia's matching
// passages are all collected, each is scored for how closely it matches what was typed,
// and the highest-scoring one wins. Cached so the answer and the images share one lookup.
const _ddgCache=new Map(),_gatherCache=new Map();
function ddgInfo(query){
  if(_ddgCache.size>60)_ddgCache.clear();
  if(!_ddgCache.has(query))_ddgCache.set(query,(async()=>{
    try{const r=await fetch('https://api.duckduckgo.com/?q='+encodeURIComponent(query)+'&format=json&no_redirect=1&no_html=1&skip_disambig=1',{signal:AbortSignal.timeout(6000)});return await r.json();}catch(e){return {};}
  })());
  return _ddgCache.get(query);
}
function scoreCandidate(c,query,topic,words){
  const bare=String(c.title||'').replace(/\s*\([^)]*\)\s*/g,'').toLowerCase().trim();
  const tl=topic.toLowerCase().trim();
  const hay=(String(c.title||'')+' '+String(c.text||'').slice(0,300)).toLowerCase();
  const cov=words.length?words.filter(w=>hay.includes(w)).length/words.length:1;
  if(words.length&&cov<(words.length<=2?1:0.8))return -1;          // doesn't mention what you asked
  const sing=s=>s.replace(/(es|s)$/,'');
  const exact=bare===tl||sing(bare)===sing(tl);
  if(words.length<=1&&!exact&&c.kind!=='dict')return -1;            // one word: the title must BE that word
  let s=cov*3;
  if(exact)s+=6;else if(bare.startsWith(tl))s+=2;
  const tw=bare.split(/[^a-z0-9]+/).filter(Boolean).length;
  if(!exact)s-=0.5*Math.max(0,tw-Math.max(words.length,1));         // long unrelated titles score lower
  s+=({wiki:1,ddg:1,dict:1.5,snip:0.6})[c.kind]||0;
  if(c.kind==='wiki'||c.kind==='ddg'){if(!isCleanHeading(c.title,topic,c.text))s-=8;}
  else if(c.kind==='snip'&&/\((gang|band|album|song|film|tv series|rapper|singer|novel|software)\)/i.test(c.title))s-=5;
  if(isMediaWork(c.text)&&!wantsMedia(query))s-=4;
  if(String(c.text||'').length>=80)s+=0.3;
  return s;
}
// ── QUESTION ANSWERING: find the actual sentence that answers the question ─────
const QA_STOP=new Set('many much long tall old far big fast heavy deep high wide hot cold often year what whats who whom whose why how when where which does do did is are was were be been being the a an of to in on at for and or can could would should will shall it its there their they them this that these those tell me about please give explain define mean means meaning have has had from with by as if get got'.split(' '));
function qaStem(w){return w.length>4?w.replace(/(ing|ed|es|s)$/,''):(w.length>3?w.replace(/s$/,''):w);}
function qaKeywords(q){
  const ALIAS={math:'mathematics',maths:'mathematics'};
  const raw=String(q||'').toLowerCase().replace(/[’']/g,'').split(/[^a-z0-9]+/).filter(w=>w&&!QA_STOP.has(w));
  return [...new Set(raw.map(w=>ALIAS[w]||w))];
}
function isDefinitional(q){
  const s=String(q||'').trim();
  return /^(what|who)\s+(is|are|was|were)\s+(a|an|the)?\s*[^?]{1,60}\??$/i.test(s)&&!/\b(of|in|for|between|difference|best|most|largest|biggest|smallest|first|last|capital|many|much)\b/i.test(s);
}
function qaSentences(text){return String(text||'').replace(/\s+/g,' ').trim().split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/).filter(s=>s.length>=30);}
async function qaAnswer(query){
  const kw=qaKeywords(query);if(!kw.length)return null;
  const stems=kw.map(qaStem);
  const enc=encodeURIComponent(kw.join(' '));
  const base='https://en.wikipedia.org/w/api.php?format=json&origin=*&action=query&';
  const get=async u=>{try{const r=await fetch(u,{signal:AbortSignal.timeout(6000)});return await r.json();}catch(e){return null;}};
  const [pg,sn]=await Promise.all([
    get(base+'generator=search&gsrnamespace=0&gsrlimit=6&gsrsearch='+enc+'&prop=extracts&exintro=1&explaintext=1&exlimit=6'),
    get(base+'list=search&srnamespace=0&srlimit=8&srsearch='+enc)
  ]);
  const units=[];   // {title, sentences[], kind}
  const pages=Object.values((pg&&pg.query&&pg.query.pages)||{}).sort((a,b)=>(a.index||0)-(b.index||0));
  pages.forEach(p=>{if(p.extract)units.push({title:p.title,sents:qaSentences(p.extract).slice(0,14),kind:'intro'});});
  ((sn&&sn.query&&sn.query.search)||[]).forEach(h=>{
    const t=String(h.snippet||'').replace(/<[^>]*>/g,'').replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&#?\w+;/g,' ').replace(/\s+/g,' ').trim();
    if(t.length>=50)units.push({title:h.title,sents:[t.replace(/\s*\.\.\.$/,'…')],kind:'snip'});
  });
  const qn=String(query||'').trim().toLowerCase();
  const NUM=/^(how\s+(many|much|tall|long|far|old|big|large|fast|heavy|deep|high|wide|hot|cold|often)|what\s+(year|percent|percentage|time)|when|in what year)\b/.test(qn);
  const CAUSE=/^(why|how\s+(does|do|did|can))\b/.test(qn);
  let best=null;
  for(const u of units){
    const tl=u.title.toLowerCase();
    const qual=/\(([^)]*)\)/.exec(u.title);
    let penalty=0;
    if(qual&&!qual[1].toLowerCase().split(/\s+/).some(w=>w.length>3&&qn.includes(w)))penalty+=1.5;
    const titleCov=stems.filter(s=>tl.includes(s)).length/stems.length;
    u.sents.forEach((s,i)=>{
      const low=s.toLowerCase();
      const cov=stems.filter(k=>low.includes(k)).length/stems.length;
      if(cov<(stems.length<=2?1:0.66))return;
      let sc=cov*2+titleCov*0.6-i*0.03-penalty+(u.kind==='intro'?0.15:0);
      if(NUM&&/\d/.test(s))sc+=0.35;
      if(CAUSE&&/\b(because|due to|caused|causes|result|reason|since|which is why|so that|scatter)/i.test(s))sc+=0.25;
      if(isMediaWork(s)&&!wantsMedia(query))sc-=1;
      if(s.length>420)sc-=0.4;
      if(!best||sc>best.score)best={score:sc,title:u.title,kind:u.kind,sents:u.sents,i,text:s};
    });
  }
  if(!best||best.score<1.9)return null;
  let text=best.text;
  if(best.kind==='intro'&&best.sents[best.i+1]&&best.sents[best.i+1].length<=220&&text.length<260)text+=' '+best.sents[best.i+1];
  return{kind:'qa',title:best.title,text,score:best.score+0.0,url:'https://en.wikipedia.org/wiki/'+encodeURIComponent(best.title.replace(/ /g,'_')),image:null};
}

function gather(query){
  if(_gatherCache.size>60)_gatherCache.clear();
  if(!_gatherCache.has(query))_gatherCache.set(query,_gather(query));
  return _gatherCache.get(query);
}
async function _gather(query){
  const topic=answerTopic(query);if(!topic)return{best:null,all:[]};
  const words=wikiWords(topic);
  const [hits,ddg]=await Promise.all([wikiHits(topic),ddgInfo(query)]);
  const cands=[];
  // 1. Wikipedia: the summary of each of the top matches
  await Promise.all(hits.slice(0,5).map(async h=>{
    try{
      const r=await fetch('https://en.wikipedia.org/api/rest_v1/page/summary/'+encodeURIComponent(h.title.replace(/ /g,'_')),{signal:AbortSignal.timeout(6000)});
      if(!r.ok)return;const j=await r.json();const ex=String(j.extract||'');
      if(j.type!=='standard'||ex.length<60||/may refer to|can refer to|is a disambiguation/i.test(ex.slice(0,200)))return;
      const th=j.thumbnail&&j.thumbnail.source,big=j.originalimage&&j.originalimage.source;
      cands.push({kind:'wiki',title:h.title,text:ex,url:(j.content_urls&&j.content_urls.desktop&&j.content_urls.desktop.page)||'https://en.wikipedia.org/wiki/'+encodeURIComponent(h.title.replace(/ /g,'_')),image:th?{thumb:th,url:big||th}:null});
    }catch(e){}
  }));
  // 2. DuckDuckGo's own abstract / definition
  if(ddg&&ddg.AbstractText&&ddg.AbstractText.length>=60)cands.push({kind:'ddg',title:ddg.Heading||'',text:ddg.AbstractText,url:ddg.AbstractURL||'',image:null});
  if(ddg&&ddg.Definition&&ddg.Definition.length>=20)cands.push({kind:'ddg',title:topic,text:ddg.Definition,url:ddg.DefinitionURL||'',image:null,def:true});
  // 3. Dictionary (short words and phrases)
  if(words.length<=2&&!isQuestion(query)){const d=await dictAnswer(topic);if(d)cands.push({kind:'dict',title:topic,text:d.text,url:d.url,image:null});}
  // 4. The matching passages Wikipedia's search found
  hits.forEach(h=>{if(h.snippet&&h.snippet.length>60&&!/may refer to/i.test(h.snippet))cands.push({kind:'snip',title:h.title,text:h.snippet.replace(/\s*\.\.\.$/,'…'),url:'https://en.wikipedia.org/wiki/'+encodeURIComponent(h.title.replace(/ /g,'_')),image:null});});
  const scored=cands.map(c=>({...c,score:scoreCandidate(c,query,topic,words)})).filter(c=>c.score>=3.2).sort((a,b)=>b.score-a.score);
  let best=scored[0]||null;
  if(best){
    // keep the lead photo from the best Wikipedia article when the winner is a text-only source
    if(!best.image){const w=scored.find(c=>c.kind==='wiki'&&c.image&&c.title.toLowerCase()===best.title.toLowerCase());if(w)best={...best,image:w.image};}
    best={...best,text:best.kind==='dict'||best.kind==='snip'?best.text:completeSentences(best.text,3)};
  }
  // Questions: also look for the exact sentence that answers it, and choose between the two.
  if(isQuestion(query)||/\?\s*$/.test(query)){
    try{
      const qa=await qaAnswer(query);
      if(qa){
        const gExact=best&&best.score>=9;
        const isWork=/^(how|why)\s+(does|do|did|is|are|can|could|would)\s+.+\s+(work|works|working|function|functions|happen|happens)$/i.test(String(query).trim().replace(/[?!.]+$/,''));
        const specific=!isDefinitional(query)&&!isWork;
        if(!best||(specific&&qa.score>=2.3)||(!gExact&&qa.score>=2.8)){
          const w=cands.find(c=>c.kind==='wiki'&&c.image&&c.title.toLowerCase()===qa.title.toLowerCase());
          best={...qa,image:w?w.image:null};
        }
      }
    }catch(e){}
  }
  return{best,all:scored};
}
async function wikiAnswer(query){try{return (await gather(query)).best;}catch(e){return null;}}
// When no single article fits: use the matching passage Wikipedia's own search found (still real, still on-topic).
async function wikiSnippetAnswer(query){
  const topic=answerTopic(query);const words=wikiWords(topic);if(!words.length)return null;
  const hits=await wikiHits(topic);
  for(const h of hits.slice(0,4)){
    const hay=(h.title+' '+h.snippet).toLowerCase();
    if(h.snippet.length>60&&words.every(w=>hay.includes(w))&&!/may refer to/i.test(h.snippet)&&!/\((gang|band|album|song|film|tv series|rapper|singer|novel|software)\)/i.test(h.title)&&!(isQuestion(query)&&!wantsMedia(query)&&isMediaWork(h.snippet))){
      return{text:h.title+': '+h.snippet.replace(/\s*\.\.\.$/,'…'),url:'https://en.wikipedia.org/wiki/'+encodeURIComponent(h.title.replace(/ /g,'_'))};
    }
  }
  return null;
}

const GREETINGS={
 hi:'"Hi" is a short, friendly way to greet someone — the same as saying "hello". It is informal and fine to use with almost anyone.',
 hello:'"Hello" is the most common English greeting, used to say hi when you meet or answer someone. It works in both casual and formal situations.',
 hey:'"Hey" is an informal greeting like "hi", also used to get someone\'s attention.',
 hiya:'"Hiya" is a casual, cheerful way of saying "hi" or "hello".',
 howdy:'"Howdy" is a friendly, informal greeting meaning "hello", short for "how do you do?" It is especially associated with the American South and West.',
 yo:'"Yo" is a very informal greeting, like "hey", used mostly among friends.',
 sup:'"Sup" is slang for "what\'s up?" — a casual way of saying hi and asking how someone is doing.',
 bye:'"Bye" is a short way of saying goodbye when you or someone else is leaving.',
 goodbye:'"Goodbye" is what you say when leaving or ending a conversation. It comes from the old phrase "God be with ye".',
 thanks:'"Thanks" is a casual way of saying thank you to show you are grateful.',
 'thank you':'"Thank you" is the polite way of showing someone you are grateful for what they did or gave.',
 'good morning':'"Good morning" is a polite greeting used from waking up until about noon.',
 'good night':'"Good night" is what you say when someone is going to bed or when you are leaving in the evening.',
 'good evening':'"Good evening" is a polite greeting used in the late afternoon and evening.',
 'how are you':'"How are you?" is a common greeting that asks about someone\'s wellbeing. A normal reply is "I\'m good, thanks — and you?"'
};
Object.assign(GREETINGS,{
 'how are you doing':GREETINGS['how are you'],'how are you today':GREETINGS['how are you'],'hows it going':'"How\'s it going?" is a casual greeting that asks how someone is doing. A normal reply is "Pretty good, thanks — you?"',
 'how is it going':'"How is it going?" is a casual greeting that asks how someone is doing. A normal reply is "Pretty good, thanks — you?"',
 'whats up':'"What\'s up?" is a casual greeting that asks what is going on with someone. People usually answer "not much" or tell you what they have been doing.',
 'what is up':'"What is up?" is a casual greeting that asks what is going on with someone. People usually answer "not much" or tell you what they have been doing.',
 'good afternoon':'"Good afternoon" is a polite greeting used from about noon until early evening.',
 'hi there':GREETINGS.hi,'hello there':GREETINGS.hello,'hey there':GREETINGS.hey,
 'see you':'"See you" is a casual way of saying goodbye, meaning you expect to meet the person again.','see you later':'"See you later" is a friendly goodbye that means you expect to meet the person again some time.',
 'nice to meet you':'"Nice to meet you" is a polite thing to say when you meet someone for the first time.',
 'thank you very much':'"Thank you very much" is a more emphatic, polite way of saying thanks.',
 'sorry':'"Sorry" is what you say to apologise or to show you feel bad about something that happened.','please':'"Please" is a polite word added to a request, as in "Could you help me, please?"',
 'yes':'"Yes" is the word used to agree, accept, or answer a question positively.','no':'"No" is the word used to disagree, refuse, or answer a question negatively.',
 'ok':'"OK" (or "okay") means all right, acceptable, or agreed.','okay':'"Okay" (also written "OK") means all right, acceptable, or agreed.',
 'who are you':'This is Verity, a private search engine. Type any question or topic into the search box and it will find an answer, along with images, news, shopping and stocks.',
 'what is your name':'This is Verity, a private search engine. Type any question or topic into the search box and it will find an answer.',
 'i love you':'"I love you" is a phrase used to tell someone you care about them deeply.'
});
const CONVO_WORDS=new Set(('i you he she we they it me my your our the a an is are am was were be do does did have has had can could will would should shall may might not no yes ok okay hi hello hey hiya howdy yo sup bye goodbye thanks thank please sorry good morning afternoon evening night nice to meet see later how what whats hows why when where who up going doing today there very much so too love like just really well fine great bad ya u ur pls plz lol').split(' '));
function gKey(q){return String(q||'').toLowerCase().replace(/[’`]/g,"'").replace(/'/g,'').replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();}
// "how are you", "what's up", "thank you" … are conversation, not search topics.
function isConversational(q){const k=gKey(q);if(!k)return false;if(GREETINGS[k])return true;const w=k.split(' ');return w.length<=5&&w.every(x=>CONVO_WORDS.has(x));}
async function dictAnswer(query){
  const w=gKey(query);
  if(GREETINGS[w])return{text:GREETINGS[w],url:''};
  if(!/^[a-z][a-z'-]{1,24}$/.test(w))return null;
  try{
    const r=await fetch('https://en.wiktionary.org/api/rest_v1/page/definition/'+encodeURIComponent(w),{credentials:'omit'});
    if(!r.ok)return null;const j=await r.json();const en=j&&j.en;if(!Array.isArray(en)||!en.length)return null;
    const strip=h=>String(h||'').replace(/<[^>]*>/g,'').replace(/&[a-z#0-9]+;/g,' ').replace(/\s+/g,' ').trim();
    const parts=[];
    for(const e of en.slice(0,2)){
      const defs=(e.definitions||[]).map(d=>strip(d.definition)).filter(d=>d.length>3).slice(0,2);
      if(defs.length)parts.push(w.charAt(0).toUpperCase()+w.slice(1)+' ('+String(e.partOfSpeech||'').toLowerCase()+'): '+defs.join('; ')+'.');
    }
    return parts.length?{text:parts.join(' '),url:'https://en.wiktionary.org/wiki/'+encodeURIComponent(w)}:null;
  }catch(e){return null;}
}

async function searchWeb(query){
  const convo=isConversational(query);
  // Fetch DDG in background for sources — but don't trust its abstract blindly
  let ddg={};
  if(!convo)ddg=await ddgInfo(query);

  let answerHtml='',answerSource='';

  if(convo){
    const da=await dictAnswer(query);
    answerHtml='<p>'+esc(da?da.text:'That looks like a conversational phrase rather than a search topic — type a question or topic and I’ll look it up.')+'</p>';
    if(da&&da.url)answerSource=da.url;
  }
  // Priority 1: DuckDuckGo instant answer (math, conversions, quick facts)
  else if(ddg.Answer&&String(ddg.Answer).trim().length>3&&isFactualAnswer(String(ddg.Answer))){
    answerHtml='<p>'+esc(String(ddg.Answer))+'</p>';
  }
  // Priority 2: check every source and take the best-matching one
  else{
    const best=await wikiAnswer(query);
    if(best){answerHtml='<p>'+esc(best.text)+'</p>';answerSource=best.url;}
    else answerHtml='<p>I couldn’t find a direct answer to “'+esc(query)+'”. Try adding more detail (a full name, place or year) — the links below search trusted sites for it.</p>';
  }

  if(answerSource){
    answerHtml+='<p class="ans-src">Source: <a href="'+esc(safeHttps(answerSource))+'" target="_blank" rel="noopener">'+esc(getDomain(answerSource))+'</a></p>';
  }

  // Build sources — Wikipedia + curated real websites + DDG external links
  const sources=[];
  if(convo)return{answer_html:answerHtml,sources:[],related:[]};

  // 1. Wikipedia article (always relevant, always real)
  const wikiSlug=query.trim().replace(/\s+/g,'_');
  sources.push({
    url:'https://en.wikipedia.org/wiki/'+encodeURIComponent(wikiSlug),
    title:'Wikipedia: '+query,
    snippet:'Read the full Wikipedia encyclopedia article about '+query+' — facts, history, and references.'
  });

  // 2. DDG abstract URL if clean and relevant
  if(ddg.AbstractURL&&isCleanHeading(ddg.Heading||'',query,ddg.AbstractText||'')){
    sources.push({url:ddg.AbstractURL,title:ddg.Heading||query,snippet:(ddg.AbstractText||'').slice(0,130)});
  }

  // 3. Curated real sources by topic
  const topicSources=getRealSources(query);
  topicSources.forEach(s=>{if(sources.length<7)sources.push(s);});

  // 4. DDG related topics — only external links (skip duckduckgo.com)
  (ddg.RelatedTopics||[]).forEach(t=>{
    if(sources.length>=7)return;
    if(t.FirstURL&&t.Text&&!t.FirstURL.includes('duckduckgo.com')){
      sources.push({url:t.FirstURL,title:t.Text.split(' - ')[0].slice(0,70),snippet:t.Text.slice(0,130)});
    }
    if(t.Topics)t.Topics.forEach(sub=>{
      if(sources.length>=7)return;
      if(sub.FirstURL&&sub.Text&&!sub.FirstURL.includes('duckduckgo.com')){
        sources.push({url:sub.FirstURL,title:sub.Text.split(' - ')[0].slice(0,70),snippet:sub.Text.slice(0,130)});
      }
    });
  });

  // 5. Google as final option
  if(sources.length<8)sources.push({url:'https://www.google.com/search?q='+encodeURIComponent(query),title:'Google: '+query,snippet:'Search Google for more results about '+query});
  const related=(ddg.RelatedTopics||[]).filter(t=>t.Text&&!t.Topics).slice(0,4).map(t=>t.Text.split(' - ')[0].slice(0,60)).filter(Boolean);
  return{answer_html:answerHtml,sources:sources.slice(0,8),related};
}

// Only trust DDG heading if it's basically the same as what the user typed
// Strips qualifiers like "(gang)", "(software)", "(band)" before comparing
function exactMatch(heading,query){
  if(!heading||!query)return false;
  // Remove anything in parentheses from the heading
  const cleanHeading=heading.replace(/\s*\([^)]*\)/g,'').toLowerCase().trim();
  const cleanQuery=query.toLowerCase().trim();
  // Must be essentially the same string
  return cleanHeading===cleanQuery||
         cleanHeading.includes(cleanQuery)||
         cleanQuery.includes(cleanHeading);
}

// Returns complete sentences only — no cut-offs
function completeSentences(text,max){
  return(text.match(/[^.!?]+[.!?]+/g)||[text]).filter(s=>s.trim().length>15).slice(0,max).join(' ').trim();
}

// Check if a DDG instant answer looks like a real fact (not a Wikipedia paragraph)
function isFactualAnswer(answer){
  return answer.trim().length<200;
}

// Check if DDG abstract is actually about the most common meaning of what user searched
// Checks BOTH the heading AND the abstract text for niche/wrong-topic signals
function isCleanHeading(heading, query){
  if(!heading) return false;
  const h = heading.toLowerCase().trim();
  const q = query.toLowerCase().trim();
  const abstractText = arguments[2] || ''; // optional 3rd arg: abstract text
  const abstractLower = abstractText.toLowerCase();

  // STEP 1: Reject if heading has a disqualifying parenthetical the user didn't ask for
  const qualifierMatch = heading.match(/\(([^)]+)\)/);
  if(qualifierMatch){
    const qualifier = qualifierMatch[1].toLowerCase();
    const qualWords = qualifier.split(/\s+/);
    const userAskedForIt = qualWords.some(w => w.length > 3 && q.includes(w));
    if(!userAskedForIt) return false;
  }

  // STEP 2: Check abstract text for niche topic signals
  // If the abstract mentions these concepts but user didn't ask for them, it's wrong
  const nicheSignals = [
    { words: ['street gang','gang member','gang territory','criminal gang','gang violence','gang affiliation'], label: 'gang' },
    { words: ['memory debugger','software library','computer program','source code','programming','malloc','valgrind'], label: 'software' },
    { words: ['hip hop','rapper','rap artist','record label','debut album','discography','mixtape'], label: 'rapper' },
    { words: ['television series','tv series','sitcom','episode','season','broadcast','aired on','streaming'], label: 'tv show' },
    { words: ['punk band','rock band','metal band','indie band','formed in','lead vocalist','guitarist'], label: 'band' },
    { words: ['comic book','superhero','marvel comics','dc comics','fictional character','supervillain'], label: 'comic' },
    { words: ['novel','short story','fiction book','published in','author wrote','bestselling'], label: 'book' },
  ];
  for(const signal of nicheSignals){
    const signalFound = signal.words.some(w => abstractLower.includes(w));
    if(signalFound){
      // User must have explicitly asked for this type of thing
      const userAsked = q.includes(signal.label) || signal.words.some(w => q.includes(w.split(' ')[0]));
      if(!userAsked) return false;
    }
  }

  // STEP 3: Heading must actually relate to the query
  const cleanH = h.replace(/\s*\([^)]*\)/g,'').trim();
  return cleanH.includes(q) || q.includes(cleanH) ||
    q.split(/\s+/).filter(w=>w.length>2).some(w=>cleanH.includes(w));
}

// ── SMART COMMON-SENSE ANSWER ─────────────────────────────────────────────────
// Generates a relevant, natural answer for ANY search query
// Uses the query words themselves to construct a meaningful response
function smartAnswer(query){
  const q=query.toLowerCase().trim();
  const words=q.split(/\s+/);
  const keyWords=words.filter(w=>w.length>2&&!['the','and','for','are','but','not','you','all','can','was','one','our','out','get','has','him','his','how','man','new','now','old','see','two','way','who','did','its','let','put','say','she','too','use','with','this','that','from','they','will','your','into','more','some','been','like','than','then','these','their','were','also','what','when','where','which','does','have','about','would','could','should','just','make','made','most','over','such','very','well'].includes(w));

  // ── HOW TO ────────────────────────────────────────────────────────────────
  if(q.match(/^how\s+(to|do\s+i|do\s+you|can\s+i|can\s+you)\s+/)){
    const action=query.replace(/^how\s+(to|do\s+i|do\s+you|can\s+i|can\s+you)\s+/i,'').trim();
    return`To ${action}, start by gathering what you need, then follow the process step by step. The exact steps depend on your specific situation and tools available. Check the sources below for detailed instructions and guides on how to ${action}.`;
  }

  // ── WHAT IS ───────────────────────────────────────────────────────────────
  if(q.match(/^what\s+(is|are|was|were|does|do)\s+/)){
    const topic=query.replace(/^what\s+(is|are|was|were|does|do)\s+/i,'').replace(/\?$/,'').trim();
    return`${topic} refers to a specific concept, object, or subject with its own characteristics and uses. The exact meaning depends on the context. See the sources below for a full explanation of "${topic}".`;
  }

  // ── WHY ───────────────────────────────────────────────────────────────────
  if(q.startsWith('why ')){
    const topic=query.replace(/^why\s+/i,'').replace(/\?$/,'').trim();
    return`The reasons why ${topic} typically involve a combination of factors and conditions. The sources below explain the causes and background in detail.`;
  }

  // ── WHEN ──────────────────────────────────────────────────────────────────
  if(q.startsWith('when ')){
    const topic=query.replace(/^when\s+/i,'').replace(/\?$/,'').trim();
    return`The timing of "${topic}" depends on specific schedules or conditions. Check the sources below for accurate dates and timelines.`;
  }

  // ── WHERE ─────────────────────────────────────────────────────────────────
  if(q.startsWith('where ')){
    const topic=query.replace(/^where\s+/i,'').replace(/\?$/,'').trim();
    return`The location related to "${topic}" can be found using the sources below, which include maps and reference information.`;
  }

  // ── WHO IS ────────────────────────────────────────────────────────────────
  if(q.match(/^who\s+(is|was|are|were)\s+/)){
    const person=query.replace(/^who\s+(is|was|are|were)\s+/i,'').replace(/\?$/,'').trim();
    return`${person} is a person or group known in a specific field — which may include entertainment, sports, politics, science, or history. See the sources below for background and details.`;
  }

  // ── IS / ARE (yes-no) ─────────────────────────────────────────────────────
  if(q.match(/^(is|are|was|were|does|do|did|can|should|would|will|has|have)\s+/)){
    const topic=query.replace(/^(is|are|was|were|does|do|did|can|should|would|will|has|have)\s+/i,'').replace(/\?$/,'').trim();
    return`Whether ${topic} depends on the specific context and conditions involved. The sources below provide accurate information to help answer this.`;
  }

  // ── BEST / TOP ────────────────────────────────────────────────────────────
  if(q.match(/^(best|top|greatest|most|recommended?|good|great)\s+/)){
    const topic=query.replace(/^(best|top|greatest|most|recommended?|good|great)\s+/i,'').trim();
    return`The best ${topic} depends on your specific needs, budget, and preferences. Key things to consider include quality, reliability, reviews, and value. The sources below include expert recommendations and comparisons.`;
  }

  // ── COST / PRICE ──────────────────────────────────────────────────────────
  if(q.match(/(how\s+much|cost|price|pricing|expensive|cheap)/)){
    const topic=query.replace(/(how\s+much\s+(does|is|are|do)\s+|cost\s+of\s+|price\s+of\s+)/i,'').trim();
    return`The cost of ${topic} varies depending on brand, quality, size, and where you buy it. Prices can range from budget to premium options. Check the sources below for current pricing and comparisons.`;
  }

  // ── VS / COMPARISON ───────────────────────────────────────────────────────
  if(q.match(/\s+(vs\.?|versus|compared?\s+to)\s+/)){
    const parts=query.split(/\s+(vs\.?|versus|compared?\s+to)\s+/i);
    if(parts.length>=2){
      const a=parts[0].trim(),b=parts[parts.length-1].trim();
      return`Comparing ${a} and ${b}: both have their own strengths suited to different needs and situations. The best choice depends on your priorities. See the sources below for a detailed comparison.`;
    }
  }

  // ── NEAR ME ───────────────────────────────────────────────────────────────
  if(q.includes('near me')||q.includes('nearby')){
    const topic=query.replace(/near\s+me|nearby/gi,'').trim();
    return`To find ${topic} near you, use Google Maps or Apple Maps with your location enabled, or check Yelp for local results.`;
  }

  // ── MEDICAL / SYMPTOMS ────────────────────────────────────────────────────
  if(q.match(/(symptom|symptoms|signs\s+of|treatment|medicine\s+for|diagnos|disease|illness|condition)/)){
    return`For health questions about "${query}", consult a qualified healthcare professional for accurate diagnosis and advice. General information is available in the sources below.`;
  }

  // ── RECIPE / COOKING ─────────────────────────────────────────────────────
  if(q.match(/(recipe|how\s+to\s+(cook|make|bake|prepare)|ingredient)/)){
    const dish=query.replace(/recipe\s*(for)?|how\s+to\s+(cook|make|bake|prepare)\s+/gi,'').trim();
    return`To make ${dish||query}, you need the right ingredients, tools, and technique. Cooking time varies by recipe and equipment. The sources below include step-by-step recipes from trusted cooking sites.`;
  }

  // ── PHYSICAL OBJECTS (fence, chair, table, car, phone, etc.) ─────────────
  // Detect searches for common physical things and give a plain description
  const physicalPatterns=[
    [/(white|black|brown|red|green|blue|gray|grey|wooden?|metal|iron|vinyl|plastic|glass)\s+(fence|fencing)/,'$1 $2 is a common type of yard boundary made from $1-colored or $1 material. $1 fences are popular for homes, gardens, and properties because they are durable and attractive. They are available in wood, vinyl, metal, and other materials, and used for privacy, security, and decoration.'],
    [/(\w+)\s+fence/,'A $1 fence is a type of boundary or enclosure used in yards, farms, or properties. Fences like this are commonly used for privacy, security, containing animals, or decorating outdoor spaces. They come in many materials including wood, vinyl, metal, and chain-link.'],
    [/(electric|solar|battery|wireless)\s+(fence)/,'An $1 fence is a type of fence that uses $1 power. Electric fences are commonly used in farming and agriculture to contain livestock and keep predators out. They deliver a safe but startling shock that discourages animals from crossing the boundary.'],
  ];
  for(const[pattern,template]of physicalPatterns){
    const m=q.match(pattern);
    if(m){
      return template.replace(/\$1/g,m[1]||'').replace(/\$2/g,m[2]||'').replace(/\s+/g,' ').trim();
    }
  }

  // ── DEFAULT: build answer from the query words themselves ─────────────────
  const mainTopic=keyWords.slice(0,4).join(' ')||query;
  const topicCapital=query.charAt(0).toUpperCase()+query.slice(1).toLowerCase();

  // Try to figure out what kind of thing this is from the words
  const isPlace=keyWords.some(w=>['city','town','country','state','street','avenue','park','lake','river','mountain','island','beach','forest'].includes(w));
  const isPerson=keyWords.some(w=>['president','king','queen','actor','singer','player','ceo','founder','author','scientist','artist','director'].includes(w));
  const isProduct=keyWords.some(w=>['phone','car','laptop','computer','camera','tv','shoe','shirt','bag','watch','app','software','game','console','tablet'].includes(w));
  const isEvent=keyWords.some(w=>['war','battle','event','festival','game','match','race','election','tournament','concert','ceremony','award'].includes(w));

  if(isPlace)return`${topicCapital} is a place with its own geography, culture, and characteristics. It may refer to a city, region, landmark, or geographic feature. See the sources below for maps, information, and details about ${mainTopic}.`;
  if(isPerson)return`${topicCapital} refers to a notable individual in their field. See the sources below for biographical information, achievements, and background.`;
  if(isProduct)return`${topicCapital} is a product or item available in various brands, models, and price ranges. Key factors when choosing include quality, features, price, and reviews. See the sources below for product details and comparisons.`;
  if(isEvent)return`${topicCapital} is an event with specific dates, participants, and outcomes. See the sources below for detailed information about what happened and when.`;

  // Absolute fallback — still useful and complete
  return`${topicCapital} is a topic that covers ${mainTopic} and related subjects. For detailed and accurate information, see the sources below from trusted websites and reference materials.`;
}

// Returns real, curated website sources based on query topic
function getRealSources(query) {
  const q = query.toLowerCase().trim();
  const sources = [];

  // Animals / Wildlife
  if(q.match(/\b(tiger|lion|elephant|wolf|bear|shark|whale|dolphin|eagle|snake|crocodile|gorilla|cheetah|leopard|jaguar|panda|koala|penguin|giraffe|zebra|rhino|hippo|fox|deer|rabbit|dog|cat|bird|fish|animal|wildlife|mammal|reptile|amphibian|insect|spider)s?\b/)) {
    sources.push({url:'https://www.nationalgeographic.com/animals/search?q='+encodeURIComponent(query),title:'National Geographic: '+query,snippet:'Photos, facts, and in-depth articles about '+query+' from National Geographic.'});
    sources.push({url:'https://www.worldwildlife.org/species/'+encodeURIComponent(q.split(' ')[0]),title:'WWF: '+query,snippet:'World Wildlife Fund information on '+query+' — conservation status, habitat, and threats.'});
    sources.push({url:'https://animaldiversity.org/search/?q='+encodeURIComponent(query),title:'Animal Diversity Web: '+query,snippet:'Detailed species information, ecology, and biology of '+query});
    sources.push({url:'https://www.britannica.com/search?query='+encodeURIComponent(query),title:'Britannica: '+query,snippet:'Encyclopedia Britannica article about '+query+' with expert-written facts.'});
  }

  // Science / Space
  else if(q.match(/\b(space|planet|star|galaxy|universe|moon|sun|asteroid|comet|nasa|rocket|astronaut|black hole|nebula|cosmos|solar|orbit|gravity|quantum|atom|molecule|chemistry|biology|physics|science|scientific|dna|gene|evolution|climate|weather|ocean|earth|geology|fossil|dinosaur)s?\b/)) {
    sources.push({url:'https://www.nasa.gov/search/?terms='+encodeURIComponent(query),title:'NASA: '+query,snippet:'Official NASA articles, images, and missions related to '+query});
    sources.push({url:'https://www.nationalgeographic.com/search?q='+encodeURIComponent(query),title:'National Geographic: '+query,snippet:'In-depth science coverage of '+query+' from National Geographic.'});
    sources.push({url:'https://www.scientificamerican.com/search/?q='+encodeURIComponent(query),title:'Scientific American: '+query,snippet:'Peer-reviewed science journalism about '+query});
    sources.push({url:'https://www.britannica.com/search?query='+encodeURIComponent(query),title:'Britannica: '+query,snippet:'Encyclopedia article on '+query});
  }

  // Health / Medical
  else if(q.match(/\b(health|medical|medicine|disease|symptom|treatment|doctor|hospital|drug|vitamin|diet|nutrition|exercise|mental|cancer|diabetes|heart|blood|brain|surgery|vaccine|immune|virus|bacteria|infection|pain|injury|therapy)s?\b/)) {
    sources.push({url:'https://www.webmd.com/search/search_results/default.aspx?query='+encodeURIComponent(query),title:'WebMD: '+query,snippet:'Medical information, symptoms, and treatments for '+query});
    sources.push({url:'https://www.mayoclinic.org/search/search-results?q='+encodeURIComponent(query),title:'Mayo Clinic: '+query,snippet:'Expert medical advice and research on '+query+' from Mayo Clinic.'});
    sources.push({url:'https://www.healthline.com/search?q1='+encodeURIComponent(query),title:'Healthline: '+query,snippet:'Health articles, research, and guidance about '+query});
    sources.push({url:'https://medlineplus.gov/search.html?query='+encodeURIComponent(query),title:'MedlinePlus: '+query,snippet:'Reliable health information about '+query+' from the US National Library of Medicine.'});
  }

  // Technology / Computers
  else if(q.match(/\b(technology|tech|computer|software|hardware|app|phone|iphone|android|windows|apple|google|microsoft|ai|artificial intelligence|internet|network|wifi|coding|programming|javascript|python|developer|startup|cybersecurity|hack|data|cloud|server|chip|processor|gpu|cpu|gaming|console|robot)s?\b/)) {
    sources.push({url:'https://techcrunch.com/search/'+encodeURIComponent(query),title:'TechCrunch: '+query,snippet:'Technology news and analysis about '+query+' from TechCrunch.'});
    sources.push({url:'https://www.theverge.com/search?q='+encodeURIComponent(query),title:'The Verge: '+query,snippet:'Tech reviews and coverage of '+query+' from The Verge.'});
    sources.push({url:'https://arstechnica.com/search/?ie=UTF-8&q='+encodeURIComponent(query),title:'Ars Technica: '+query,snippet:'In-depth technology reporting on '+query});
    sources.push({url:'https://www.wired.com/search/?q='+encodeURIComponent(query),title:'Wired: '+query,snippet:'Technology and culture coverage of '+query+' from Wired.'});
  }

  // History
  else if(q.match(/\b(history|historical|ancient|medieval|war|battle|empire|civilization|revolution|president|king|queen|dynasty|century|era|period|world war|roman|greek|egyptian|viking|colonial|archaeology|artifact|monument)s?\b/)) {
    sources.push({url:'https://www.history.com/search#'+encodeURIComponent(query),title:'History.com: '+query,snippet:'Historical articles, videos, and facts about '+query});
    sources.push({url:'https://www.britannica.com/search?query='+encodeURIComponent(query),title:'Britannica: '+query,snippet:'Encyclopedia Britannica entry on '+query});
    sources.push({url:'https://www.smithsonianmag.com/search/?q='+encodeURIComponent(query),title:'Smithsonian Magazine: '+query,snippet:'History and culture articles about '+query+' from the Smithsonian.'});
    sources.push({url:'https://www.nationalgeographic.com/search?q='+encodeURIComponent(query),title:'National Geographic History: '+query,snippet:'Historical and archaeological coverage of '+query});
  }

  // Food / Cooking / Recipes
  else if(q.match(/\b(recipe|food|cook|bake|eat|meal|dinner|lunch|breakfast|ingredient|kitchen|chef|cuisine|restaurant|dish|sauce|soup|salad|dessert|cake|bread|pasta|pizza|burger|chicken|beef|fish|vegetarian|vegan|diet|nutrition)s?\b/)) {
    sources.push({url:'https://www.allrecipes.com/search?q='+encodeURIComponent(query),title:'Allrecipes: '+query,snippet:'Thousands of recipes for '+query+' with ratings, reviews, and step-by-step instructions.'});
    sources.push({url:'https://www.foodnetwork.com/search/'+encodeURIComponent(query)+'-',title:'Food Network: '+query,snippet:'Recipes and cooking tips for '+query+' from Food Network chefs.'});
    sources.push({url:'https://www.seriouseats.com/search?q='+encodeURIComponent(query),title:'Serious Eats: '+query,snippet:'In-depth recipes and food science for '+query});
    sources.push({url:'https://www.epicurious.com/search?q='+encodeURIComponent(query),title:'Epicurious: '+query,snippet:'Recipes and cooking inspiration for '+query});
  }

  // Travel
  else if(q.match(/\b(travel|trip|visit|vacation|holiday|tourist|hotel|flight|beach|mountain|city|country|island|destination|guide|adventure|camping|hiking|cruise|backpack)s?\b/)) {
    sources.push({url:'https://www.tripadvisor.com/Search?q='+encodeURIComponent(query),title:'TripAdvisor: '+query,snippet:'Reviews, recommendations, and travel guides for '+query});
    sources.push({url:'https://www.lonelyplanet.com/search?q='+encodeURIComponent(query),title:'Lonely Planet: '+query,snippet:'Travel guides, tips, and inspiration for visiting '+query});
    sources.push({url:'https://www.nationalgeographic.com/search?q='+encodeURIComponent(query),title:'National Geographic Travel: '+query,snippet:'Travel photography and destination guides for '+query});
    sources.push({url:'https://www.travel.state.gov/content/travel/en/international-travel.html',title:'US Travel Info: '+query,snippet:'Official US government travel information and advisories.'});
  }

  // Sports
  else if(q.match(/\b(sport|football|soccer|basketball|baseball|tennis|golf|swimming|running|cycling|nba|nfl|mlb|nhl|fifa|olympics|athlete|player|team|game|match|tournament|championship|league|score|stadium)s?\b/)) {
    sources.push({url:'https://www.espn.com/search/_/q/'+encodeURIComponent(query),title:'ESPN: '+query,snippet:'Sports news, scores, and analysis about '+query+' from ESPN.'});
    sources.push({url:'https://sports.yahoo.com/search/index.html?p='+encodeURIComponent(query),title:'Yahoo Sports: '+query,snippet:'Sports news and coverage of '+query});
    sources.push({url:'https://bleacherreport.com/search?q='+encodeURIComponent(query),title:'Bleacher Report: '+query,snippet:'Sports news and fan coverage of '+query});
  }

  // Default — general reference sources for any topic
  if(sources.length === 0) {
    sources.push({url:'https://www.britannica.com/search?query='+encodeURIComponent(query),title:'Britannica: '+query,snippet:'Encyclopedia Britannica — expert-written article about '+query+' with verified facts.'});
    sources.push({url:'https://www.nationalgeographic.com/search?q='+encodeURIComponent(query),title:'National Geographic: '+query,snippet:'Photography, science, and culture coverage of '+query});
    sources.push({url:'https://www.bbc.com/search?q='+encodeURIComponent(query),title:'BBC: '+query,snippet:'BBC news, analysis, and reference articles about '+query});
    sources.push({url:'https://www.theguardian.com/search?q='+encodeURIComponent(query),title:'The Guardian: '+query,snippet:'In-depth journalism and commentary on '+query+' from The Guardian.'});
  }

  return sources;
}

// ── IMAGES: photos that actually match what you searched ──────────────────────
async function fetchJson(url,ms){
  const r=await fetch(url,{signal:AbortSignal.timeout(ms||6000),headers:{'Accept':'application/json'}});
  if(!r.ok)throw new Error('HTTP '+r.status);
  return r.json();
}
function stripHtml(s){return String(s||'').replace(/<[^>]+>/g,' ').replace(/&[a-z#0-9]+;/gi,' ').replace(/\s+/g,' ').trim();}
function cleanFileTitle(t){return String(t||'').replace(/^File:/i,'').replace(/\.[a-z0-9]{3,4}$/i,'').replace(/_/g,' ').trim();}

// Keeps explicit photos out of Safe and Kids results (Filter Off shows everything).
const IMG_BLOCK_SAFE=/\b(nude|nudity|naked|topless|nsfw|porn\w*|erotic\w*|genitals?|penis|vagina|nipples?|bdsm|fetish\w*)\b/i;
const IMG_BLOCK_KIDS=/\b(sexual|bikini|lingerie|gore|corpse|autopsy|massacre|execution|torture|beheading|bloody)\b/i;
function imageIsSafe(text,mode){
  if(mode==='off')return true;
  if(IMG_BLOCK_SAFE.test(text))return false;
  if(mode==='kids'&&IMG_BLOCK_KIDS.test(text))return false;
  return true;
}

// ── relevance: a photo is shown only if it is really about the search ──
const IMG_STOP=new Set(['the','a','an','of','in','on','for','and','to','with','at','by','from','photo','photos','picture','pictures','image','images','pic','pics']);
function stemWord(w){
  if(w.length>4&&/ies$/.test(w))return w.slice(0,-3)+'y';
  if(w.length>4&&/(ches|shes|xes|sses|zes)$/.test(w))return w.slice(0,-2);
  if(w.length>3&&/s$/.test(w)&&!/ss$/.test(w))return w.slice(0,-1);
  return w;
}
function imgTerms(text){
  return String(text||'').toLowerCase().split(/[^a-z0-9]+/).filter(w=>w&&!IMG_STOP.has(w)).map(stemWord);
}
function queryTerms(query){
  if(!/^[\x00-\x7f]*$/.test(query))return [];       // non-English search: trust the source's own ranking
  return [...new Set(imgTerms(query))];
}
// 0 = not about the search. Higher = better match. Title and tags count most.
function relevanceScore(item,qTerms){
  if(!qTerms.length)return 1;
  const T=imgTerms(item.title),t=new Set(T),g=new Set(imgTerms(item.tags)),d=new Set(imgTerms(item.desc));
  let title=0,tag=0,desc=0,found=0;
  for(const q of qTerms){
    const inT=t.has(q),inG=g.has(q),inD=d.has(q);
    if(inT)title++;else if(inG)tag++;else if(inD)desc++;
    if(inT||inG||inD)found++;
  }
  if(found<qTerms.length)return 0;                        // every word you typed must appear
  if(title+tag<Math.ceil(qTerms.length/2))return 0;       // ...and the title/tags must back it up
  let s=3*title+2*tag+desc;
  if(qTerms.length>1&&T.join(' ').includes(qTerms.join(' ')))s+=4;   // exact phrase in the title
  return s;
}
const byScore=(a,b)=>b.score-a.score;

// 1) DuckDuckGo image search — a real image search, so it matches what you typed best.
async function ddgImages(query,mode){
  const page=await fetch('https://duckduckgo.com/?q='+encodeURIComponent(query)+'&iax=images&ia=images',{signal:AbortSignal.timeout(5000)});
  const m=(await page.text()).match(/vqd=["']?([\d-]+)["']?/);
  if(!m)throw new Error('no vqd token');
  const d=await fetchJson('https://duckduckgo.com/i.js?l=us-en&o=json&q='+encodeURIComponent(query)
    +'&vqd='+encodeURIComponent(m[1])+'&f=,,,,,&p='+(mode==='off'?'-1':'1'),6000);   // p=1 -> SafeSearch on
  return (d.results||[]).filter(r=>r.thumbnail&&imageIsSafe(r.title||'',mode))
    .map(r=>({url:r.image||r.thumbnail,thumb:r.thumbnail,title:stripHtml(r.title)||query,source:r.url||r.image,credit:getDomain(r.url||'')||'Web'}));
}

// 2) Free photo libraries — filtered so only photos that are really about your search get through.
async function commonsImages(query,mode,terms){
  const d=await fetchJson('https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=40'
    +'&gsrsearch='+encodeURIComponent(query+' filetype:bitmap')
    +'&prop=imageinfo&iiprop=url|mime|extmetadata&iiurlwidth=420'
    +'&iiextmetadatafilter=ImageDescription|Artist|LicenseShortName|Categories');
  const pages=Object.values((d.query&&d.query.pages)||{}).sort((a,b)=>(a.index||0)-(b.index||0));
  const out=[];
  for(const p of pages){
    const ii=p.imageinfo&&p.imageinfo[0];
    if(!ii||!/^image\/(jpeg|png|webp|gif)$/.test(ii.mime||''))continue;
    const md=ii.extmetadata||{};
    const title=cleanFileTitle(p.title);
    const desc=stripHtml(md.ImageDescription&&md.ImageDescription.value);
    const cats=String((md.Categories&&md.Categories.value)||'').replace(/\|/g,' ');
    if(!imageIsSafe(title+' '+desc+' '+cats,mode))continue;
    const score=relevanceScore({title,tags:cats,desc},terms);
    if(!score)continue;
    const artist=stripHtml(md.Artist&&md.Artist.value).slice(0,40);
    const lic=stripHtml(md.LicenseShortName&&md.LicenseShortName.value);
    out.push({score,item:{url:ii.url,thumb:ii.thumburl||ii.url,title,source:ii.descriptionurl||ii.url,
      credit:['Wikimedia Commons',artist,lic].filter(Boolean).join(' · ')}});
  }
  return out.sort(byScore).map(o=>o.item);
}

async function openverseImages(query,mode,terms){
  const wantsArt=/\b(drawing|painting|illustration|cartoon|clipart|logo|icon|art|sketch|poster|vector)\b/i.test(query);
  const d=await fetchJson('https://api.openverse.org/v1/images/?q='+encodeURIComponent(query)
    +'&page_size=20&mature=false'+(wantsArt?'':'&category=photograph'));   // 20 = the most anonymous requests may ask for
  const out=[];
  for(const r of d.results||[]){
    if(!(r.thumbnail||r.url))continue;
    const title=r.title||'',tags=(r.tags||[]).map(t=>t.name).join(' ');
    if(!imageIsSafe(title+' '+tags,mode))continue;
    const score=relevanceScore({title,tags,desc:''},terms);
    if(!score)continue;
    out.push({score,item:{url:r.url,thumb:r.thumbnail||r.url,title:title||query,source:r.foreign_landing_url||r.url,
      credit:[r.source||r.provider,r.license?('CC '+String(r.license).toUpperCase()+(r.license_version?' '+r.license_version:'')):''].filter(Boolean).join(' · ')}});
  }
  return out.sort(byScore).map(o=>o.item);
}

function ddgImageOnTopic(x,terms){
  if(!terms.length)return true;
  const have=new Set(imgTerms((x.title||'')+' '+String(x.source||'').replace(/^https?:\/\/(www\.)?/,'').replace(/[/_.-]+/g,' ')));
  const n=terms.filter(t=>have.has(t)).length;
  return n>=Math.ceil(terms.length*0.6);
}
async function searchImages(query){
  const prof=await getProfile();
  const mode=prof.privacyMode||'adult';
  const terms=queryTerms(query);
  // All three are asked at the same time so photos show up quickly.
  const settled=await Promise.allSettled([ddgImages(query,mode),openverseImages(query,mode,terms),commonsImages(query,mode,terms),wikiAnswer(query)]);
  let [dd,ov,cm,lead]=settled.map(r=>r.status==='fulfilled'?r.value:[]);
  // DuckDuckGo results must visibly be about the search (title or page address mentions it).
  dd=(dd||[]).filter(x=>ddgImageOnTopic(x,terms));
  const merged=[],seen=new Set();
  const add=x=>{if(x&&x.thumb&&!seen.has(x.thumb)&&!seen.has(x.url)){seen.add(x.thumb);seen.add(x.url);merged.push(x);}};
  if(lead&&lead.image&&lead.image.thumb)add({url:lead.image.url,thumb:lead.image.thumb,title:lead.title,source:lead.url,credit:'Wikipedia'});
  dd.forEach(add);                                           // best matches first
  if(merged.length<8){for(let i=0;i<Math.max(ov.length,cm.length);i++){add(ov[i]);add(cm[i]);}}
  return{images:merged.slice(0,24),failed:settled.slice(0,3).every(r=>r.status==='rejected'),
    related:[query+' photos',query+' pictures',query+' wallpaper']};
}

async function searchNews(query){
  const enc = encodeURIComponent(query);

  // Try multiple RSS feeds — background service worker can fetch these cross-origin
  const feedsToTry = [
    // Google News RSS — the most relevant, parses into real URLs via description
    { url: 'https://news.google.com/rss/search?q=' + enc + '&hl=en-US&gl=US&ceid=US:en', parser: parseGoogleNewsRSS },
    // BBC RSS search
    { url: 'https://feeds.bbci.co.uk/news/rss.xml?q=' + enc, parser: parseStandardRSS },
  ];

  for (const feed of feedsToTry) {
    try {
      const res = await fetch(feed.url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) continue;
      const text = await res.text();
      const articles = feed.parser(text, query);
      if (articles.length >= 1) {
        articles.push({
          url: 'https://news.google.com/search?q=' + enc + '&hl=en-US',
          title: 'More news about ' + query + ' →',
          snippet: 'See all current articles from hundreds of publishers.',
          source: 'Google News', date: 'Live',
        });
        return { articles: articles.slice(0, 8), related: [query + ' today', query + ' latest', query + ' '+new Date().getFullYear()] };
      }
    } catch(e) { continue; }
  }

  // Fallback with direct search links
  return {
    articles: [
      { url: 'https://news.google.com/search?q=' + enc + '&hl=en-US', title: 'Google News: ' + query, snippet: 'Search Google News for the latest articles about ' + query + ' from hundreds of publishers worldwide.', source: 'Google News', date: 'Live' },
      { url: 'https://apnews.com/search?q=' + enc, title: 'AP News: ' + query, snippet: 'Breaking news and in-depth reporting about ' + query + ' from the Associated Press.', source: 'AP News', date: 'Live' },
      { url: 'https://www.reuters.com/search/news?blob=' + enc, title: 'Reuters: ' + query, snippet: 'Business, financial, national and international news about ' + query + ' from Reuters.', source: 'Reuters', date: 'Live' },
      { url: 'https://www.bbc.co.uk/search?q=' + enc, title: 'BBC News: ' + query, snippet: 'BBC coverage, analysis and breaking news about ' + query, source: 'BBC News', date: 'Live' },
    ],
    related: [query + ' today', query + ' latest'],
  };
}

// ── RSS reading without the DOM (a Chrome extension's background script has none) ──
function xmlText(s){
  s=String(s||'');
  const cd=s.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  if(cd)return cd[1];
  return s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'")
    .replace(/&#x([0-9a-f]+);/gi,(m,h)=>String.fromCodePoint(parseInt(h,16))).replace(/&#(\d+);/g,(m,n)=>String.fromCodePoint(+n)).replace(/&amp;/g,'&');
}
function rssField(block,tag){
  const m=block.match(new RegExp('<'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+tag+'>','i'));
  return m?xmlText(m[1]).trim():'';
}
function rssAttr(block,tag,attr){
  const m=block.match(new RegExp('<'+tag+'\\s[^>]*'+attr+'="([^"]*)"','i'));
  return m?xmlText(m[1]):'';
}
function parseRssItems(xml){
  const out=[];
  for(const m of String(xml||'').matchAll(/<item[\s>][\s\S]*?<\/item>/gi)){
    const b=m[0];
    out.push({title:rssField(b,'title'),link:rssField(b,'link')||rssField(b,'guid'),description:rssField(b,'description'),
      pubDate:rssField(b,'pubDate'),source:rssField(b,'source'),sourceUrl:rssAttr(b,'source','url')});
  }
  return out;
}
// Google News appends " - Publisher" to every headline
function stripSourceSuffix(title,source){
  const t=String(title||'').trim();
  if(source&&t.toLowerCase().endsWith(' - '+source.toLowerCase()))return t.slice(0,-(source.length+3)).trim();
  const m=t.match(/^(.*\S)\s+-\s+[^-]{2,40}$/);
  return (m?m[1]:t).trim();
}
function shortenLabel(s,max){
  s=String(s||'').trim();if(s.length<=max)return s;
  const cut=s.slice(0,max-1),sp=cut.lastIndexOf(' ');
  return (sp>max*0.5?cut.slice(0,sp):cut).replace(/[\s,;:–-]+$/,'')+'…';
}

function parseGoogleNewsRSS(text, query) {
  const articles = [];
  for (const it of parseRssItems(text)) {
    if (articles.length >= 7) break;
    const title = stripSourceSuffix(it.title, it.source);
    if (!title || title.length < 8 || !it.link) continue;
    const source = it.source || getDomain(it.sourceUrl) || getDomain(it.link) || 'News';
    let snippet = stripHtml(it.description);
    if (snippet.toLowerCase().startsWith(title.toLowerCase().slice(0, 25))) snippet = '';   // Google just repeats the headline
    articles.push({ url: it.link, title, snippet, source, date: formatNewsDate(it.pubDate) });
  }
  return articles;
}

function parseStandardRSS(text, query) {
  const qWords = String(query).toLowerCase().split(' ').filter(w => w.length > 3);
  const articles = [];
  for (const it of parseRssItems(text)) {
    if (articles.length >= 7) break;
    const desc = stripHtml(it.description);
    if (!it.title || !it.link || it.link.length < 10) continue;
    const hay = (it.title + ' ' + desc).toLowerCase();
    if (qWords.length && !qWords.some(w => hay.includes(w))) continue;   // only stories that mention your search
    articles.push({ url: it.link, title: it.title, snippet: desc.slice(0, 200), source: getDomain(it.link), date: formatNewsDate(it.pubDate) });
  }
  return articles;
}

function formatNewsDate(dateStr) {
  if (!dateStr) return 'Recent';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return 'Recent';
    const now = new Date();
    const diff = Math.floor((now - d) / 864e5);
    if (diff === 0) {
      const hrs = Math.floor((now - d) / 36e5);
      return hrs < 1 ? 'Just now' : hrs + 'h ago';
    }
    if (diff === 1) return 'Yesterday';
    if (diff < 7) return diff + 'd ago';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch(e) { return 'Recent'; }
}


// ── "Try searching": topics from the news right now ──────────────────────────
const TREND_TTL=2*60*60*1000, TREND_STALE=24*60*60*1000;     // refresh every 2h; reuse old topics up to a day if offline
const TREND_BLOCK=/\b(porn\w*|xxx|xvideos|xnxx|xhamster|onlyfans|chaturbate|redtube|youporn|brazzers|hentai|erotic\w*|nude|nudity|naked|sex|sexual|escorts?|fetish\w*|bdsm)\b/i;
const WIKI_META=/^(Main_Page|Special:|Wikipedia:|Portal:|Help:|File:|Category:|Template:|Talk:|User:|Deaths_in_|List_of_|Lists_of_|-$)/i;
function localDayKey(){const d=new Date();return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();}
async function fetchText(url,ms){
  const r=await fetch(url,{signal:AbortSignal.timeout(ms||6000)});
  if(!r.ok)throw new Error('HTTP '+r.status);
  return r.text();
}
// Top stories on Google News -> opens the News tab for that story
async function googleHeadlines(){
  const out=[];
  for(const it of parseRssItems(await fetchText('https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en'))){
    const title=stripSourceSuffix(it.title,it.source);
    if(title.length>=12)out.push({label:shortenLabel(title,46),query:title,mode:'news'});
  }
  return out;
}
// Wikipedia's "In the news" box + its most-read articles today
async function wikiTrending(){
  const p2=n=>String(n).padStart(2,'0');
  const day=async off=>{const d=new Date(Date.now()-off*864e5);
    return fetchJson('https://en.wikipedia.org/api/rest_v1/feed/featured/'+d.getUTCFullYear()+'/'+p2(d.getUTCMonth()+1)+'/'+p2(d.getUTCDate()),6000);};
  let f;try{f=await day(0);}catch(e){f=await day(1);}
  const news=[];
  for(const s of f.news||[]){const l=(s.links||[]).find(x=>x&&x.normalizedtitle);if(l)news.push({label:l.normalizedtitle,query:l.normalizedtitle,mode:'web'});}
  const read=((f.mostread&&f.mostread.articles)||[]).filter(a=>a&&a.normalizedtitle&&a.description&&!WIKI_META.test(String(a.title||'')))
    .map(a=>({label:a.normalizedtitle,query:a.normalizedtitle,mode:'web'}));
  return [...news.slice(0,2),...read.slice(0,2)];
}
async function getTrending(){
  const prof=await getProfile();
  if((prof.privacyMode||'adult')==='kids')return{topics:[],reason:'kids'};      // Kids mode never shows live news topics
  const day=localDayKey();
  const c=(await new Promise(r=>chrome.storage.local.get({trendingCache:null},r))).trendingCache;
  if(c&&c.day===day&&Date.now()-c.t<TREND_TTL)return{topics:c.topics,cached:true};
  const [gn,wk]=(await Promise.allSettled([googleHeadlines(),wikiTrending()])).map(r=>r.status==='fulfilled'?r.value:[]);
  const merged=[],seen=new Set();
  const add=x=>{if(merged.length>=6||!x||!x.query)return;const k=x.query.toLowerCase();if(seen.has(k)||TREND_BLOCK.test(x.query))return;seen.add(k);merged.push(x);};
  for(let i=0;i<Math.max(gn.length,wk.length)&&merged.length<6;i++){add(gn[i]);add(wk[i]);}
  if(merged.length){await new Promise(r=>chrome.storage.local.set({trendingCache:{t:Date.now(),day,topics:merged}},r));return{topics:merged};}
  if(c&&Date.now()-c.t<TREND_STALE)return{topics:c.topics,stale:true};
  return{topics:[]};
}


async function searchShopping(query){
  const enc = encodeURIComponent(query);

  // Fetch eBay finding API via their open search (no key needed)
  // and build product cards from real eBay listings
  const products = [];

  try {
    // eBay RSS feed for search results — returns real listing URLs
    const ebayRSS = 'https://www.ebay.com/sch/i.html?_nkw=' + enc + '&_rss=1';
    const res = await fetch(ebayRSS, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const text = await res.text();
      for (const it of parseRssItems(text).slice(0, 8)) {
        const title = it.title.trim(), url = it.link.trim();
        const desc = stripHtml(it.description);
        const priceMatch = desc.match(/\$[\d,]+\.?\d*/);
        const imgMatch = it.description.match(/src="([^"]+)"/);
        if (title && url) products.push({ title, url, price: priceMatch ? priceMatch[0] : '', image: imgMatch ? imgMatch[1] : '', store: 'eBay', snippet: desc.slice(0, 120) });
      }
    }
  } catch(e) {}

  // Always include shopping links to major stores
  const storeLinks = [
    { title: query + ' on eBay', url: 'https://www.ebay.com/sch/i.html?_nkw=' + enc, store: 'eBay', price: '', image: '', snippet: 'Search eBay for ' + query + ' — new and used listings from sellers worldwide.' },
    { title: query + ' on Google Shopping', url: 'https://www.google.com/search?tbm=shop&q=' + enc, store: 'Google Shopping', price: '', image: '', snippet: 'Compare prices for ' + query + ' across hundreds of stores on Google Shopping.' },
    { title: query + ' on Amazon', url: 'https://www.amazon.com/s?k=' + enc, store: 'Amazon', price: '', image: '', snippet: 'Find ' + query + ' on Amazon — millions of products with fast shipping.' },
    { title: query + ' on Walmart', url: 'https://www.walmart.com/search?q=' + enc, store: 'Walmart', price: '', image: '', snippet: 'Shop for ' + query + ' at Walmart — everyday low prices.' },
  ];

  // If we got eBay listings, show them first then store links
  if (products.length > 0) {
    return { products: products.slice(0, 6), storeLinks, related: [query + ' deals', query + ' price', 'best ' + query] };
  }

  // No listings — just return store links
  return { products: [], storeLinks, related: [query + ' deals', query + ' price', 'best ' + query] };
}

// Live security list updater (downloads lists as data; no re-install needed)
importScripts('verity/updater.js');
