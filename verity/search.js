(function(){
  const q = new URLSearchParams(location.search).get('q') || '';
  window.location.href = chrome.runtime.getURL('verity/newtab.html') + (q ? '?q=' + encodeURIComponent(q) : '');
})();
