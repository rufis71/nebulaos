'use strict';
/* NebulaOS shell: app registry, desktop, start menu, taskbar tray, lock screen */

const Apps = {
  list: [],
  byId: {},
  register(app) { this.list.push(app); this.byId[app.id] = app; },
  launch(id, args = {}) {
    const app = this.byId[id];
    if (!app) { OS.toast(`Unknown app: ${id}`, '⚠️'); return null; }
    if (app.singleton) {
      const ex = WM.find(id);
      if (ex) { WM.focus(ex); if (ex.onArgs) ex.onArgs(args); return ex; }
    }
    try { return app.launch(args); }
    catch (e) { console.error(e); OS.toast(`${app.name} crashed: ${e.message}`, '💥'); return null; }
  }
};

const WALLPAPERS = [
  'radial-gradient(ellipse at 20% 10%, #5b3fd1 0%, transparent 55%), radial-gradient(ellipse at 85% 90%, #0ea5c6 0%, transparent 50%), linear-gradient(160deg, #0d0b1f 0%, #151034 60%, #071a2a 100%)',
  'linear-gradient(135deg, #ff7e5f 0%, #feb47b 40%, #6a3093 100%)',
  'radial-gradient(circle at 50% 120%, #1e9e7a 0%, transparent 60%), linear-gradient(180deg, #04121c 0%, #0b2d3a 100%)',
  'linear-gradient(160deg, #0f2027 0%, #203a43 50%, #2c5364 100%)',
  'radial-gradient(ellipse at 70% 20%, #ff4e9b 0%, transparent 45%), radial-gradient(ellipse at 20% 80%, #3a7bff 0%, transparent 50%), #120a24',
  'linear-gradient(180deg, #87ceeb 0%, #cfe9f7 55%, #f5f7fa 100%)',
  'linear-gradient(135deg, #232526 0%, #414345 100%)',
  'conic-gradient(from 200deg at 60% 40%, #2b1055, #7597de, #2b1055)'
];
const ACCENTS = ['#7c5cff', '#38bdf8', '#22c55e', '#f59e0b', '#ef4444', '#ec4899', '#14b8a6', '#e5e7eb'];

const DESKTOP_APPS = ['verity', 'files', 'terminal', 'notepad', 'tabs', 'paint', 'snake', 'settings'];

const Shell = {
  selected: null,

  init() {
    this.desktop = document.getElementById('desktop');
    this.start = document.getElementById('startmenu');
    this.applyTheme();
    Bus.on('settings', () => this.applyTheme());
    Bus.on('fs', () => this.renderDesktop());
    Bus.on('apps', () => this.renderDesktop());
    this.renderDesktop();
    this.buildStart();
    this.tray();

    document.getElementById('startbtn').addEventListener('click', (e) => { e.stopPropagation(); this.toggleStart(); });
    document.addEventListener('mousedown', (e) => {
      if (!this.start.classList.contains('hidden') && !this.start.contains(e.target) && !e.target.closest('#startbtn')) this.toggleStart(false);
    });
    document.addEventListener('keydown', (e) => this.hotkey(e));
    // Clicking into a web page or Verity (an iframe) doesn't reach this page, so watch for focus moving into one.
    window.addEventListener('blur', () => setTimeout(() => {
      const a = document.activeElement;
      if (!a || a.tagName !== 'IFRAME') return;
      const w = [...WM.wins.values()].find((x) => x.el.contains(a));
      if (w) WM.focus(w);
      this.toggleStart(false);
      document.querySelectorAll('.ctxmenu').forEach((m) => m.remove());
    }));

    this.desktop.addEventListener('mousedown', (e) => { if (!e.target.closest('.dicon')) this.select(null); });
    this.desktop.addEventListener('contextmenu', (e) => {
      if (e.target.closest('.dicon')) return;
      e.preventDefault();
      const dir = HOME + '/Desktop';
      OS.menu(e.clientX, e.clientY, [
        { label: 'New text file', icon: '📄', action: async () => {
          const n = await OS.prompt('New file name', FS.uniqueName(dir, 'New File.txt'));
          if (n) try { FS.write(FS.join(dir, n), ''); Apps.launch('notepad', { path: FS.join(dir, n) }); } catch (er) { OS.toast(er.message, '⚠️'); }
        } },
        { label: 'New folder', icon: '📁', action: async () => {
          const n = await OS.prompt('New folder name', FS.uniqueName(dir, 'New Folder'));
          if (n) try { FS.mkdir(FS.join(dir, n)); } catch (er) { OS.toast(er.message, '⚠️'); }
        } },
        OS.clipboard ? { label: 'Paste', icon: '📋', action: () => Shell.paste(dir) } : null,
        '-',
        { label: 'Open Terminal', icon: '⌨️', action: () => Apps.launch('terminal') },
        { label: 'Open Desktop folder', icon: '🗂️', action: () => Apps.launch('files', { path: dir }) },
        { label: 'Change wallpaper', icon: '🎨', action: () => Apps.launch('settings') },
        { label: 'Next wallpaper', icon: '⏭️', action: () => {
          const i = typeof OS.settings.wallpaper === 'number' ? OS.settings.wallpaper : -1;
          OS.settings.wallpaper = (i + 1) % WALLPAPERS.length; OS.saveSettings();
        } }
      ]);
    });
    this.desktop.addEventListener('dragover', (e) => e.preventDefault());
    this.desktop.addEventListener('drop', (e) => { e.preventDefault(); if (e.dataTransfer.files.length) OS.importFiles(e.dataTransfer.files, HOME + '/Desktop'); });
  },

  // Alt/Option shortcuts use e.code so they also work on a Mac, where Option+T types "†".
  hotkey(e) {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.code;
    if (k === 'Space') { e.preventDefault(); this.toggleStart(); }
    else if (k === 'KeyT') { e.preventDefault(); Apps.launch('terminal'); }
    else if (k === 'KeyW' && WM.active) { e.preventDefault(); WM.close(WM.active); }
    else if (k === 'KeyL') { e.preventDefault(); this.lock(); }
  },

  applyTheme() {
    const s = OS.settings;
    const root = document.documentElement;
    root.style.setProperty('--accent', s.accent || ACCENTS[0]);
    if (s.wallpaper === 'custom' && s.customWallpaper) {
      this.desktop.style.background = `center / cover no-repeat url("${s.customWallpaper}")`;
    } else {
      this.desktop.style.background = WALLPAPERS[s.wallpaper || 0] || WALLPAPERS[0];
    }
  },

  select(icon) {
    this.desktop.querySelectorAll('.dicon.sel').forEach((n) => n.classList.remove('sel'));
    if (icon) icon.classList.add('sel');
  },

  paste(dir) {
    const c = OS.clipboard; if (!c) return;
    try {
      if (!FS.exists(c.path)) throw new Error('The copied item no longer exists');
      const target = FS.join(dir, FS.uniqueName(dir, FS.basename(c.path)));
      if (c.mode === 'cut') { FS.move(c.path, target); OS.clipboard = null; } else FS.copy(c.path, target);
    } catch (e) { OS.toast(e.message, '⚠️'); }
  },

  fileMenu(e, path, after) {
    e.preventDefault();
    const name = FS.basename(path), isDir = FS.isDir(path);
    OS.menu(e.clientX, e.clientY, [
      { label: 'Open', icon: '📂', action: () => OS.openPath(path) },
      !isDir ? { label: 'Open in Notepad', icon: '📝', action: () => Apps.launch('notepad', { path }) } : null,
      '-',
      { label: 'Cut', icon: '✂️', action: () => { OS.clipboard = { mode: 'cut', path }; OS.toast(`Cut ${name}`, '✂️', 1500); } },
      { label: 'Copy', icon: '📋', action: () => { OS.clipboard = { mode: 'copy', path }; OS.toast(`Copied ${name}`, '📋', 1500); } },
      { label: 'Rename', icon: '✏️', action: () => this.rename(path) },
      { label: 'Duplicate', icon: '🧬', action: () => { const [d] = FS.split(path); try { FS.copy(path, FS.join(d, FS.uniqueName(d, name))); } catch (er) { OS.toast(er.message, '⚠️'); } } },
      !isDir ? { label: 'Download to computer', icon: '💾', action: () => OS.download(name, FS.read(path)) } : null,
      '-',
      { label: 'Delete', icon: '🗑️', action: () => this.remove(path).then(after) }
    ]);
  },

  async rename(path) {
    const [dir, name] = FS.split(path);
    const n = await OS.prompt('Rename to', name, 'Rename');
    if (!n || n === name) return;
    if (n.includes('/')) return OS.toast('Names can’t contain “/”', '⚠️');
    try { FS.move(path, FS.join(dir, n)); } catch (e) { OS.toast(e.message, '⚠️'); }
  },

  async remove(path) {
    const name = FS.basename(path);
    const ok = await OS.confirm(`Delete “${name}”?`, FS.isDir(path) ? 'The folder and everything in it will be deleted. This can’t be undone.' : 'This can’t be undone.', 'Delete', true);
    if (ok) try { FS.rm(path); } catch (e) { OS.toast(e.message, '⚠️'); }
  },

  renderDesktop() {
    const icons = [], appIcons = [];
    for (const id of DESKTOP_APPS) {
      const app = Apps.byId[id]; if (!app) continue;
      appIcons.push(this.dicon(app.icon, app.name, () => Apps.launch(id)));
    }
    for (const app of Apps.list.filter((a) => a.installed)) {
      const icon = this.dicon(app.icon, app.name, () => Apps.launch(app.id));
      icon.addEventListener('contextmenu', (e) => {
        e.preventDefault(); this.select(icon);
        OS.menu(e.clientX, e.clientY, [
          { label: 'Open', icon: '📂', action: () => Apps.launch(app.id) },
          { label: 'Manage in App Store', icon: '🛍️', action: () => Apps.launch('settings', { section: 'App Store' }) },
          '-',
          { label: 'Uninstall', icon: '🗑️', action: async () => {
            const rec = AppStore.installed.find((x) => x.id === app.id);
            if (rec && await OS.confirm(`Uninstall ${app.name}?`, 'You can install it again from Settings › App Store.', 'Uninstall', true)) AppStore.uninstall(rec.url);
          } }
        ]);
      });
      appIcons.push(icon);
    }
    let files = [];
    try { files = FS.list(HOME + '/Desktop'); } catch { /* desktop folder removed */ }
    for (const f of files) {
      const icon = this.dicon(OS.fileIcon(f.name, f.type), f.name, () => OS.openPath(f.path));
      icon.addEventListener('contextmenu', (e) => { this.select(icon); this.fileMenu(e, f.path); });
      icons.push(icon);
    }
    this.desktop.replaceChildren(el('div', { class: 'dcol right' }, appIcons, icons));
    // One long word (like "OpenStreetMap") would otherwise break mid-word: shrink its text until it fits.
    requestAnimationFrame(() => this.desktop.querySelectorAll('.dicon-label').forEach((lab) => {
      const words = lab.textContent.split(/\s+/);
      const ctx = (this._measure = this._measure || document.createElement('canvas').getContext('2d'));
      const font = getComputedStyle(lab).fontFamily;
      const room = lab.parentElement.clientWidth - 10; // the icon's width, less its padding
      for (let size = 12; size >= 10; size -= 0.5) {
        ctx.font = `${size}px ${font}`;
        if (words.every((w) => ctx.measureText(w).width <= room) || size === 10) { if (size < 12) lab.style.fontSize = size + 'px'; break; }
      }
    }));
  },

  dicon(glyph, label, open) {
    const n = el('div', { class: 'dicon', tabindex: '0', title: label },
      OS.icon(glyph, 'dicon-glyph'), el('div', { class: 'dicon-label' }, label));
    n.addEventListener('mousedown', () => this.select(n));
    n.addEventListener('dblclick', open);
    n.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
    return n;
  },

  /* ---------- Start menu ---------- */
  buildStart() {
    const search = el('input', { class: 'start-search', placeholder: 'Search apps, files, or the web…', spellcheck: 'false' });
    const body = el('div', { class: 'start-body' });
    const renderApps = () => body.replaceChildren(
      el('div', { class: 'start-section' }, 'Apps'),
      el('div', { class: 'start-grid' }, Apps.list.map((a) => el('button', {
        class: 'start-app', onclick: () => { this.toggleStart(false); Apps.launch(a.id); }
      }, OS.icon(a.icon, 'start-app-icon'), el('span', {}, a.name)))));
    const renderResults = (q) => {
      const ql = q.toLowerCase();
      const results = [];
      Apps.list.filter((a) => a.name.toLowerCase().includes(ql) || (a.keywords || '').includes(ql))
        .forEach((a) => results.push({ icon: a.icon, label: a.name, sub: 'App', go: () => Apps.launch(a.id) }));
      let n = 0;
      FS.walk('/', (p, node) => {
        if (n < 8 && FS.basename(p).toLowerCase().includes(ql)) {
          n++; results.push({ icon: OS.fileIcon(FS.basename(p), node.type), label: FS.basename(p), sub: FS.pretty(FS.split(p)[0]), go: () => OS.openPath(p) });
        }
      });
      if (OS.looksLikeUrl(q)) results.push({ icon: '🌐', label: `Open ${q}`, sub: 'Website', go: () => OS.browse(q.trim()) });
      results.push({ icon: '🔎', label: `Search Verity for “${q}”`, sub: 'Verity', go: () => OS.webSearch(q) });
      body.replaceChildren(el('div', { class: 'start-section' }, 'Results'), el('div', { class: 'start-results' },
        results.map((r, i) => el('button', {
          class: 'start-result' + (i === 0 ? ' first' : ''), onclick: () => { this.toggleStart(false); r.go(); }
        }, OS.icon(r.icon, 'start-result-icon'), el('span', { class: 'start-result-label' }, r.label), el('span', { class: 'start-result-sub' }, r.sub)))));
      this._first = results[0];
    };
    search.addEventListener('input', () => (search.value.trim() ? renderResults(search.value.trim()) : renderApps()));
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && search.value.trim() && this._first) { this.toggleStart(false); this._first.go(); }
      if (e.key === 'Escape') this.toggleStart(false);
    });
    const user = el('span', { class: 'start-user' });
    const foot = el('div', { class: 'start-foot' },
      el('div', { class: 'start-user-wrap', title: 'Account', onclick: () => { this.toggleStart(false); Apps.launch('settings', { section: 'Account' }); } }, this._avatar = el('span', { class: 'avatar' }, '🧑‍🚀'), user),
      el('div', {},
        el('button', { class: 'icon-btn', title: 'Settings', onclick: () => { this.toggleStart(false); Apps.launch('settings'); } }, '⚙️'),
        el('button', { class: 'icon-btn', title: 'Lock (Alt+L)', onclick: () => { this.toggleStart(false); this.lock(); } }, '🔒'),
        el('button', { class: 'icon-btn', title: 'Restart', onclick: () => location.reload() }, '⏻')));
    this.start.append(search, body, foot);
    this._search = search; this._renderApps = renderApps; this._user = user;
    renderApps();
  },

  toggleStart(force) {
    const show = force === undefined ? this.start.classList.contains('hidden') : force;
    this.start.classList.toggle('hidden', !show);
    document.getElementById('startbtn').classList.toggle('on', show);
    if (show) { this._search.value = ''; this._renderApps(); this._user.textContent = OS.account ? OS.account.name : 'Not signed in'; this._avatar.textContent = OS.account ? OS.account.name[0].toUpperCase() : '🧑‍🚀'; this._avatar.classList.toggle('lettered', !!OS.account); setTimeout(() => this._search.focus(), 30); }
  },

  /* ---------- Tray ---------- */
  tray() {
    const clock = document.getElementById('tray-clock');
    const tabs = document.getElementById('tray-tabs');
    const tick = () => {
      const d = new Date();
      clock.replaceChildren(el('div', {}, OS.fmtTime(d)), el('div', { class: 'tray-date' }, d.toLocaleDateString([], { month: 'short', day: 'numeric' })));
      if (!document.getElementById('lock').classList.contains('hidden')) this.renderLock();
    };
    tick(); setInterval(tick, 1000);
    Bus.on('settings', tick);
    clock.addEventListener('click', () => Apps.launch('clock'));
    if (HAS_CHROME && chrome.tabs) {
      const upd = () => chrome.tabs.query({}).then((t) => { tabs.textContent = `🗂️ ${t.length}`; });
      upd();
      chrome.tabs.onCreated.addListener(upd); chrome.tabs.onRemoved.addListener(upd);
      tabs.addEventListener('click', () => Apps.launch('tabs'));
    } else tabs.remove();
  },

  /* ---------- Lock screen ---------- */
  lock() {
    const lk = document.getElementById('lock');
    lk.classList.remove('hidden');
    this.renderLock();
    const unlock = () => { lk.classList.add('hidden'); document.removeEventListener('keydown', unlock, true); lk.removeEventListener('click', unlock); };
    setTimeout(() => { document.addEventListener('keydown', unlock, true); lk.addEventListener('click', unlock); }, 300);
  },
  renderLock() {
    const d = new Date();
    document.getElementById('lock').replaceChildren(
      el('div', { class: 'lock-time' }, OS.fmtTime(d)),
      el('div', { class: 'lock-date' }, d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })),
      el('div', { class: 'lock-hint' }, 'Click or press any key to unlock'));
  }
};
