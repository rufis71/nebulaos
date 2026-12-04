(function(){
  function msg(d){return new Promise((res,rej)=>{chrome.runtime.sendMessage(d,r=>{if(chrome.runtime.lastError)rej(new Error(chrome.runtime.lastError.message));else res(r);});});}
  const $=id=>document.getElementById(id);
  function setMode(m){['adult','kids','off'].forEach(x=>$('m-'+x).classList.toggle('on',x===m));}
  async function init(){
    try{
      const p=await msg({type:'GET_PROFILE'});
      setMode(p.privacyMode||'adult');
      $('block-trackers').checked=p.blockTrackers!==false;
      $('force-https').checked=p.forceHttps!==false;
      $('block-malware').checked=p.blockMalware!==false;
    }catch(e){}
    try{renderSec(await msg({type:'SEC_STATUS'}));}catch(e){}
  }
  function ago(t){if(!t)return 'never';const m=Math.round((Date.now()-t)/6e4);return m<2?'just now':m<60?m+' min ago':m<1440?Math.round(m/60)+' h ago':Math.round(m/1440)+' d ago';}
  function renderSec(s){
    if(!s)return;
    $('sec-summary').textContent=s.lastOk?'Up to date · updated '+ago(s.lastOk):(s.errors&&s.errors.length?'Last update failed — using built-in protection':'Waiting for first update…');
    const ul=$('sec-list');ul.textContent='';
    (s.lists||[]).forEach(l=>{const li=document.createElement('li');li.textContent=l.label+': '+(l.count?l.count.toLocaleString()+' entries':'not downloaded yet');ul.appendChild(li);});
  }
  async function save(patch){
    try{const p=await msg({type:'GET_PROFILE'});await msg({type:'SET_PROFILE',id:p.id,data:{...p,...patch}});}catch(e){}
  }
  ['adult','kids','off'].forEach(m=>$('m-'+m).addEventListener('click',()=>{setMode(m);save({privacyMode:m});}));
  $('block-trackers').addEventListener('change',function(){save({blockTrackers:this.checked});});
  $('force-https').addEventListener('change',function(){save({forceHttps:this.checked});});
  $('block-malware').addEventListener('change',function(){save({blockMalware:this.checked});});
  $('sec-update').addEventListener('click',async function(){
    this.disabled=true;$('sec-summary').textContent='Updating…';
    try{renderSec(await msg({type:'SEC_UPDATE_NOW'}));}catch(e){$('sec-summary').textContent='Update failed';}
    this.disabled=false;
  });

  // ── Quick answer: type a question, get just the answer (nothing else) ──
  const isMac=/mac/i.test((navigator.userAgentData&&navigator.userAgentData.platform)||navigator.platform||'');
  $('qa-hint').textContent=isMac
    ?'Tip: click the puzzle icon in Chrome and pin Verity to keep this button at the top. Shortcut: ⌘⇧U.'
    :'Tip: pin Verity to your toolbar to keep this handy. Shortcut: Ctrl+Shift+U.';
  function showAnswer(text,src){
    const out=$('qa-out');out.textContent='';out.style.display='block';
    const p=document.createElement('div');p.textContent=text;out.appendChild(p);
    if(src){try{const u=new URL(src);if(u.protocol==='https:'||u.protocol==='http:'){const a=document.createElement('a');a.className='src';a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Source: '+u.hostname.replace(/^www\./,'');out.appendChild(a);}}catch(e){}}
  }
  $('qa-form').addEventListener('submit',async e=>{
    e.preventDefault();
    const q=$('qa-in').value.trim();if(!q)return;
    showAnswer('Thinking…','');
    try{
      const chk=await msg({type:'CHECK_URL',url:'https://s.verity/?q='+encodeURIComponent(q)});
      if(chk&&chk.blocked){showAnswer('That search is blocked by your current privacy filter.','');return;}
      const r=await msg({type:'SEARCH',query:q,mode:'web'});
      if(!r||r.error)throw new Error('no answer');
      const doc=new DOMParser().parseFromString(r.answer_html||'','text/html');
      const para=doc.querySelector('p');const a=doc.querySelector('.ans-src a');
      showAnswer(para?para.textContent.trim():'No answer found.',a?a.getAttribute('href'):'');
    }catch(err){showAnswer('Couldn’t get an answer right now. Try again.','');}
  });
  if(isMac)$('mac-sec').style.display='block';
  $('qa-in').focus();
  init();
})();
