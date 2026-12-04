'use strict';
/* NebulaOS boot sequence */

(async function boot() {
  const bootEl = document.getElementById('boot');
  const started = performance.now();
  OS.settings = await Store.get('nebula.settings', {});
  OS.account = await Store.get('nebula.account', null);
  await FS.init();

  // One-time cleanup: before 1.8.1, pasting Mac code (like the Verity Mac-app command) into Terminal squashed it into
  // one line and made empty folders named after its pieces. Remove those — only if they're empty and in the home folder.
  if (!OS.settings.cleanedPasteJunk) {
    const junk = new Set(['-d', '-p', '&&', '|', '||', ';', 'base64', 'bash', 'build.sh', 'cd', 'openssl', 'tar', 'xz', 'xzf', 'VERITY_EOF', '<<VERITY_EOF', 'VerityMenu']);
    let removed = 0;
    try {
      for (const it of FS.list(HOME)) {
        const looksJunk = junk.has(it.name) || /^<</.test(it.name) || (/^H4sI[A-Za-z0-9+/=]+$/.test(it.name) && it.name.length > 20);
        if (looksJunk && it.type === 'dir' && FS.list(it.path).length === 0) { FS.rm(it.path); removed++; }
      }
    } catch (e) { console.warn('cleanup', e); }
    OS.settings.cleanedPasteJunk = true;
    await OS.saveSettings();
    if (removed) setTimeout(() => OS.toast(`Cleaned up ${removed} empty folders left by pasted code`, '🧹', 6000), 1500);
  }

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
  await Updates.init();

  window.addEventListener('beforeunload', () => { if (FS._t) FS.flush(); });
  document.addEventListener('contextmenu', (e) => { if (!e.target.closest('input,textarea')) e.preventDefault(); });

  const wait = OS.settings.boot === false ? 0 : Math.max(0, 900 - (performance.now() - started));
  setTimeout(() => {
    bootEl.classList.add('done');
    setTimeout(() => bootEl.remove(), 500);
    if (!OS.settings.welcomed) {
      OS.settings.welcomed = true; OS.saveSettings();
      setTimeout(() => OS.openPath(HOME + '/Desktop/Welcome.txt'), 400);
    }
  }, wait);
})();
