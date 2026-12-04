'use strict';
/* NebulaOS updates (no Chrome Web Store).
   1. NebulaOS checks GitHub Releases every few hours.
   2. A newer version is downloaded inside NebulaOS automatically.
   3. Install writes the new files into the nebulaos folder on the computer (Chrome asks once which folder that is).
   4. Close NebulaOS completely and reopen it: the background reloads the extension and the new version starts. */

// The GitHub repository that holds NebulaOS releases, as "owner/repo". Leave empty to turn update checks off.
const NEBULA_UPDATE_REPO = 'rufis71/nebulaos';

/* ---------- tiny IndexedDB key/value store (keeps the downloaded update and the folder permission) ---------- */
const UpdDB = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      const r = indexedDB.open('nebula-updates', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => { this.db = r.result; res(this.db); };
      r.onerror = () => rej(r.error);
    });
  },
  async get(k) { const db = await this.open(); return new Promise((res) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); }); },
  async set(k, v) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); },
  async del(k) { const db = await this.open(); return new Promise((res) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = res; t.onerror = res; }); }
};

/* ---------- unzip (stored + deflate entries), using the browser's own decompressor ---------- */
async function unzip(buf) {
  const v = new DataView(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) { if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; } }
  if (eocd < 0) throw new Error('The update file is damaged (not a zip)');
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const files = [];
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('The update file is damaged');
    const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true);
    const nlen = v.getUint16(p + 28, true), xlen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(buf, p + 46, nlen));
    p += 46 + nlen + xlen + clen;
    if (name.endsWith('/')) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const raw = new Uint8Array(buf, start, csize);
    let data;
    if (method === 0) data = raw.slice();
    else if (method === 8) data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    else throw new Error(`Unsupported compression in ${name}`);
    files.push({ name, data });
  }
  return files;
}

const Updates = {
  latest: null,        // newest release info, if newer than this version
  downloaded: null,    // version whose zip is saved in IndexedDB
  pending: null,       // version installed on disk, waiting for a restart
  busy: false,
  CHECK_EVERY: 6 * 3600e3,

  newer(a, b) {
    const pa = String(a).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0); }
    return false;
  },

  async check(force = false) {
    if (!NEBULA_UPDATE_REPO) return { status: 'off' };
    if (this.pending) return { status: 'pending', release: { version: this.pending } };
    const cache = await Store.get('nebula.update.cache', null);
    if (!force && cache && Date.now() - cache.t < this.CHECK_EVERY) return this.use(cache.release);
    try {
      const r = await fetch(`https://api.github.com/repos/${NEBULA_UPDATE_REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
      if (r.status === 404) { await Store.set('nebula.update.cache', { t: Date.now(), release: null }); return { status: 'none-published' }; }
      if (!r.ok) throw new Error(r.status === 403 ? 'GitHub is busy — try again in a bit' : `GitHub answered ${r.status}`);
      const j = await r.json();
      const asset = (j.assets || []).find((a) => /\.zip$/i.test(a.name));
      const release = {
        version: String(j.tag_name || '').replace(/^v/, ''),
        notes: String(j.body || '').slice(0, 4000),
        page: j.html_url,
        zip: asset ? asset.browser_download_url : null
      };
      await Store.set('nebula.update.cache', { t: Date.now(), release });
      return this.use(release);
    } catch (e) {
      return { status: 'error', message: e.message };
    }
  },

  use(release) {
    if (release && release.zip && this.newer(release.version, OS.version)) {
      this.latest = release;
      this.badge();
      this.download(); // in the background, inside NebulaOS
      return { status: 'available', release };
    }
    this.latest = null;
    this.badge();
    return { status: 'current' };
  },

  // Download the new version's zip into NebulaOS (IndexedDB). Nothing touches the computer's files yet.
  async download() {
    const r = this.latest;
    if (!r || this.busy || this.downloaded === r.version) return;
    const saved = await UpdDB.get('zip');
    if (saved && saved.version === r.version) { this.downloaded = r.version; this.badge(); return; }
    this.busy = true;
    try {
      const res = await fetch(r.zip, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const buf = await res.arrayBuffer();
      const files = await unzip(buf);
      const man = files.find((f) => /(^|\/)manifest\.json$/.test(f.name) && f.name.split('/').length <= 2);
      const mj = man && JSON.parse(new TextDecoder().decode(man.data));
      if (!mj || mj.name !== 'NebulaOS' || mj.version !== r.version) throw new Error('The downloaded update doesn’t look like NebulaOS ' + r.version);
      await UpdDB.set('zip', { version: r.version, buf });
      this.downloaded = r.version;
      this.badge();
      OS.toast(`NebulaOS ${r.version} downloaded — click ⬆️ Update ready to install it`, '⬆️', 8000);
    } catch (e) {
      console.warn('Update download:', e);
    } finally { this.busy = false; }
  },

  badge() {
    let b = document.getElementById('tray-update');
    const label = this.pending ? '⟳ Restart to update' : (this.downloaded && this.latest) ? '⬆️ Update ready' : this.latest ? '⬇️ Downloading update' : null;
    if (!label) { if (b) b.remove(); return; }
    if (!b) { b = el('span', { id: 'tray-update', onclick: () => this.dialog() }); document.getElementById('tray').prepend(b); }
    b.textContent = label;
    b.title = this.pending ? 'Close NebulaOS completely and reopen it to finish updating' : 'A NebulaOS update is available';
  },

  // Ask (once) for the nebulaos folder on the computer, with permission to write to it.
  async folder() {
    let dir = await UpdDB.get('dir');
    if (dir) {
      let perm = await dir.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted') perm = await dir.requestPermission({ mode: 'readwrite' });
      if (perm === 'granted' && await this.isNebula(dir)) return dir;
    }
    dir = await window.showDirectoryPicker({ id: 'nebulaos', mode: 'readwrite' });
    if (!(await this.isNebula(dir))) throw new Error('That folder isn’t NebulaOS. Pick the nebulaos folder you chose in “Load unpacked” (the one with manifest.json inside).');
    await UpdDB.set('dir', dir);
    return dir;
  },
  async isNebula(dir) {
    try {
      const f = await (await dir.getFileHandle('manifest.json')).getFile();
      return JSON.parse(await f.text()).name === 'NebulaOS';
    } catch { return false; }
  },

  // Write the downloaded version into the nebulaos folder. It takes over when NebulaOS restarts.
  async install(progress) {
    if (!window.showDirectoryPicker) throw new Error('This version of Chrome can’t install updates by itself.');
    const saved = await UpdDB.get('zip');
    if (!saved) throw new Error('The update hasn’t finished downloading yet.');
    const dir = await this.folder();
    const files = (await unzip(saved.buf))
      .map((f) => ({ path: f.name.replace(/^nebulaos\//, ''), data: f.data }))
      .filter((f) => f.path && !f.path.split('/').some((s) => s === '..' || s.startsWith('.')));
    // manifest.json last, so a half-finished install still reports the old version
    files.sort((a, b) => (a.path === 'manifest.json') - (b.path === 'manifest.json'));
    let done = 0;
    for (const f of files) {
      const parts = f.path.split('/');
      let d = dir;
      for (const part of parts.slice(0, -1)) d = await d.getDirectoryHandle(part, { create: true });
      const w = await (await d.getFileHandle(parts[parts.length - 1], { create: true })).createWritable();
      await w.write(f.data); await w.close();
      if (progress) progress(++done, files.length);
    }
    this.pending = saved.version;
    await Store.set('nebula.update.pending', saved.version);
    await UpdDB.del('zip');
    this.downloaded = null;
    this.badge();
  },

  async restart() {
    await FS.flush();
    if (HAS_CHROME && chrome.runtime.reload) chrome.runtime.reload(); else location.reload();
  },

  dialog() {
    return OS._modal((done) => {
      const box = el('div', { class: 'modal update-modal' });
      const render = (state, extra) => {
        const r = this.latest || { version: this.pending };
        const parts = [el('div', { class: 'modal-title' }, this.pending ? `NebulaOS ${this.pending} is installed` : `NebulaOS ${r.version} is available`)];
        if (this.pending) {
          parts.push(
            el('p', { class: 'dim' }, 'To finish, close NebulaOS completely — every NebulaOS tab and new tab — and open it again. The new version starts then.'),
            el('div', { class: 'modal-btns' },
              el('button', { class: 'btn', onclick: () => done(null) }, 'Later'),
              el('button', { class: 'btn primary', onclick: () => this.restart() }, '⟳ Restart now')));
        } else {
          parts.push(el('div', { class: 'dim small' }, `You have ${OS.version}. Your files, settings and apps stay as they are.`));
          if (r.notes) parts.push(el('div', { class: 'up-notes' }, r.notes));
          if (state === 'installing') parts.push(el('div', { class: 'meter' }, el('div', { style: { width: (extra || 0) + '%' } })), el('div', { class: 'dim small' }, 'Installing…'));
          else if (state === 'error') parts.push(el('div', { class: 'acct-err' }, extra));
          if (!this.downloaded) parts.push(el('div', { class: 'dim small' }, 'Downloading… this takes a few seconds.'));
          else if (state !== 'installing') parts.push(el('p', { class: 'dim small' }, 'The first time, Chrome asks you to pick your nebulaos folder (the one you chose in “Load unpacked”) and to let NebulaOS save changes to it. After that it remembers.'));
          parts.push(el('div', { class: 'modal-btns' },
            el('button', { class: 'btn', onclick: () => done(null) }, 'Later'),
            el('button', {
              class: 'btn primary', disabled: !this.downloaded || state === 'installing',
              onclick: async () => {
                render('installing', 0);
                try { await this.install((n, t) => render('installing', Math.round(100 * n / t))); render('done'); }
                catch (e) { render('error', e.name === 'AbortError' ? 'No folder picked — press Install update again when you’re ready.' : e.message); }
              }
            }, 'Install update')));
        }
        box.replaceChildren(...parts);
      };
      render();
      if (!this.downloaded && this.latest) this.download().then(() => { if (box.isConnected) render(); });
      return box;
    });
  },

  async init() {
    if (!NEBULA_UPDATE_REPO) return;
    const p = await Store.get('nebula.update.pending', null);
    if (p && this.newer(p, OS.version)) this.pending = p;
    else if (p) await Store.set('nebula.update.pending', null); // already running it
    const saved = await UpdDB.get('zip').catch(() => null);
    if (saved && this.newer(saved.version, OS.version)) this.downloaded = saved.version;
    this.badge();
    await this.check();
    setInterval(() => this.check(), this.CHECK_EVERY);
  }
};
