// NebulaOS self-updater. Runs in the background service worker (a "core" file).
//
// How updates work, with no Chrome Web Store and no folder access:
//  1. Every few hours (even while NebulaOS is closed) this checks the latest GitHub release.
//  2. A newer version is downloaded and its files are saved in Chrome's Cache Storage.
//  3. When NebulaOS isn't open (or the next time it's closed completely), that version becomes active.
//  4. From then on, this service worker answers NebulaOS's requests for its files with the new versions.
//     Chrome lets an extension's service worker serve the extension's own pages and scripts, so the new
//     code runs exactly as if it were on disk.
// Core files (listed below) are read by Chrome straight from disk and can't be swapped this way. If an
// update changes one of them, NebulaOS says so and that update needs a one-time reinstall.

const NU = {
  REPO: 'rufis71/nebulaos',
  CORE: ['manifest.json', 'background.js', 'nebula-updater.js', 'nav.js', 'verity/background.js', 'verity/updater.js', 'verity/rules_https.json', 'verity/rules_trackers.json'],
  ALARM: 'nebula-update-check',
  disk: chrome.runtime.getManifest().version,
  active: undefined,
  busy: false,
  TYPES: { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon', txt: 'text/plain', md: 'text/plain', woff2: 'font/woff2', mp3: 'audio/mpeg', wav: 'audio/wav' },

  newer(a, b) {
    const pa = String(a).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
    return false;
  },
  url(path) { return chrome.runtime.getURL(path); },
  // Chrome's cache only takes http(s) addresses, so updated files are filed under this made-up one.
  key(path) { return 'https://nebulaos.update/' + path; },
  async get(k) { return (await chrome.storage.local.get(k))[k]; },
  async state(s) { await chrome.storage.local.set({ 'nebula.update.state': { ...s, t: Date.now() } }); },

  // The version whose files are being served (null = the files on disk).
  async getActive() {
    if (this.active !== undefined) return this.active;
    let v = await this.get('nebula.app.active');
    if (v && !this.newer(v, this.disk)) { await this.dropOverlay(); v = null; } // a newer version was installed on disk
    this.active = v || null;
    return this.active;
  },
  async dropOverlay() {
    for (const k of await caches.keys()) if (k.startsWith('nebula-app-')) await caches.delete(k);
    await chrome.storage.local.remove(['nebula.app.active', 'nebula.app.staged']);
    this.active = null;
  },
  async current() { return (await this.getActive()) || this.disk; },

  async nebulaTabs() {
    const base = this.url('');
    return (await chrome.tabs.query({})).filter((t) => (t.url || t.pendingUrl || '').startsWith(base));
  },

  async check() {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.state({ status: 'checking' });
      const r = await fetch(`https://api.github.com/repos/${this.REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
      if (r.status === 404) return await this.state({ status: 'current', version: await this.current() });
      if (!r.ok) throw new Error(r.status === 403 ? 'GitHub is busy — NebulaOS will try again later' : `GitHub answered ${r.status}`);
      const j = await r.json();
      const version = String(j.tag_name || '').replace(/^v/, '');
      const asset = (j.assets || []).find((a) => /\.zip$/i.test(a.name));
      const info = { version, notes: String(j.body || '').slice(0, 3000), page: j.html_url };
      if (!asset || !this.newer(version, await this.current())) return await this.state({ status: 'current', version: await this.current() });
      if ((await this.get('nebula.app.staged')) === version) { await this.state({ status: 'ready', ...info }); return await this.apply(false); }
      await this.state({ status: 'downloading', ...info });
      await this.download(asset.browser_download_url, info);
    } catch (e) {
      await this.state({ status: 'error', message: e.message, version: await this.current() });
    } finally { this.busy = false; }
  },

  async download(zipUrl, info) {
    const res = await fetch(zipUrl, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Download failed (${res.status})`);
    const files = (await nuUnzip(await res.arrayBuffer())).map((f) => ({ path: f.name.replace(/^nebulaos\//, ''), data: f.data }))
      .filter((f) => f.path && !f.path.split('/').some((s) => s === '..' || s.startsWith('.')));
    const man = files.find((f) => f.path === 'manifest.json');
    const mj = man && JSON.parse(new TextDecoder().decode(man.data));
    if (!mj || mj.name !== 'NebulaOS' || mj.version !== info.version) throw new Error('The download didn’t look like NebulaOS ' + info.version);

    // Did the core change? Those files can only change with a reinstall.
    const strip = (m) => { const c = { ...m }; delete c.version; return JSON.stringify(c); };
    const diskManifest = await fetch(this.url('manifest.json')).then((r) => r.json()).catch(() => null);
    let coreChanged = !diskManifest || strip(mj) !== strip(diskManifest);
    for (const p of this.CORE) {
      if (coreChanged || p === 'manifest.json') continue;
      const f = files.find((x) => x.path === p);
      const disk = await fetch(this.url(p)).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
      if (!f || !disk || !nuSame(new Uint8Array(disk), f.data)) coreChanged = true;
    }
    if (coreChanged) return await this.state({ status: 'core', ...info });

    const name = 'nebula-app-' + info.version;
    await caches.delete(name);
    const cache = await caches.open(name);
    for (const f of files) {
      if (this.CORE.includes(f.path)) continue;
      const ext = (f.path.split('.').pop() || '').toLowerCase();
      await cache.put(this.key(f.path), new Response(f.data, { headers: { 'content-type': this.TYPES[ext] || 'application/octet-stream', 'cache-control': 'no-cache' } }));
    }
    await chrome.storage.local.set({ 'nebula.app.staged': info.version });
    await this.state({ status: 'ready', ...info });
    await this.apply(false);
  },

  // Make the downloaded version the running one: right away if NebulaOS isn't open (or force),
  // otherwise it waits until NebulaOS is closed completely.
  async apply(force) {
    const staged = await this.get('nebula.app.staged');
    if (!staged || !this.newer(staged, await this.current())) return;
    const open = await this.nebulaTabs();
    if (open.length && !force) return;
    await chrome.storage.local.set({ 'nebula.app.active': staged });
    await chrome.storage.local.remove('nebula.app.staged');
    this.active = staged;
    for (const k of await caches.keys()) if (k.startsWith('nebula-app-') && k !== 'nebula-app-' + staged) await caches.delete(k);
    await this.state({ status: 'current', version: staged, updated: true });
    for (const t of open) chrome.tabs.reload(t.id); // a normal reload (a forced one would skip this service worker)
  }
};

function nuSame(a, b) { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }

async function nuUnzip(buf) {
  const v = new DataView(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('The update file is damaged');
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const dec = new TextDecoder(), files = [];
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
    else throw new Error('Unsupported compression in ' + name);
    files.push({ name, data });
  }
  return files;
}

// Serve NebulaOS's own files from the active update, falling back to the files on disk.
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== self.location.origin || e.request.method !== 'GET') return;
  const path = decodeURIComponent(u.pathname.replace(/^\//, ''));
  if (NU.CORE.includes(path)) return;
  e.respondWith((async () => {
    try {
      const act = await NU.getActive();
      if (act) {
        const hit = await (await caches.open('nebula-app-' + act)).match(NU.key(path));
        if (hit) return hit;
      }
    } catch (err) { console.warn('NebulaOS updater:', err); }
    return fetch(e.request);
  })());
});
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

chrome.alarms.get(NU.ALARM).then((a) => { if (!a) chrome.alarms.create(NU.ALARM, { delayInMinutes: 1, periodInMinutes: 360 }); });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === NU.ALARM) NU.check(); });
chrome.tabs.onRemoved.addListener(() => { NU.apply(false); });
chrome.runtime.onStartup.addListener(() => { NU.getActive().then(() => NU.apply(false)); });
chrome.runtime.onInstalled.addListener(() => { NU.active = undefined; NU.getActive().then(() => NU.check()); });
// NebulaOS pages ask for things by writing a request into storage (a message would collide with Verity's).
chrome.storage.onChanged.addListener((c, area) => {
  if (area !== 'local' || !c['nebula.update.request'] || !c['nebula.update.request'].newValue) return;
  const { action } = c['nebula.update.request'].newValue;
  if (action === 'check') NU.check();
  if (action === 'apply') NU.apply(true);
});
