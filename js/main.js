'use strict';
/* NebulaOS boot sequence */

(async function boot() {
  const bootEl = document.getElementById('boot');
  const started = performance.now();
  OS.settings = await Store.get('nebula.settings', {});
  OS.account = await Store.get('nebula.account', null);
  await FS.init();

  await AppStore.load();
  WM.init(document.getElementById('windows'), document.getElementById('tasks'));
  Shell.init();
  Clock.listen();

  // Keep two NebulaOS tabs in sync when one of them changes files or settings.
  if (HAS_CHROME && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes['nebula.settings'] && JSON.stringify(changes['nebula.settings'].newValue || {}) !== JSON.stringify(OS.settings)) {
        OS.settings = changes['nebula.settings'].newValue || {}; Bus.emit('settings');
      }
      if (changes['nebula.fs'] && !FS._t && JSON.stringify(changes['nebula.fs'].newValue) !== JSON.stringify(FS.root)) {
        FS.root = changes['nebula.fs'].newValue; Bus.emit('fs');
      }
    });
  }
  Updates.init();

  window.addEventListener('beforeunload', () => { if (FS._t) FS.flush(); });
  document.addEventListener('contextmenu', (e) => { if (!e.target.closest('input,textarea')) e.preventDefault(); });

  const wait = OS.settings.boot === false ? 0 : Math.max(0, 900 - (performance.now() - started));
  setTimeout(() => {
    bootEl.classList.add('done');
    setTimeout(() => bootEl.remove(), 500);
    if (OS.settings.lastVersion && OS.settings.lastVersion !== OS.version) {
      setTimeout(() => OS.toast(`NebulaOS updated to ${OS.version}`, '✨', 6000), 600);
    }
    if (OS.settings.lastVersion !== OS.version) { OS.settings.lastVersion = OS.version; OS.saveSettings(); }
    if (!OS.settings.welcomed) {
      OS.settings.welcomed = true; OS.saveSettings();
      setTimeout(() => OS.openPath(HOME + '/Desktop/Welcome.txt'), 400);
    }
  }, wait);
})();
