(function(){
  const p=new URLSearchParams(location.search);
  const url=p.get('url')||'', reason=p.get('reason')||'Content blocked';
  const el=document.getElementById('url-el');
  const rel=document.getElementById('reason-el');
  if(el) el.textContent=url.length>80?url.slice(0,80)+'…':url;
  if(rel) rel.textContent=reason;
  document.getElementById('btn-back').addEventListener('click',()=>history.back());
  document.getElementById('btn-home').addEventListener('click',()=>{window.location.href=chrome.runtime.getURL('verity/newtab.html');});
})();
