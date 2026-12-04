'use strict';
(function(){
let vtabs=[],activeId=0,tabCtr=0,curQuery='',curMode='web';
let navStacks={},navPos={},privPending='adult';
let activeProfile={id:'default',name:'Default',privacyMode:'adult'};
let bgPage=0,curBg=null,sbMode='history',suggTimer=null;

function esc(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function getDomain(u){try{return new URL(u).hostname.replace(/^www\./,'');}catch{return u;}}
function $(id){return document.getElementById(id);}
function safeUrl(u){try{const x=new URL(u);return(x.protocol==='https:'||x.protocol==='http:')?x.href:'#';}catch{return '#';}}
function openUrl(u){const s=safeUrl(u);if(s!=='#')window.open(s,'_blank','noopener,noreferrer');}
let tabLayout='horizontal',menuTabId=null;
function msg(data){return new Promise((resolve,reject)=>{try{chrome.runtime.sendMessage(data,r=>{if(chrome.runtime.lastError)reject(new Error(chrome.runtime.lastError.message));else resolve(r);});}catch(e){reject(e);}});}

async function init(){
  try{chrome.storage.sync.get({tabLayout:'horizontal'},d=>applyLayout(d.tabLayout==='vertical'?'vertical':'horizontal',false));}catch(e){}
  try{await msg({type:'PING'});}catch(e){setTimeout(init,600);return;}
  try{const p=await msg({type:'GET_PROFILE'});activeProfile=p;updatePrivBadge(p.privacyMode||'adult');applyKidsMode(p.privacyMode==='kids');refreshTopAvatar();}catch(e){}
  try{chrome.storage.sync.get({selectedBg:null},d=>{if(d.selectedBg){curBg=d.selectedBg;applyBg(d.selectedBg);}});}catch(e){}
  const urlParams=new URLSearchParams(window.location.search);
  const pendingQ=urlParams.get('q');
  if(pendingQ&&pendingQ.trim()){createVTab('search',pendingQ.trim());runSearch(pendingQ.trim(),'web',true);}
  else createVTab('home');
  loadSuggestions();
  loadBgBatch();
}

function createVTab(type,query){const id=++tabCtr;vtabs.push({id,type:type||'home',query:query||'',title:query||'New Tab',resultMode:'web'});navStacks[id]=[];navPos[id]=-1;switchVTab(id);return id;}
function switchVTab(id){activeId=id;const t=vtabs.find(t=>t.id===id);if(!t)return;renderTabstrip();if(t.type==='home')showHome();else runSearch(t.query,t.resultMode||'web',false);}
function closeVTab(id){const idx=vtabs.findIndex(t=>t.id===id);if(idx<0)return;vtabs.splice(idx,1);delete navStacks[id];delete navPos[id];if(!vtabs.length){createVTab('home');return;}if(activeId===id)switchVTab(vtabs[Math.min(idx,vtabs.length-1)].id);else renderTabstrip();}
function renderTabstrip(){
  const tc=$('tabs-count');if(tc)tc.textContent=vtabs.length;
  [[$('tabs-list'),'vtab'],[$('vtabs-list'),'vitem']].forEach(([list,cls])=>{
    list.innerHTML='';
    vtabs.forEach(t=>{
      const el=document.createElement('div');
      el.className=cls+(t.id===activeId?' active':'');
      const title=document.createElement('span');title.className='vtab-title';title.textContent=t.title;
      const x=document.createElement('span');x.className='vtab-x';x.textContent='\u2715';x.title='Close tab';
      x.addEventListener('click',e=>{e.stopPropagation();closeVTab(t.id);});
      el.appendChild(title);el.appendChild(x);
      el.addEventListener('click',()=>{switchVTab(t.id);setDrawer(false);});
      el.addEventListener('auxclick',e=>{if(e.button===1){e.preventDefault();closeVTab(t.id);}});
      el.addEventListener('contextmenu',e=>{e.preventDefault();openTabMenu(e.clientX,e.clientY,t.id);});
      list.appendChild(el);
    });
  });
}
function setDrawer(open){document.documentElement.classList.toggle('drawer-open',!!open&&document.documentElement.classList.contains('mobile'));}
function closeOtherTabs(id){
  const keep=vtabs.find(t=>t.id===id);if(!keep)return;
  Object.keys(navStacks).forEach(k=>{if(+k!==id){delete navStacks[k];delete navPos[k];}});
  vtabs=[keep];switchVTab(id);
}
function applyLayout(layout,persist){
  tabLayout=layout==='vertical'?'vertical':'horizontal';
  document.body.classList.toggle('vertical',tabLayout==='vertical');
  if(persist){try{chrome.storage.sync.set({tabLayout});}catch(e){}}
}
function openTabMenu(x,y,id){
  menuTabId=id;const m=$('tab-menu');m.style.display='block';
  m.style.left=Math.max(4,Math.min(x,window.innerWidth-200))+'px';
  m.style.top=Math.max(4,Math.min(y,window.innerHeight-140))+'px';
  m.querySelector('[data-action="layout"]').textContent=tabLayout==='vertical'?'Switch to horizontal tabs':'Switch to vertical tabs';
}
function closeTabMenu(){$('tab-menu').style.display='none';}

function pushNav(q,m){const stk=navStacks[activeId]||[];const pos=navPos[activeId]??-1;navStacks[activeId]=stk.slice(0,pos+1);navStacks[activeId].push({q,m});navPos[activeId]=navStacks[activeId].length-1;updateNavBtns();}
function navBack(){if((navPos[activeId]??0)<=0){showHome();return;}navPos[activeId]--;const e=navStacks[activeId][navPos[activeId]];if(e)runSearch(e.q,e.m,false);updateNavBtns();}
function navFwd(){const stk=navStacks[activeId]||[];const pos=navPos[activeId]??0;if(pos>=stk.length-1)return;navPos[activeId]++;const e=stk[navPos[activeId]];if(e)runSearch(e.q,e.m,false);updateNavBtns();}
function updateNavBtns(){$('res-back').disabled=(navPos[activeId]??0)<=0;$('res-fwd').disabled=(navPos[activeId]??0)>=(navStacks[activeId]||[]).length-1;}

async function doSearch(query,mode){
  query=(query||'').trim();if(!query)return;hideSugg();
  const isUrl=/^https?:\/\//i.test(query)||/^[a-zA-Z0-9-]+\.[a-zA-Z]{2,}(\/|$)/.test(query);
  if(isUrl){openUrl(query.startsWith('http')?query:'https://'+query);return;}
  try{const chk=await msg({type:'CHECK_URL',url:'https://s.verity/?q='+encodeURIComponent(query)});if(chk&&chk.blocked){showResultsPage();resetResults();$('blocked-bar').style.display='block';$('blocked-msg').textContent=chk.reason;setStatus('');return;}}catch(e){}
  curQuery=query;curMode=['news','images','shopping','stocks'].includes(mode)?mode:(/^(stocks?|stock market|the market|markets?|share prices?)$|\b(stock|stocks|share price)\b/i.test(query)?'stocks':'web');runSearch(query,curMode,true);
}

async function runSearch(q,mode,push){
  curQuery=q;curMode=mode;showResultsPage();resetResults();setRtabs(mode);$('res-omni').value=q;
  const t=vtabs.find(t=>t.id===activeId);if(t){t.type='search';t.query=q;t.title=q;t.resultMode=mode;}
  renderTabstrip();if(push)pushNav(q,mode);updateNavBtns();$('bkmk-btn').classList.remove('saved');setStatus('Searching…',true);
  try{
    const data=await msg({type:'SEARCH',query:q,mode});
    if(!data)throw new Error('No response');if(data.error)throw new Error(data.error);
    setStatus('Results for <strong>'+esc(q)+'</strong>');
    if(mode==='web'){renderAnswer(data.answer_html||'');renderSources(data.sources||[]);renderRelated(data.related||[]);}
    if(mode==='images'){renderImages(data);renderRelated(data.related||[]);}
    if(mode==='shopping'){renderShopping(data);renderRelated(data.related||[]);}
    if(mode==='stocks'){renderStocks(data);}
    if(mode==='news'){renderNews(data.articles||[]);renderRelated(data.related||[]);}
  }catch(e){setStatus('');$('answer-card').style.display='block';$('answer-text').innerHTML='<p style="color:#dc2626">Error: '+esc(e.message)+'</p>';}
}

function showHome(){$('home-page').classList.add('active');$('results-page').classList.remove('active');const t=vtabs.find(t=>t.id===activeId);if(t){t.type='home';t.title='New Tab';}renderTabstrip();$('omni').value='';$('omni').focus();}
function showResultsPage(){$('home-page').classList.remove('active');$('results-page').classList.add('active');}
function setRtabs(mode){document.querySelectorAll('.rtab').forEach(el=>el.classList.toggle('active',el.dataset.mode===mode));}
function setStatus(h,loading){$('status').innerHTML=loading?'<span class="spinner"></span><span>'+h+'</span>':'<span>'+h+'</span>';}
function resetResults(){['answer-card','sources-wrap','related-wrap','images-wrap','news-wrap','shopping-wrap','stocks-wrap','blocked-bar'].forEach(id=>{$(id).style.display='none';});['sources-grid','related-list','answer-text','images-grid','news-list','shopping-grid','store-links'].forEach(id=>{$(id).innerHTML='';});setStatus('');}

function renderAnswer(html){if(!html)return;$('answer-card').style.display='block';$('answer-text').innerHTML=html;}
function renderSources(items){if(!items.length)return;$('sources-wrap').style.display='block';items.slice(0,8).forEach(s=>{const dom=getDomain(s.url||'');const a=document.createElement('a');a.className='src-card';a.href=safeUrl(s.url);a.target='_blank';a.rel='noopener noreferrer';
const domDiv=document.createElement('div');domDiv.className='src-domain';
const fav=document.createElement('img');fav.src='https://www.google.com/s2/favicons?domain='+dom+'&sz=32';fav.alt='';fav.addEventListener('error',function(){this.style.display='none';});
domDiv.appendChild(fav);domDiv.appendChild(document.createTextNode(dom));
const titleDiv=document.createElement('div');titleDiv.className='src-title';titleDiv.textContent=s.title||dom;
a.appendChild(domDiv);a.appendChild(titleDiv);
if(s.snippet){const snipDiv=document.createElement('div');snipDiv.className='src-snip';snipDiv.textContent=s.snippet;a.appendChild(snipDiv);}
$('sources-grid').appendChild(a);});}
function renderImages(data){
  $('images-wrap').style.display='block';
  const grid=$('images-grid');
  grid.innerHTML='';
  const oldNote=document.getElementById('img-note');if(oldNote)oldNote.remove();
  const imgs=Array.isArray(data)?data:(data&&data.images?data.images:[]);
  if(!imgs.length){
    const box=document.createElement('div');
    box.style.cssText='grid-column:1/-1;text-align:center;padding:2rem 1rem;color:var(--tx3);font-size:14px';
    const p=document.createElement('p');p.textContent=(data&&data.failed)?'Couldn\u2019t load images right now. Check your connection and try again.':'No photos found that match \u201c'+curQuery+'\u201d. Try different or more general words.';
    const b=document.createElement('button');b.className='mbtn';b.style.marginTop='12px';b.textContent='Try again';
    b.addEventListener('click',()=>{if(curQuery)runSearch(curQuery,'images',false);});
    box.appendChild(p);box.appendChild(b);grid.appendChild(box);return;
  }
  imgs.forEach((img,i)=>{
    const d=document.createElement('div');d.className='img-card';d.style.background='#e8e8e8';
    const im=document.createElement('img');
    im.loading=i<8?'eager':'lazy';im.alt=img.title||'';im.referrerPolicy='no-referrer';
    im.src=safeUrl(img.thumb||img.url);
    im.addEventListener('error',function(){d.remove();});
    const overlay=document.createElement('div');overlay.className='img-overlay';
    overlay.textContent=(img.title||'').slice(0,80);
    if(img.credit){overlay.appendChild(document.createElement('br'));const sm=document.createElement('small');sm.textContent=img.credit.slice(0,70);overlay.appendChild(sm);}
    d.appendChild(im);d.appendChild(overlay);d.title=img.title||'';
    d.addEventListener('click',()=>openUrl(img.source||img.url));
    grid.appendChild(d);
  });
  const note=document.createElement('p');note.id='img-note';
  note.style.cssText='font-size:11px;color:var(--tx3);margin-top:12px';
  note.textContent='Photos from Wikimedia Commons and Openverse. Click a photo to see its source and license.';
  $('images-wrap').appendChild(note);
}
function renderNews(articles){
  $('news-wrap').style.display='block';
  const list=$('news-list');
  if(!articles.length){list.innerHTML='<p class="empty-msg">No news found.</p>';return;}
  list.innerHTML='';
  articles.forEach(a=>{
    const el=document.createElement('a');
    el.className='news-item';
    el.href=safeUrl(a.url);
    el.target='_blank';
    el.rel='noopener noreferrer';
    // Meta row: source + date
    const meta=document.createElement('div');meta.className='news-meta';
    if(a.source){const src=document.createElement('strong');src.textContent=a.source;meta.appendChild(src);}
    if(a.date){const dt=document.createElement('span');dt.textContent=' · '+a.date;meta.appendChild(dt);}
    // Title
    const title=document.createElement('div');title.className='news-title';title.textContent=a.title||'';
    // Snippet
    el.appendChild(meta);el.appendChild(title);
    if(a.snippet&&a.snippet.length>10){const snip=document.createElement('div');snip.className='news-snip';snip.textContent=a.snippet;el.appendChild(snip);}
    list.appendChild(el);
  });
}
const STORE_DOMAINS={'eBay':'ebay.com','Google Shopping':'shopping.google.com','Amazon':'amazon.com','Walmart':'walmart.com'};
function letterBadge(name,px){
  const s=document.createElement('span');s.className='store-letter';
  s.textContent=String(name||'?').charAt(0).toUpperCase();
  s.style.width=px+'px';s.style.height=px+'px';s.style.lineHeight=px+'px';return s;
}
// Each store's own logo, fetched live. If one source can't supply it, the next is tried.
function storeLogo(store,px){
  const domain=STORE_DOMAINS[store];
  if(!domain)return letterBadge(store,px);
  const root=domain.replace(/^shopping\./,'');
  const chain=['https://www.google.com/s2/favicons?domain='+domain+'&sz=128','https://icons.duckduckgo.com/ip3/'+root+'.ico','https://'+root+'/favicon.ico'];
  const img=document.createElement('img');
  img.className='store-logo';img.alt=store+' logo';img.width=px;img.height=px;img.referrerPolicy='no-referrer';
  let n=0;img.src=chain[0];
  img.addEventListener('error',()=>{n++;if(n<chain.length)img.src=chain[n];else img.replaceWith(letterBadge(store,px));});
  return img;
}
function renderShopping(data){
  $('shopping-wrap').style.display='block';
  const grid=$('shopping-grid'),links=$('store-links');
  grid.innerHTML='';links.innerHTML='';
  const stores=data.storeLinks||[];
  stores.forEach(s=>{
    const a=document.createElement('a');a.className='store-link';
    a.href=safeUrl(s.url);a.target='_blank';a.rel='noopener noreferrer';
    a.appendChild(storeLogo(s.store,20));
    const nm=document.createElement('span');nm.className='store-name';nm.textContent=s.store;a.appendChild(nm);
    links.appendChild(a);
  });
  const products=data.products||[];
  if(!products.length){
    stores.forEach(s=>{
      const card=document.createElement('a');card.className='shop-card shop-store-card';
      card.href=safeUrl(s.url);card.target='_blank';card.rel='noopener noreferrer';
      const ic=document.createElement('div');ic.className='shop-store-icon';ic.appendChild(storeLogo(s.store,48));
      const nm=document.createElement('div');nm.className='shop-store-name';nm.textContent=s.store;
      const ds=document.createElement('div');ds.className='shop-store-desc';ds.textContent=s.snippet||'Shop now';
      const cta=document.createElement('div');cta.className='shop-cta';cta.textContent='Search \u2192';
      [ic,nm,ds,cta].forEach(x=>card.appendChild(x));
      grid.appendChild(card);
    });
    return;
  }
  products.forEach(p=>{
    const card=document.createElement('a');card.className='shop-card';
    card.href=safeUrl(p.url);card.target='_blank';card.rel='noopener noreferrer';
    const placeholder=()=>{const ph=document.createElement('div');ph.className='shop-img-placeholder';ph.appendChild(storeLogo(p.store||'eBay',56));return ph;};
    if(p.image){
      const img=document.createElement('img');img.className='shop-img';img.alt=p.title||'';img.referrerPolicy='no-referrer';
      img.src=safeUrl(p.image);img.addEventListener('error',()=>img.replaceWith(placeholder()));
      card.appendChild(img);
    }else card.appendChild(placeholder());
    const info=document.createElement('div');info.className='shop-info';
    const ti=document.createElement('div');ti.className='shop-title';ti.textContent=p.title||'';info.appendChild(ti);
    if(p.price){const pr=document.createElement('div');pr.className='shop-price';pr.textContent=p.price;info.appendChild(pr);}
    const badge=document.createElement('div');badge.className='shop-store-badge';
    badge.appendChild(storeLogo(p.store||'eBay',14));
    const bt=document.createElement('span');bt.textContent=p.store||'eBay';badge.appendChild(bt);
    info.appendChild(badge);card.appendChild(info);
    grid.appendChild(card);
  });
}
function fmtMoney(v,cur){try{return new Intl.NumberFormat(undefined,{style:'currency',currency:/^[A-Z]{3}$/.test(cur)?cur:'USD'}).format(v);}catch(e){return v.toFixed(2);}}
function sparkSvg(vals,up){
  const NS='http://www.w3.org/2000/svg';const svg=document.createElementNS(NS,'svg');svg.setAttribute('class','stk-spark');svg.setAttribute('viewBox','0 0 70 26');
  if(!vals||vals.length<2)return svg;
  const mn=Math.min(...vals),mx=Math.max(...vals),rg=(mx-mn)||1;
  const pts=vals.map((v,i)=>(i/(vals.length-1)*70).toFixed(1)+','+(24-(v-mn)/rg*22).toFixed(1)).join(' ');
  const pl=document.createElementNS(NS,'polyline');pl.setAttribute('points',pts);pl.setAttribute('fill','none');pl.setAttribute('stroke',up?'#16a34a':'#dc2626');pl.setAttribute('stroke-width','1.6');svg.appendChild(pl);return svg;
}
function stockEl(q,card){
  const a=document.createElement('a');a.className=card?'stk-card':'stk-row';a.href=safeUrl(q.url);a.target='_blank';a.rel='noopener noreferrer';
  const up=q.change>=0;const mk=(c,t)=>{const s=document.createElement('span');s.className=c;s.textContent=t;return s;};
  const chg=(up?'+':'−')+Math.abs(q.change).toFixed(2)+' ('+(up?'+':'−')+Math.abs(q.pct).toFixed(2)+'%)';
  if(card){a.appendChild(mk('stk-name',q.name));a.appendChild(mk('stk-price',q.price.toLocaleString(undefined,{maximumFractionDigits:2})));a.appendChild(mk('stk-chg '+(up?'stk-up':'stk-down'),chg));return a;}
  a.appendChild(mk('stk-sym',q.symbol));a.appendChild(mk('stk-name',q.name));a.appendChild(sparkSvg(q.spark,up));
  a.appendChild(mk('stk-price',fmtMoney(q.price,q.currency)));a.appendChild(mk('stk-chg '+(up?'stk-up':'stk-down'),chg));return a;
}
function renderStocks(d){
  $('stocks-wrap').style.display='block';
  ['stocks-indexes','stocks-featured','stocks-list'].forEach(id=>{$(id).textContent='';});
  if(!d||d.failed){const p=document.createElement('p');p.textContent='Couldn’t load live prices right now. Check your connection, or open ';const a=document.createElement('a');a.href='https://www.google.com/finance/';a.target='_blank';a.rel='noopener noreferrer';a.textContent='Google Finance';p.appendChild(a);p.appendChild(document.createTextNode('.'));$('stocks-list').appendChild(p);return;}
  $('stocks-asof').textContent='Updated '+new Date(d.asOf).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+' · prices may be delayed and are not financial advice';
  (d.indexes||[]).forEach(q=>$('stocks-indexes').appendChild(stockEl(q,true)));
  if(d.featured)$('stocks-featured').appendChild(stockEl(d.featured,false));
  else if(d.wanted){const p=document.createElement('p');p.style.margin='0 0 10px';p.textContent='No quote found for “'+d.wanted+'”.';$('stocks-featured').appendChild(p);}
  (d.stocks||[]).forEach(q=>{if(!d.featured||q.symbol!==d.featured.symbol)$('stocks-list').appendChild(stockEl(q,false));});
}

function renderRelated(qs){if(!qs||!qs.length)return;$('related-wrap').style.display='block';qs.forEach(q=>{const d=document.createElement('div');d.className='rel-item';d.innerHTML='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg><span>'+esc(q)+'</span><svg class="rel-arr" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="9 18 15 12 9 6"/></svg>';d.addEventListener('click',()=>runSearch(q,'web',true));$('related-list').appendChild(d);});}


// ── "Try searching" + today's date ──
let liveTopics=[],suggDay='';
function renderSuggestions(){
  const VS=(typeof VeritySuggest!=='undefined')?VeritySuggest:null;
  const box=$('pills'),dateEl=$('home-date');if(!box||!VS)return;
  const now=new Date(),b=VS.build(now,liveTopics);
  dateEl.textContent=b.date;suggDay=b.dayKey;
  box.innerHTML='';
  b.pills.forEach(p=>{
    const el=document.createElement('button');
    el.className='search-pill'+(p.live?' live':'');
    el.dataset.query=p.query;el.dataset.mode=p.mode||'web';
    el.textContent=p.label;if(p.hint)el.title=p.hint;
    box.appendChild(el);
  });
}
// An empty list from the background (Kids mode, offline) clears old topics instead of keeping them.
async function loadSuggestions(){
  renderSuggestions();                                   // timeless + calendar suggestions show instantly
  try{const r=await msg({type:'GET_TRENDING'});if(r&&Array.isArray(r.topics)){liveTopics=r.topics;renderSuggestions();}}catch(e){}
}
document.addEventListener('visibilitychange',()=>{     // tab left open past midnight -> new date, fresh topics
  const VS=(typeof VeritySuggest!=='undefined')?VeritySuggest:null;
  if(VS&&document.visibilityState==='visible'&&VS.dayKey(new Date())!==suggDay)loadSuggestions();
});

async function fetchSugg(q){try{const r=await msg({type:'SUGGESTIONS',query:q});showSugg(r.list||[]);}catch{hideSugg();}}
function showSugg(list){const box=$('sugg-box');if(!list.length){hideSugg();return;}box.innerHTML='';list.forEach((s,i)=>{const el=document.createElement('div');el.className='sugg-item';el.tabIndex=0;el.innerHTML='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#999" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>'+esc(s);el.addEventListener('click',()=>{hideSugg();$('omni').value=s;doSearch(s);});el.addEventListener('keydown',e=>{if(e.key==='Enter'){hideSugg();$('omni').value=s;doSearch(s);}if(e.key==='ArrowDown'&&box.children[i+1])box.children[i+1].focus();if(e.key==='ArrowUp'){if(i===0)$('omni').focus();else box.children[i-1].focus();}});box.appendChild(el);});box.style.display='block';}
function hideSugg(){$('sugg-box').style.display='none';}

function openSidebar(mode){sbMode=mode;$('sb-title').textContent=mode==='history'?'History':'Bookmarks';$('sb-search-input').value='';$('sidebar').classList.add('open');mode==='history'?loadHistory(''):loadBookmarks('');}

async function loadHistory(q){
  const body=$('sb-body');body.innerHTML='<div class="sb-empty">Loading…</div>';
  try{
    const r=await msg({type:'GET_HISTORY',q});const items=(r.items||[]).filter(i=>i.url);
    if(!items.length){body.innerHTML='<div class="sb-empty">No history yet.</div>';return;}
    body.innerHTML='';
    const topBar=document.createElement('div');topBar.style.cssText='padding:8px 14px;border-bottom:1px solid rgba(0,0,0,.08)';
    const clearBtn=document.createElement('button');clearBtn.textContent='🗑 Clear All History';clearBtn.style.cssText='width:100%;padding:7px;border:1px solid rgba(220,38,38,.25);border-radius:8px;background:transparent;color:#dc2626;cursor:pointer;font-size:12px;font-family:inherit;font-weight:500';
    clearBtn.addEventListener('click',async()=>{if(confirm('Delete all browsing history? This cannot be undone.')){await msg({type:'CLEAR_HISTORY'});loadHistory('');}});
    topBar.appendChild(clearBtn);body.appendChild(topBar);
    const today=new Date();today.setHours(0,0,0,0);const yest=new Date(today);yest.setDate(yest.getDate()-1);let lastSec='';
    items.forEach(item=>{
      const d=new Date(item.lastVisitTime);d.setHours(0,0,0,0);
      const sec=d.getTime()===today.getTime()?'Today':d.getTime()===yest.getTime()?'Yesterday':d.toLocaleDateString(undefined,{month:'short',day:'numeric'});
      if(sec!==lastSec){const s=document.createElement('div');s.className='sb-section';s.textContent=sec;body.appendChild(s);lastSec=sec;}
      const dom=getDomain(item.url);const el=document.createElement('div');el.className='sb-item';
      const hic=document.createElement('img');hic.className='sb-icon';hic.src='https://www.google.com/s2/favicons?domain='+dom+'&sz=32';hic.alt='';hic.addEventListener('error',function(){this.style.display='none';});
      const htx=document.createElement('span');htx.className='sb-text';htx.title=item.url||'';htx.textContent=item.title||dom;
      const htm=document.createElement('span');htm.className='sb-time';htm.textContent=new Date(item.lastVisitTime).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
      el.appendChild(hic);el.appendChild(htx);el.appendChild(htm);
      el.addEventListener('click',()=>openUrl(item.url));
      const del=document.createElement('button');del.className='sb-del';del.textContent='✕';del.title='Remove';
      del.addEventListener('click',async e=>{e.stopPropagation();await msg({type:'DELETE_HISTORY_ITEM',url:item.url});el.remove();});
      el.appendChild(del);body.appendChild(el);
    });
  }catch(e){body.innerHTML='<div class="sb-empty">History not available.</div>';}
}

async function loadBookmarks(q){
  const body=$('sb-body');body.innerHTML='<div class="sb-empty">Loading…</div>';
  try{
    const r=await msg({type:'GET_BOOKMARKS'});body.innerHTML='';let count=0;const ql=q.toLowerCase();
    function walk(nodes){nodes.forEach(node=>{if(node.url&&(!q||node.title?.toLowerCase().includes(ql)||node.url.toLowerCase().includes(ql))){count++;const dom=getDomain(node.url);const el=document.createElement('div');el.className='sb-item';const bic=document.createElement('img');bic.className='sb-icon';bic.src='https://www.google.com/s2/favicons?domain='+dom+'&sz=32';bic.alt='';bic.addEventListener('error',function(){this.style.display='none';});
const btx=document.createElement('span');btx.className='sb-text';btx.textContent=node.title||dom;
const bdl=document.createElement('button');bdl.className='sb-del';bdl.title='Remove';bdl.textContent='✕';
el.appendChild(bic);el.appendChild(btx);el.appendChild(bdl);el.addEventListener('click',e=>{if(!e.target.classList.contains('sb-del'))openUrl(node.url);});el.querySelector('.sb-del').addEventListener('click',async e=>{e.stopPropagation();try{await msg({type:'DEL_BOOKMARK',id:node.id});}catch(err){}loadBookmarks(q);});body.appendChild(el);}if(node.children)walk(node.children);});}
    walk(r.tree||[]);
    if(!count)body.innerHTML='<div class="sb-empty">No bookmarks yet.</div>';
    const btn=document.createElement('button');btn.className='sb-add';btn.textContent='+ Add bookmark';btn.addEventListener('click',()=>{$('bm-title').value='';$('bm-url').value='';openModal('bkmk-modal');});body.appendChild(btn);
  }catch(e){body.innerHTML='<div class="sb-empty">Bookmarks not available.</div>';}
}

function updatePrivBadge(m){$('priv-label').textContent=m==='kids'?'Kids':m==='off'?'Off':'Safe';$('priv-badge').querySelector('.pdot').style.background=m==='kids'?'#2563eb':m==='off'?'#dc2626':'#16a34a';}
function applyKidsMode(isKids){document.querySelectorAll('[data-kids-hide]').forEach(el=>{el.style.display=isKids?'none':'';});}
function selPriv(m){privPending=m;document.querySelectorAll('.pm-opt').forEach(el=>el.classList.toggle('sel',el.dataset.privMode===m));}
async function savePriv(){try{const nd={...activeProfile,privacyMode:privPending};await msg({type:'SET_PROFILE',id:activeProfile.id,data:nd});activeProfile.privacyMode=privPending;updatePrivBadge(privPending);applyKidsMode(privPending==='kids');}catch(e){}closeModal('priv-modal');}

// ── PROFILE PICTURES ─────────────────────────────────────────────────────────
// Preset emoji avatars are stored with the profile. An uploaded photo is shrunk to
// 128×128 and kept in chrome.storage.local (this device only) — never uploaded anywhere.
const AVATAR_EMOJI=['✈️','🛩️','🚀','🛫','🚁','🌍','🐯','🦊','🐼','🐶','🐱','🦉','⭐','🌈','🎮','🎸','⚽','🏀','🍕','🌻','🔥','🎨','📚','🤖'];
const lget=k=>new Promise(r=>chrome.storage.local.get(k,r));
const lset=o=>new Promise(r=>chrome.storage.local.set(o,r));
async function getPhoto(id){try{const d=await lget('avatar_'+id);const p=d['avatar_'+id];return typeof p==='string'&&/^data:image\/(jpeg|png);base64,/.test(p)?p:'';}catch(e){return '';}}
function avatarNode(p,photo,px){
  const d=document.createElement('div');d.className='acc-avatar';
  d.style.background='linear-gradient('+((p&&p.avatarColor)||'135deg,#667eea,#764ba2')+')';
  if(px){d.style.width=px+'px';d.style.height=px+'px';}
  if(photo){const i=document.createElement('img');i.alt='';i.src=photo;d.appendChild(i);}
  else if(p&&p.avatarEmoji)d.textContent=p.avatarEmoji;
  else d.textContent=((p&&p.name)||'D').charAt(0).toUpperCase();
  return d;
}
function resizeToDataUrl(file){
  return new Promise((resolve,reject)=>{
    if(!/^image\/(png|jpeg|webp|gif)$/.test(file.type))return reject(new Error('Choose a PNG, JPG, WebP or GIF image.'));
    if(file.size>10*1024*1024)return reject(new Error('That image is too large (max 10 MB).'));
    const fr=new FileReader();
    fr.onerror=()=>reject(new Error('Couldn’t read that file.'));
    fr.onload=()=>{
      const img=new Image();
      img.onerror=()=>reject(new Error('Couldn’t open that image.'));
      img.onload=()=>{
        const S=128,c=document.createElement('canvas');c.width=c.height=S;const x=c.getContext('2d');
        const m=Math.min(img.width,img.height),sx=(img.width-m)/2,sy=(img.height-m)/2;
        x.fillStyle='#fff';x.fillRect(0,0,S,S);x.drawImage(img,sx,sy,m,m,0,0,S,S);
        resolve(c.toDataURL('image/jpeg',0.82));
      };
      img.src=fr.result;
    };
    fr.readAsDataURL(file);
  });
}
// state: {emoji:'',photo:'',name:'',color:''} — mutated as the user chooses.
function buildAvatarPicker(box,state){
  box.textContent='';
  const prev=document.createElement('div');prev.className='av-prev';
  const info=document.createElement('div');info.style.fontSize='12px';info.textContent='Pick an icon or upload your own photo.';
  const grid=document.createElement('div');grid.className='av-grid';
  const actions=document.createElement('div');actions.className='av-actions';
  const err=document.createElement('div');err.className='av-err';
  const file=document.createElement('input');file.type='file';file.accept='image/png,image/jpeg,image/webp,image/gif';file.style.display='none';
  const up=document.createElement('button');up.type='button';up.className='acc-btn';up.textContent='Upload photo';
  const rm=document.createElement('button');rm.type='button';rm.className='acc-btn';rm.textContent='Use my initial';
  function refresh(){
    prev.textContent='';prev.appendChild(avatarNode({name:state.name,avatarColor:state.color,avatarEmoji:state.emoji},state.photo,60));prev.appendChild(info);
    grid.querySelectorAll('.av-opt').forEach(b=>b.classList.toggle('sel',!state.photo&&b.dataset.e===state.emoji));
  }
  AVATAR_EMOJI.forEach(e=>{const b=document.createElement('button');b.type='button';b.className='av-opt';b.dataset.e=e;b.textContent=e;b.addEventListener('click',()=>{state.emoji=e;state.photo='';err.textContent='';refresh();});grid.appendChild(b);});
  up.addEventListener('click',()=>file.click());
  file.addEventListener('change',async()=>{const f=file.files&&file.files[0];file.value='';if(!f)return;err.textContent='';try{state.photo=await resizeToDataUrl(f);state.emoji='';refresh();}catch(e){err.textContent=e.message;}});
  rm.addEventListener('click',()=>{state.emoji='';state.photo='';err.textContent='';refresh();});
  actions.appendChild(up);actions.appendChild(rm);
  box.appendChild(prev);box.appendChild(grid);box.appendChild(actions);box.appendChild(file);box.appendChild(err);refresh();
  state._refresh=refresh;
}
let newAv={emoji:'',photo:'',name:'',color:'135deg,#667eea,#764ba2'},editAv=null,editId=null;
async function savePhoto(id,photo){if(photo)await lset({['avatar_'+id]:photo});else await new Promise(r=>chrome.storage.local.remove('avatar_'+id,r));}
async function openAvatarEditor(id,p){
  editId=id;editAv={emoji:p.avatarEmoji||'',photo:await getPhoto(id),name:p.name||'',color:p.avatarColor||'135deg,#667eea,#764ba2'};
  buildAvatarPicker($('av-picker'),editAv);closeModal('accs-modal');openModal('av-modal');
}
async function saveAvatarEdit(){
  try{
    const r=await msg({type:'GET_ALL_PROFILES'});const p=(r.profiles||{})[editId]||{name:'Default',privacyMode:'adult'};
    const data={...p,avatarEmoji:editAv.photo?'':editAv.emoji};
    await savePhoto(editId,editAv.photo);await msg({type:'SET_PROFILE',id:editId,data});
    if(activeProfile&&activeProfile.id===editId)await refreshTopAvatar();
  }catch(e){}
  closeModal('av-modal');openModal('accs-modal');loadAccounts();
}
async function refreshTopAvatar(){
  try{
    const p=await msg({type:'GET_PROFILE'});const photo=await getPhoto(p.id);const btn=$('btn-accounts');
    if(!btn.dataset.orig)btn.dataset.orig=btn.innerHTML;
    if(photo||p.avatarEmoji){btn.textContent='';const a=avatarNode(p,photo,26);a.style.fontSize='14px';btn.appendChild(a);}
    else btn.innerHTML=btn.dataset.orig;
  }catch(e){}
}

async function loadAccounts(){
  const list=$('accs-list');list.innerHTML='<p class="sb-empty">Loading…</p>';
  try{
    const r=await msg({type:'GET_ALL_PROFILES'});const profiles=r.profiles||{};
    if(!profiles.default)profiles.default={name:'Default',privacyMode:'adult'};
    list.innerHTML='';
    Object.entries(profiles).forEach(([id,p])=>{
      const isActive=id===r.activeProfile;const init=(p.name||'D').charAt(0).toUpperCase();
      const grad=p.avatarColor||'135deg,#667eea,#764ba2';
      const modeColor=p.privacyMode==='kids'?'#2563eb':p.privacyMode==='off'?'#dc2626':'#16a34a';
      const div=document.createElement('div');div.className='acc-item';
      div.innerHTML='<div class="acc-avatar" style="background:linear-gradient('+esc(grad)+')">'+init+'</div><div class="acc-info"><div class="acc-name">'+esc(p.name||id)+'</div>'+(p.email?'<div class="acc-email">'+esc(p.email)+'</div>':'')+'<div class="acc-sub" style="color:'+modeColor+'">'+(p.privacyMode==='kids'?'Kids Mode':p.privacyMode==='off'?'Filter Off':'Safe')+'</div></div>'+(isActive?'<span class="active-badge">Active</span>':'')+(!isActive?'<button class="acc-btn" data-sw="'+esc(id)+'">Switch</button>':'')+(id!=='default'?'<button class="acc-btn danger" data-dl="'+esc(id)+'">Delete</button>':'');
      div.querySelector('[data-sw]')?.addEventListener('click',async()=>{await msg({type:'SET_ACTIVE_PROFILE',id});const p2=await msg({type:'GET_PROFILE'});activeProfile=p2;updatePrivBadge(p2.privacyMode);refreshTopAvatar();loadAccounts();closeModal('accs-modal');});
      div.querySelector('[data-dl]')?.addEventListener('click',async()=>{await msg({type:'DELETE_PROFILE',id});await savePhoto(id,'');loadAccounts();});
      getPhoto(id).then(photo=>{const old=div.firstChild;div.replaceChild(avatarNode(p,photo),old);const av=div.firstChild;av.style.cursor='pointer';av.title='Change profile picture';av.addEventListener('click',()=>openAvatarEditor(id,p));});
      list.appendChild(div);
    });
  }catch(e){list.innerHTML='<p class="sb-empty">'+esc(e.message)+'</p>';}
}

async function createAcc(){
  const name=$('nacc-name').value.trim()||'Account';
  const email=$('nacc-email').value.trim();
  const privacyMode=$('nacc-mode').value;
  const avatarColor=$('nacc-color').value;
  if(!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){$('nacc-email').style.borderColor='#dc2626';$('nacc-email').focus();return;}
  $('nacc-email').style.borderColor='';
  const id='acc_'+Date.now();
  try{await savePhoto(id,newAv.photo);await msg({type:'SET_PROFILE',id,data:{name,email,privacyMode,avatarColor,avatarEmoji:newAv.photo?'':newAv.emoji}});}catch(e){}
  closeModal('add-acc-modal');openModal('accs-modal');loadAccounts();
}

async function saveBkmk(){const title=$('bm-title').value.trim();const url=$('bm-url').value.trim();if(!url)return;try{await msg({type:'ADD_BOOKMARK',title,url});$('bkmk-btn').classList.add('saved');}catch(e){}closeModal('bkmk-modal');}

async function loadBgBatch(){
  try{
    const r=await msg({type:'GET_BG_PHOTOS',page:++bgPage});const grid=$('bg-grid');
    (r.photos||[]).forEach(photo=>{
      const thumb=document.createElement('div');thumb.className='bg-thumb'+(curBg&&curBg.url===photo.url?' sel':'');
      const bgi=document.createElement('img');bgi.src=photo.thumb;bgi.loading='lazy';bgi.alt=photo.label||'';bgi.addEventListener('error',function(){this.closest('.bg-thumb').style.display='none';});
const bgc=document.createElement('div');bgc.className='bg-credit-overlay';bgc.textContent='📷 '+photo.credit;
thumb.appendChild(bgi);thumb.appendChild(bgc);
      thumb.addEventListener('click',()=>{setBg(photo);closeModal('bg-modal');});grid.appendChild(thumb);
    });
  }catch(e){}
}
function setBg(photo){curBg=photo;document.querySelectorAll('.bg-thumb').forEach(el=>el.classList.remove('sel'));$('bg-none').classList.remove('sel');try{chrome.storage.sync.set({selectedBg:photo});}catch(e){}applyBg(photo);}
function applyNoBg(){curBg=null;document.querySelectorAll('.bg-thumb').forEach(el=>el.classList.remove('sel'));$('bg-none').classList.add('sel');try{chrome.storage.sync.set({selectedBg:null});}catch(e){}$('bg-layer').style.backgroundImage='';$('bg-overlay').style.display='none';$('bg-credit-el').style.display='none';document.body.classList.add('no-bg');}
function applyBg(photo){if(!photo){applyNoBg();return;}$('bg-layer').style.backgroundImage="url('"+photo.url+"')";$('bg-overlay').style.display='block';const cr=$('bg-credit-el');cr.style.display='block';cr.innerHTML='📷 <a href="'+esc(photo.creditUrl||'https://picsum.photos')+'" target="_blank" rel="noopener">'+esc(photo.credit)+'</a>';document.body.classList.remove('no-bg');}

function openModal(id){$(id).classList.add('open');}
function closeModal(id){$(id).classList.remove('open');}

function handleResOmni(){const v=$('res-omni').value.trim();if(!v)return;const isUrl=/^https?:\/\//i.test(v)||/^[a-zA-Z0-9-]+\.[a-zA-Z]{2,}(\/|$)/.test(v);if(isUrl)openUrl(v.startsWith('http')?v:'https://'+v);else doSearch(v);}

function bindEvents(){
  $('btn-tabs').addEventListener('click',()=>setDrawer(!document.documentElement.classList.contains('drawer-open')));
  $('scrim').addEventListener('click',()=>setDrawer(false));
  $('btn-layout').addEventListener('click',()=>applyLayout(tabLayout==='vertical'?'horizontal':'vertical',true));
  $('vtab-new').addEventListener('click',()=>{createVTab('home');setDrawer(false);});
  $('vtab-close-others').addEventListener('click',()=>{closeOtherTabs(activeId);setDrawer(false);});
  $('tab-menu').addEventListener('click',e=>{
    const a=e.target.dataset.action;if(!a)return;const id=menuTabId;closeTabMenu();
    if(a==='close')closeVTab(id);
    else if(a==='others')closeOtherTabs(id);
    else if(a==='layout')applyLayout(tabLayout==='vertical'?'horizontal':'vertical',true);
  });
  document.addEventListener('click',closeTabMenu);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeTabMenu();setDrawer(false);}});
  document.addEventListener('contextmenu',e=>{if(!e.target.closest('.vtab,.vitem'))closeTabMenu();});
  const omni=$('omni');
  omni.addEventListener('keydown',e=>{if(e.key==='Enter'){hideSugg();doSearch(omni.value);}if(e.key==='ArrowDown'){const b=$('sugg-box');if(b.children[0])b.children[0].focus();}});
  omni.addEventListener('input',e=>{clearTimeout(suggTimer);const q=e.target.value.trim();if(q.length>=2)suggTimer=setTimeout(()=>fetchSugg(q),220);else hideSugg();});
  $('omni-btn').addEventListener('click',()=>{hideSugg();doSearch(omni.value);});
  document.addEventListener('click',e=>{if(!e.target.closest('#omni-wrap'))hideSugg();});
  $('res-omni').addEventListener('keydown',e=>{if(e.key==='Enter')handleResOmni();});
  $('res-go').addEventListener('click',handleResOmni);
  $('res-back').addEventListener('click',navBack);
  $('res-fwd').addEventListener('click',navFwd);
  $('res-reload').addEventListener('click',()=>{if(curQuery)runSearch(curQuery,curMode,false);});
  document.querySelectorAll('.rtab').forEach(el=>{el.addEventListener('click',()=>{if(curQuery)runSearch(curQuery,el.dataset.mode,false);});});
  $('bkmk-btn').addEventListener('click',()=>{$('bm-title').value=curQuery;$('bm-url').value='https://duckduckgo.com/?q='+encodeURIComponent(curQuery);openModal('bkmk-modal');});
  $('bkmk-save').addEventListener('click',saveBkmk);
  $('add-tab').addEventListener('click',()=>createVTab('home'));
  $('btn-history').addEventListener('click',()=>openSidebar('history'));
  $('btn-bookmarks').addEventListener('click',()=>openSidebar('bookmarks'));
  $('sb-close').addEventListener('click',()=>$('sidebar').classList.remove('open'));
  $('sb-search-input').addEventListener('input',e=>{if(sbMode==='history')loadHistory(e.target.value);else loadBookmarks(e.target.value);});
  $('priv-badge').addEventListener('click',()=>{privPending=activeProfile.privacyMode||'adult';document.querySelectorAll('.pm-opt').forEach(el=>el.classList.toggle('sel',el.dataset.privMode===privPending));openModal('priv-modal');});
  document.querySelectorAll('.pm-opt').forEach(el=>{el.addEventListener('click',()=>selPriv(el.dataset.privMode));});
  $('priv-save').addEventListener('click',savePriv);
  $('btn-accounts').addEventListener('click',()=>{openModal('accs-modal');loadAccounts();});
  $('av-save').addEventListener('click',saveAvatarEdit);
  $('av-cancel').addEventListener('click',()=>{closeModal('av-modal');openModal('accs-modal');loadAccounts();});
  $('nacc-name').addEventListener('input',()=>{newAv.name=$('nacc-name').value;if(newAv._refresh)newAv._refresh();});
  $('nacc-color').addEventListener('change',()=>{newAv.color=$('nacc-color').value;if(newAv._refresh)newAv._refresh();});
  $('open-add-acc').addEventListener('click',()=>{newAv={emoji:'',photo:'',name:$('nacc-name').value,color:$('nacc-color').value};buildAvatarPicker($('nacc-picker'),newAv);closeModal('accs-modal');openModal('add-acc-modal');});
  $('create-acc').addEventListener('click',createAcc);
  $('back-to-accs').addEventListener('click',()=>{closeModal('add-acc-modal');openModal('accs-modal');loadAccounts();});
  $('btn-bg').addEventListener('click',()=>openModal('bg-modal'));
  try{const mac=/mac/i.test((navigator.userAgentData&&navigator.userAgentData.platform)||navigator.platform||'');if(!mac&&$('btn-mac'))$('btn-mac').style.display='none';}catch(e){}
  $('bg-none').addEventListener('click',applyNoBg);
  $('bg-load-more').addEventListener('click',loadBgBatch);
  $('pills').addEventListener('click',e=>{const b=e.target.closest('.search-pill');if(b)doSearch(b.dataset.query,b.dataset.mode);});
  document.querySelectorAll('.modal').forEach(m=>{m.addEventListener('click',e=>{if(e.target===m)m.classList.remove('open');});});
  document.querySelectorAll('.mclose').forEach(btn=>{btn.addEventListener('click',()=>closeModal(btn.closest('.modal').id));});
}

document.addEventListener('DOMContentLoaded',()=>{bindEvents();init();});
})();
