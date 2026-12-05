'use strict';
/* NebulaOS updates — the part you see.
   The background (nebula-updater.js) checks, downloads and installs new versions by itself.
   This file only shows what it's doing and lets you restart early. Nothing is downloaded to the computer,
   and no folders are needed. */

const Updates = {
  state: null,

  newer(a, b) {
    const pa = String(a).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
    return false;
  },

  // Ask the background to do something (check / apply). Storage is the mailbox.
  request(action) { return Store.set('nebula.update.request', { action, t: Date.now() }); },

  // Check now and wait for the answer (used by Settings › About).
  check() {
    return new Promise((resolve) => {
      if (!HAS_CHROME) return resolve({ status: 'off' });
      const started = Date.now();
      const done = (s) => { chrome.storage.onChanged.removeListener(on); clearTimeout(timer); resolve(s); };
      const on = (c, area) => {
        const s = area === 'local' && c['nebula.update.state'] && c['nebula.update.state'].newValue;
        if (s && s.t >= started && !['checking', 'downloading'].includes(s.status)) done(s);
      };
      const timer = setTimeout(() => done(this.state || { status: 'error', message: 'No answer — try again in a minute' }), 60000);
      chrome.storage.onChanged.addListener(on);
      this.request('check');
    });
  },

  restart() { FS.flush().then(() => this.request('apply')); },

  // Ask the background to check, unless it checked in the last few minutes (keeps GitHub happy).
  maybeCheck() {
    const s = this.state;
    if (!s || ['checking', 'downloading'].includes(s.status) && Date.now() - (s.t || 0) < 120000) return;
    if (Date.now() - (s.t || 0) > 10 * 60e3) this.request('check');
  },

  badge() {
    const s = this.state || {};
    let b = document.getElementById('tray-update');
    const label = s.status === 'ready' ? '⟳ Refresh to update' : s.status === 'downloading' ? '⬇️ Updating…' : (s.status === 'core' && this.newer(s.version, OS.version)) ? '⬆️ New version' : null;
    if (!label) { if (b) b.remove(); return; }
    if (!b) { b = el('span', { id: 'tray-update', onclick: () => ((this.state || {}).status === 'ready' ? this.restart() : this.dialog()) }); document.getElementById('tray').prepend(b); }
    b.textContent = label;
    b.title = s.status === 'ready' ? `NebulaOS ${s.version} is ready — click to refresh and start using it` : s.status === 'core' ? 'A new version needs a one-time reinstall' : 'Downloading a NebulaOS update';
  },

  dialog() {
    const s = this.state || {};
    return OS._modal((done) => el('div', { class: 'modal update-modal' },
      el('div', { class: 'modal-title' }, s.status === 'ready' ? `NebulaOS ${s.version} is ready` : s.status === 'core' ? `NebulaOS ${s.version} is out` : 'Downloading an update…'),
      s.notes ? el('div', { class: 'up-notes' }, s.notes) : null,
      el('p', { class: 'dim' }, s.status === 'ready'
        ? 'It starts by itself the next time you close NebulaOS completely and open it again. Your files, settings and apps stay as they are.'
        : s.status === 'core'
          ? 'This version changes the core of NebulaOS, which Chrome only lets you replace by hand. Download it from the release page, then swap your nebulaos folder for the new one and press the reload arrow on NebulaOS in chrome://extensions. Your files and settings stay. This is rare.'
          : 'NebulaOS is downloading the update in the background. You don’t need to do anything.'),
      el('div', { class: 'modal-btns' },
        el('button', { class: 'btn', onclick: () => done(null) }, 'OK'),
        s.status === 'ready' ? el('button', { class: 'btn primary', onclick: () => this.restart() }, '⟳ Restart now') : null,
        s.status === 'core' && s.page ? el('button', { class: 'btn primary', onclick: () => OS.openUrl(s.page) }, 'Release page ↗') : null)));
  },

  async init() {
    // Which version is running: an installed update, or the files on disk?
    const active = await Store.get('nebula.app.active', null);
    if (active && this.newer(active, OS.version)) OS.version = active;
    this.state = await Store.get('nebula.update.state', null);
    if (this.state && this.state.status === 'current' && this.state.updated && this.state.version === OS.version && OS.settings.lastSeenUpdate !== OS.version) {
      OS.settings.lastSeenUpdate = OS.version; OS.saveSettings();
      setTimeout(() => OS.toast(`NebulaOS updated to ${OS.version}`, '✨', 6000), 800);
    }
    this.badge();
    if (HAS_CHROME) chrome.storage.onChanged.addListener((c, area) => {
      if (area !== 'local' || !c['nebula.update.state']) return;
      const prev = this.state && this.state.status;
      this.state = c['nebula.update.state'].newValue;
      this.badge();
      if (this.state && this.state.status === 'ready' && prev !== 'ready') OS.toast(`NebulaOS ${this.state.version} is ready — click “Refresh to update” in the taskbar`, '⬆️', 7000);
    });
    // Check by itself: now, every 15 minutes while NebulaOS is open, and whenever you come back to its tab.
    if (!this.state) this.request('check'); else this.maybeCheck();
    setInterval(() => this.maybeCheck(), 15 * 60e3);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.maybeCheck(); });
  }
};
