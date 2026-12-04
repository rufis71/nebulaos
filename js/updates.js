'use strict';
/* NebulaOS updates (no Chrome Web Store).
   New versions are published as GitHub Releases with the NebulaOS zip attached.
   NebulaOS checks the latest release every few hours, shows an Update button when there's a newer version,
   downloads the zip, and reloads itself from disk once the new folder is in place. */

// The GitHub repository that holds NebulaOS releases, as "owner/repo". Leave empty to turn update checks off.
const NEBULA_UPDATE_REPO = 'rufis71/nebulaos';

const Updates = {
  latest: null,
  CHECK_EVERY: 6 * 3600e3,

  newer(a, b) { // true if version a is newer than b
    const pa = String(a).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0); }
    return false;
  },

  async check(force = false) {
    if (!NEBULA_UPDATE_REPO) return { status: 'off' };
    const cache = await Store.get('nebula.update.cache', null);
    if (!force && cache && Date.now() - cache.t < this.CHECK_EVERY) return this.use(cache.release);
    try {
      const r = await fetch(`https://api.github.com/repos/${NEBULA_UPDATE_REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
      if (r.status === 404) { await Store.set('nebula.update.cache', { t: Date.now(), release: null }); return { status: 'none-published' }; }
      if (!r.ok) throw new Error(r.status === 403 ? 'GitHub is busy — try again in a bit' : `GitHub answered ${r.status}`);
      const j = await r.json();
      const asset = (j.assets || []).find((a) => /\.zip$/i.test(a.name) && !/webstore/i.test(a.name));
      const release = {
        version: String(j.tag_name || '').replace(/^v/, ''),
        notes: String(j.body || '').slice(0, 4000),
        page: j.html_url,
        zip: asset ? asset.browser_download_url : j.zipball_url,
        zipName: asset ? asset.name : `NebulaOS-${j.tag_name}.zip`
      };
      await Store.set('nebula.update.cache', { t: Date.now(), release });
      return this.use(release);
    } catch (e) {
      return { status: 'error', message: e.message };
    }
  },

  use(release) {
    if (release && this.newer(release.version, OS.version)) {
      this.latest = release;
      this.showBadge();
      return { status: 'available', release };
    }
    this.latest = null;
    this.hideBadge();
    return { status: 'current' };
  },

  showBadge() {
    let b = document.getElementById('tray-update');
    if (!b) {
      b = el('span', { id: 'tray-update', title: 'An update is available', onclick: () => this.dialog() }, '⬆️ Update');
      document.getElementById('tray').prepend(b);
    }
  },
  hideBadge() { const b = document.getElementById('tray-update'); if (b) b.remove(); },

  download() {
    if (!this.latest) return;
    if (HAS_CHROME && chrome.downloads) chrome.downloads.download({ url: this.latest.zip, filename: this.latest.zipName, saveAs: false });
    else OS.openUrl(this.latest.zip);
    OS.toast('Downloading the update to your Downloads folder', '⬇️');
  },

  async reload() {
    await FS.flush();
    if (HAS_CHROME && chrome.runtime.reload) chrome.runtime.reload(); else location.reload();
  },

  // The step-by-step update window.
  dialog() {
    const r = this.latest;
    if (!r) return;
    const step = (n, title, body, action) => el('div', { class: 'up-step' },
      el('div', { class: 'up-n' }, String(n)),
      el('div', { class: 'up-body' }, el('div', { class: 'up-title' }, title), el('div', { class: 'dim small' }, body), action || null));
    return OS._modal((done) => el('div', { class: 'modal update-modal' },
      el('div', { class: 'modal-title' }, `NebulaOS ${r.version} is available`),
      el('div', { class: 'dim small' }, `You have ${OS.version}. Your files and settings stay as they are.`),
      r.notes ? el('div', { class: 'up-notes' }, r.notes) : null,
      step(1, 'Download the update', 'It goes to your Downloads folder.',
        el('button', { class: 'btn primary', onclick: () => this.download() }, '⬇️ Download update')),
      step(2, 'Swap the folders', 'Unzip it. Then delete your old nebulaos folder (the one you picked in “Load unpacked”) and put the new nebulaos folder in its place, with the same name.'),
      step(3, 'Reload', 'NebulaOS restarts with the new version.',
        el('button', { class: 'btn primary', onclick: () => this.reload() }, '⟳ Reload NebulaOS')),
      el('div', { class: 'modal-btns' },
        r.page ? el('button', { class: 'btn', onclick: () => OS.openUrl(r.page) }, 'Release page ↗') : null,
        el('button', { class: 'btn', onclick: () => done(null) }, 'Later'))));
  },

  async init() {
    if (!NEBULA_UPDATE_REPO) return;
    const res = await this.check();
    if (res.status === 'available') OS.toast(`NebulaOS ${res.release.version} is available — click ⬆️ Update in the taskbar`, '⬆️', 7000);
    setInterval(() => this.check(), this.CHECK_EVERY);
  }
};
