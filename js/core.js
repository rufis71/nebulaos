'use strict';
/* NebulaOS core: storage, event bus, virtual file system, dialogs, helpers */

const HAS_CHROME = typeof chrome !== 'undefined' && !!(chrome.storage && chrome.storage.local);
const HOME = '/home/user';

const Store = {
  async get(key, def) {
    try {
      if (HAS_CHROME) {
        const r = await chrome.storage.local.get(key);
        return r[key] === undefined ? def : r[key];
      }
      const v = localStorage.getItem(key);
      return v === null ? def : JSON.parse(v);
    } catch (e) { console.warn(e); return def; }
  },
  async set(key, val) {
    try {
      if (HAS_CHROME) await chrome.storage.local.set({ [key]: val });
      else localStorage.setItem(key, JSON.stringify(val));
    } catch (e) { console.warn(e); OS.toast('Storage error: ' + e.message, '⚠️'); }
  },
  async bytesUsed() {
    if (HAS_CHROME && chrome.storage.local.getBytesInUse) return chrome.storage.local.getBytesInUse(null);
    let n = 0; for (const k in localStorage) if (localStorage.hasOwnProperty(k)) n += (localStorage[k] || '').length + k.length;
    return n;
  }
};

const Bus = {
  h: {},
  on(e, f) { (this.h[e] || (this.h[e] = [])).push(f); return () => this.off(e, f); },
  off(e, f) { this.h[e] = (this.h[e] || []).filter((x) => x !== f); },
  emit(e, ...a) { (this.h[e] || []).slice().forEach((f) => { try { f(...a); } catch (err) { console.error(err); } }); }
};

function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (k === 'value') n.value = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    n.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return n;
}

/* ---------------- Virtual file system ---------------- */
const WELCOME = `Welcome to NebulaOS!

This whole desktop lives inside a Chrome extension.

Things to try:
  • Double-click icons on the desktop to open apps
  • Open Terminal and type "help"
  • Drag files from your real computer into the Files app
  • Right-click the desktop for more options
  • Browse and search the web with Verity, the built-in browser
  • Use Tabs, Bookmarks and History to drive Chrome itself
  • Set a reminder in Clock — it pings you even when this tab is closed

Everything you save here is stored in your browser and survives restarts.
`;

const FS = {
  root: null,
  _t: null,
  async init() {
    this.root = await Store.get('nebula.fs', null);
    if (!this.root || this.root.type !== 'dir') { this.root = this.defaultTree(); await this.flush(); }
  },
  defaultTree() {
    const now = Date.now();
    const f = (content) => ({ type: 'file', content, mtime: now });
    const d = (children = {}) => ({ type: 'dir', children, mtime: now });
    return d({
      home: d({
        user: d({
          Desktop: d({ 'Welcome.txt': f(WELCOME) }),
          Documents: d({
            'todo.txt': f('- Try the terminal (type help)\n- Draw something in Paint\n- Beat your Snake high score\n'),
            'ideas.md': f('# Ideas\n\nWrite anything here. Ctrl+S saves.\n')
          }),
          Pictures: d(), Downloads: d(), Music: d()
        })
      }),
      system: d({
        'version.txt': f('NebulaOS 1.0.0\n'),
        'motd.txt': f('Welcome to NebulaOS. Type "help" to see what this shell can do.\n')
      }),
      tmp: d()
    });
  },
  save() { clearTimeout(this._t); this._t = setTimeout(() => this.flush(), 300); Bus.emit('fs'); },
  flush() { clearTimeout(this._t); return Store.set('nebula.fs', this.root); },
  resolve(path, cwd = HOME) {
    if (!path) return cwd;
    path = String(path);
    if (path === '~' || path.startsWith('~/')) path = HOME + path.slice(1);
    const parts = (path.startsWith('/') ? path : cwd + '/' + path).split('/');
    const out = [];
    for (const p of parts) { if (!p || p === '.') continue; if (p === '..') out.pop(); else out.push(p); }
    return '/' + out.join('/');
  },
  split(path) { const i = path.lastIndexOf('/'); return [path.slice(0, i) || '/', path.slice(i + 1)]; },
  join(a, b) { return (a === '/' ? '' : a) + '/' + b; },
  basename(p) { return this.split(p)[1] || '/'; },
  pretty(p) { return p === HOME ? '~' : p.startsWith(HOME + '/') ? '~' + p.slice(HOME.length) : p; },
  get(path) {
    let n = this.root;
    for (const p of path.split('/').filter(Boolean)) {
      if (!n || n.type !== 'dir') return null;
      n = Object.prototype.hasOwnProperty.call(n.children, p) ? n.children[p] : null;
    }
    return n || null;
  },
  exists(p) { return !!this.get(p); },
  isDir(p) { const n = this.get(p); return !!n && n.type === 'dir'; },
  list(path) {
    const n = this.get(path);
    if (!n || n.type !== 'dir') throw new Error(`Not a directory: ${path}`);
    return Object.entries(n.children).map(([name, node]) => ({
      name, path: this.join(path, name), type: node.type, mtime: node.mtime,
      size: node.type === 'file' ? node.content.length : Object.keys(node.children).length
    })).sort((a, b) => a.type === b.type
      ? a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
      : (a.type === 'dir' ? -1 : 1));
  },
  read(path) {
    const n = this.get(path);
    if (!n) throw new Error(`No such file: ${path}`);
    if (n.type !== 'file') throw new Error(`Is a directory: ${path}`);
    return n.content;
  },
  _parent(path) {
    const [dir, name] = this.split(path);
    const p = this.get(dir);
    if (!p || p.type !== 'dir') throw new Error(`No such directory: ${dir}`);
    if (!name) throw new Error('Invalid name');
    return [p, name];
  },
  write(path, content) {
    const [p, name] = this._parent(path);
    const ex = p.children[name];
    if (ex && ex.type === 'dir') throw new Error(`Is a directory: ${path}`);
    p.children[name] = { type: 'file', content: String(content), mtime: Date.now() };
    p.mtime = Date.now();
    this.save();
  },
  mkdir(path, parents = false) {
    if (parents) {
      let cur = '/';
      for (const part of path.split('/').filter(Boolean)) {
        const next = this.join(cur, part);
        const n = this.get(next);
        if (!n) this.get(cur).children[part] = { type: 'dir', children: {}, mtime: Date.now() };
        else if (n.type !== 'dir') throw new Error(`Not a directory: ${next}`);
        cur = next;
      }
    } else {
      const [p, name] = this._parent(path);
      if (p.children[name]) throw new Error(`Already exists: ${path}`);
      p.children[name] = { type: 'dir', children: {}, mtime: Date.now() };
    }
    this.save();
  },
  rm(path) {
    if (path === '/' || path === HOME) throw new Error(`Refusing to remove ${path}`);
    const [p, name] = this._parent(path);
    if (!p.children[name]) throw new Error(`No such file or directory: ${path}`);
    delete p.children[name];
    this.save();
  },
  move(src, dst) {
    const node = this.get(src);
    if (!node) throw new Error(`No such file or directory: ${src}`);
    if (this.isDir(dst)) dst = this.join(dst, this.basename(src));
    if ((dst + '/').startsWith(src + '/')) throw new Error('Cannot move a folder into itself');
    const [p, name] = this._parent(dst);
    if (p.children[name]) throw new Error(`Already exists: ${dst}`);
    const [sp, sn] = this._parent(src);
    delete sp.children[sn];
    p.children[name] = node;
    this.save();
    return dst;
  },
  copy(src, dst) {
    const node = this.get(src);
    if (!node) throw new Error(`No such file or directory: ${src}`);
    if (this.isDir(dst)) dst = this.join(dst, this.basename(src));
    if (node.type === 'dir' && (dst + '/').startsWith(src + '/')) throw new Error('Cannot copy a folder into itself');
    const [p, name] = this._parent(dst);
    if (p.children[name]) throw new Error(`Already exists: ${dst}`);
    p.children[name] = JSON.parse(JSON.stringify(node));
    this.save();
    return dst;
  },
  uniqueName(dir, base) {
    const n = this.get(dir);
    if (!n.children[base]) return base;
    const m = base.match(/^(.*?)(\.[^.]+)?$/);
    for (let i = 2; ; i++) { const c = `${m[1]} (${i})${m[2] || ''}`; if (!n.children[c]) return c; }
  },
  walk(path, fn, depth = 0) {
    const n = this.get(path);
    if (!n || n.type !== 'dir') return;
    for (const [name, node] of Object.entries(n.children)) {
      const p = this.join(path, name);
      fn(p, node, depth);
      if (node.type === 'dir') this.walk(p, fn, depth + 1);
    }
  }
};

/* ---------------- Safe math (no eval) ---------------- */
function MathEval(src) {
  const s = String(src).replace(/\s+/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').toLowerCase();
  let i = 0;
  const fns = { sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, log: Math.log10, ln: Math.log, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil };
  const consts = { pi: Math.PI, e: Math.E };
  function expr() { let v = term(); while (s[i] === '+' || s[i] === '-') { const o = s[i++]; const r = term(); v = o === '+' ? v + r : v - r; } return v; }
  function term() { let v = unary(); while (s[i] === '*' || s[i] === '/' || s[i] === '%') { const o = s[i++]; const r = unary(); v = o === '*' ? v * r : o === '/' ? v / r : v % r; } return v; }
  function unary() { if (s[i] === '-') { i++; return -unary(); } if (s[i] === '+') { i++; return unary(); } return power(); }
  function power() { const b = primary(); if (s[i] === '^') { i++; return Math.pow(b, unary()); } return b; }
  function primary() {
    if (s[i] === '(') { i++; const v = expr(); if (s[i++] !== ')') throw new Error('Missing )'); return v; }
    const id = /^[a-z]+/.exec(s.slice(i));
    if (id) {
      const name = id[0]; i += name.length;
      if (fns[name]) {
        if (s[i++] !== '(') throw new Error(`${name} needs ( )`);
        const v = expr(); if (s[i++] !== ')') throw new Error('Missing )');
        return fns[name](v);
      }
      if (name in consts) return consts[name];
      throw new Error(`Unknown: ${name}`);
    }
    const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/.exec(s.slice(i));
    if (!m) throw new Error('Syntax error');
    i += m[0].length;
    return parseFloat(m[0]);
  }
  if (!s) throw new Error('Empty');
  const v = expr();
  if (i < s.length) throw new Error('Syntax error');
  return v;
}
function fmtNum(v) {
  if (!isFinite(v)) return isNaN(v) ? 'Error' : (v > 0 ? '∞' : '-∞');
  return String(parseFloat(v.toPrecision(12)));
}

/* ---------------- OS services ---------------- */
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|ico)$/i;
const TEXT_EXT = /\.(txt|md|json|js|ts|css|html?|csv|log|py|xml|ya?ml|ini|sh|c|cpp|h|java|rs|go|rb|php|sql|toml)$/i;

const OS = {
  settings: {},
  account: null, // { name, email, created } once the user signs up in Settings › Account

  version: (HAS_CHROME && chrome.runtime && chrome.runtime.getManifest) ? chrome.runtime.getManifest().version : 'dev',
  // App icons are emoji, or 'img:path' for a picture (like the Verity logo).
  icon(glyph, cls = '') {
    if (typeof glyph === 'string' && glyph.startsWith('img:')) return el('img', { class: 'ico ' + cls, src: glyph.slice(4), alt: '', draggable: 'false' });
    return el('span', { class: cls }, glyph);
  },
  iconText(glyph) { return typeof glyph === 'string' && glyph.startsWith('img:') ? '◆' : glyph; },
  clipboard: null,

  fileIcon(name, type) {
    if (type === 'dir') {
      const special = { Desktop: '🖥️', Documents: '📄', Pictures: '🖼️', Downloads: '📥', Music: '🎵' };
      return special[name] || '📁';
    }
    if (IMAGE_EXT.test(name)) return '🖼️';
    if (/\.md$/i.test(name)) return '📝';
    if (/\.(js|ts|py|sh|c|cpp|java|rs|go|rb|php|html?|css|json)$/i.test(name)) return '🧾';
    if (/\.(mp3|wav|ogg|m4a)$/i.test(name)) return '🎵';
    return '📄';
  },
  fmtSize(n) { return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB'; },
  fmtDate(t) { return t ? new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : ''; },
  fmtTime(d = new Date(), secs = false) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: secs ? '2-digit' : undefined, hour12: !this.settings.clock24 });
  },

  toast(msg, icon = '💬', ms = 3500) {
    const t = el('div', { class: 'toast' }, el('span', { class: 'toast-icon' }, icon), el('span', {}, msg));
    document.getElementById('toasts').append(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, ms);
  },

  _modal(build) {
    return new Promise((resolve) => {
      const prev = document.activeElement;
      const overlay = el('div', { class: 'modal-overlay' });
      const done = (v) => { overlay.remove(); document.removeEventListener('keydown', onKey, true); if (prev && prev.focus) prev.focus(); resolve(v); };
      const box = build(done);
      const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
      document.addEventListener('keydown', onKey, true);
      overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) done(null); });
      overlay.append(box);
      document.getElementById('os').append(overlay);
      const f = box.querySelector('input,button.primary'); if (f) { f.focus(); if (f.select) f.select(); }
    });
  },
  prompt(title, def = '', okText = 'OK') {
    return this._modal((done) => {
      const input = el('input', { class: 'input', value: def, spellcheck: 'false' });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(input.value); });
      return el('div', { class: 'modal' }, el('div', { class: 'modal-title' }, title), input,
        el('div', { class: 'modal-btns' },
          el('button', { class: 'btn', onclick: () => done(null) }, 'Cancel'),
          el('button', { class: 'btn primary', onclick: () => done(input.value) }, okText)));
    });
  },
  confirm(title, msg = '', okText = 'OK', danger = false) {
    return this._modal((done) => el('div', { class: 'modal' },
      el('div', { class: 'modal-title' }, title), msg ? el('div', { class: 'modal-msg' }, msg) : null,
      el('div', { class: 'modal-btns' },
        el('button', { class: 'btn', onclick: () => done(false) }, 'Cancel'),
        el('button', { class: 'btn primary' + (danger ? ' danger' : ''), onclick: () => done(true) }, okText)))).then((v) => !!v);
  },

  menu(x, y, items) {
    document.querySelectorAll('.ctxmenu').forEach((m) => m.remove());
    const m = el('div', { class: 'ctxmenu' }, items.filter(Boolean).map((it) => it === '-'
      ? el('div', { class: 'ctx-sep' })
      : el('div', {
        class: 'ctx-item' + (it.disabled ? ' disabled' : ''),
        onclick: () => { if (it.disabled) return; m.remove(); it.action(); }
      }, el('span', { class: 'ctx-icon' }, it.icon || ''), it.label)));
    document.getElementById('os').append(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(x, innerWidth - r.width - 6) + 'px';
    m.style.top = Math.min(y, innerHeight - r.height - 6) + 'px';
    const close = (e) => { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('mousedown', close, true); } };
    setTimeout(() => document.addEventListener('mousedown', close, true));
  },

  openPath(path) {
    const n = FS.get(path);
    if (!n) return this.toast(`Not found: ${path}`, '⚠️');
    if (n.type === 'dir') return Apps.launch('files', { path });
    if (IMAGE_EXT.test(path) || n.content.startsWith('data:image')) return Apps.launch('viewer', { path });
    if (n.content.startsWith('data:') && !TEXT_EXT.test(path)) return Apps.launch('viewer', { path });
    return Apps.launch('notepad', { path });
  },

  // Open a website in a NebulaOS Web window. openUrl() opens a real Chrome tab instead.
  browse(url) { Apps.launch('web', { url: /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : 'https://' + url }); },
  openUrl(url) {
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = 'https://' + url;
    if (HAS_CHROME && chrome.tabs) chrome.tabs.create({ url });
    else window.open(url, '_blank', 'noopener');
  },
  webSearch(text) { Apps.launch('verity', { q: text }); },
  looksLikeUrl(s) { return /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/i.test(s.trim()) && !/\s/.test(s.trim()); },

  download(name, content) {
    const href = content.startsWith('data:') ? content : URL.createObjectURL(new Blob([content], { type: 'text/plain' }));
    const a = el('a', { href, download: name });
    document.body.append(a); a.click(); a.remove();
    if (!content.startsWith('data:')) setTimeout(() => URL.revokeObjectURL(href), 2000);
  },

  importFiles(fileList, dir) {
    const MAX = 15 * 1024 * 1024;
    for (const file of fileList) {
      if (file.size > MAX) { this.toast(`${file.name} is too large (max 15 MB)`, '⚠️'); continue; }
      const r = new FileReader();
      const asText = file.type.startsWith('text') || TEXT_EXT.test(file.name);
      r.onload = () => {
        try { FS.write(FS.join(dir, FS.uniqueName(dir, file.name)), r.result); this.toast(`Imported ${file.name}`, '📥'); }
        catch (e) { this.toast(e.message, '⚠️'); }
      };
      asText ? r.readAsText(file) : r.readAsDataURL(file);
    }
  },

  async saveSettings() { await Store.set('nebula.settings', this.settings); Bus.emit('settings'); }
};
