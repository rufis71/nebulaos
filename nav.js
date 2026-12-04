// Runs inside web pages that are shown in a Verity tab inside NebulaOS.
// Tells NebulaOS which page is showing (so the address bar and history stay right).
// It does nothing on pages that aren't framed directly by NebulaOS.
(() => {
  if (window.top === window) return;
  const me = 'chrome-extension://' + chrome.runtime.id;
  const anc = location.ancestorOrigins;
  if (!anc || anc[0] !== me) return;
  let lastUrl = '', lastTitle = '';
  const post = () => {
    if (location.href === lastUrl && document.title === lastTitle) return;
    lastUrl = location.href; lastTitle = document.title;
    parent.postMessage({ nebula: 'nav', url: location.href, title: document.title }, me);
  };
  post();
  document.addEventListener('DOMContentLoaded', post);
  window.addEventListener('load', post);
  window.addEventListener('hashchange', post);
  window.addEventListener('popstate', post);
  setInterval(post, 800); // catches single-page apps that change the URL without reloading
})();
