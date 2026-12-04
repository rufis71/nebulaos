'use strict';
/* NebulaOS apps that drive Chrome itself: Tabs, Bookmarks, History, System Monitor, Clock */

const needChrome = (win, api) => {
  if (HAS_CHROME && chrome[api]) return true;
  win.body.append(el('div', { class: 'empty' }, `This app needs the Chrome “${api}” API. Load NebulaOS as an extension to use it.`));
  return false;
};
const siteIcon = (u, fav) => fav && /^https?:|^data:/.test(fav)
  ? el('img', { class: 'fav', src: fav, alt: '', onerror: function () { this.replaceWith(el('span', { class: 'fav' }, '🌐')); } })
  : el('span', { class: 'fav' }, '🌐');
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

/* ================= Tabs ================= */
Apps.register({
  id: 'tabs', name: 'Tabs', icon: '🗂️', singleton: true, keywords: 'tab manager chrome windows',
  launch() {
    const win = WM.open({ appId: 'tabs', title: 'Tab Manager', icon: '🗂️', width: 640, height: 480, bodyClass: 'listapp' });
    if (!needChrome(win, 'tabs')) return win;
    const filter = el('input', { class: 'input', placeholder: 'Filter tabs…', spellcheck: 'false' });
    const list = el('div', { class: 'list' });
    const status = el('div', { class: 'statusbar' });
    win.body.append(el('div', { class: 'toolbar' }, filter,
      el('button', { class: 'tb', onclick: async () => { const u = await OS.prompt('Open URL in a new tab', 'https://'); if (u) OS.openUrl(u); } }, '＋ New tab'),
      el('button', { class: 'tb', title: 'Close duplicate tabs', onclick: async () => {
        const seen = new Set(); const dupes = [];
        (await chrome.tabs.query({})).forEach((t) => (seen.has(t.url) ? dupes.push(t.id) : seen.add(t.url)));
        if (!dupes.length) return OS.toast('No duplicate tabs', '✨');
        if (await OS.confirm(`Close ${dupes.length} duplicate tab${dupes.length > 1 ? 's' : ''}?`)) chrome.tabs.remove(dupes);
      } }, '🧹 Dedupe')), list, status);

    const render = async () => {
      const q = filter.value.toLowerCase();
      const all = await chrome.tabs.query({});
      const me = await chrome.tabs.getCurrent();
      const tabs = all.filter((t) => !q || (t.title + ' ' + t.url).toLowerCase().includes(q));
      const byWin = {};
      tabs.forEach((t) => (byWin[t.windowId] = byWin[t.windowId] || []).push(t));
      list.replaceChildren(...Object.entries(byWin).flatMap(([wid, ts], wi) => [
        el('div', { class: 'list-head' }, `Window ${wi + 1} · ${ts.length} tab${ts.length > 1 ? 's' : ''}`),
        ...ts.map((t) => el('div', { class: 'list-row' + (t.active ? ' on' : ''), onclick: () => { chrome.tabs.update(t.id, { active: true }); chrome.windows.update(t.windowId, { focused: true }); } },
          siteIcon(t.url, t.favIconUrl),
          el('div', { class: 'list-main' }, el('div', { class: 'list-title' }, (me && me.id === t.id ? '🪐 ' : '') + (t.title || t.url)), el('div', { class: 'list-sub' }, t.url)),
          el('button', { class: 'mini' + (t.pinned ? ' on' : ''), title: t.pinned ? 'Unpin' : 'Pin', onclick: (e) => { e.stopPropagation(); chrome.tabs.update(t.id, { pinned: !t.pinned }); } }, '📌'),
          el('button', { class: 'mini' + (t.mutedInfo && t.mutedInfo.muted ? ' on' : ''), title: 'Mute', onclick: (e) => { e.stopPropagation(); chrome.tabs.update(t.id, { muted: !(t.mutedInfo && t.mutedInfo.muted) }); } }, t.audible ? '🔊' : '🔇'),
          me && me.id === t.id ? null : el('button', { class: 'mini', title: 'Close tab', onclick: (e) => { e.stopPropagation(); chrome.tabs.remove(t.id); } }, '✕')))
      ]));
      status.textContent = `${all.length} tabs open`;
    };
    filter.addEventListener('input', render);
    let t; const soon = () => { clearTimeout(t); t = setTimeout(render, 150); };
    const evs = ['onCreated', 'onRemoved', 'onUpdated', 'onActivated', 'onMoved'];
    evs.forEach((ev) => chrome.tabs[ev].addListener(soon));
    win.onClose(() => evs.forEach((ev) => chrome.tabs[ev].removeListener(soon)));
    render();
    return win;
  }
});

/* ================= Bookmarks ================= */
Apps.register({
  id: 'bookmarks', name: 'Bookmarks', icon: '⭐', singleton: true, keywords: 'favorites',
  launch() {
    const win = WM.open({ appId: 'bookmarks', title: 'Bookmarks', icon: '⭐', width: 620, height: 480, bodyClass: 'listapp' });
    if (!needChrome(win, 'bookmarks')) return win;
    const search = el('input', { class: 'input', placeholder: 'Search bookmarks…', spellcheck: 'false' });
    const list = el('div', { class: 'list' });
    const open = new Set(['1']);
    win.body.append(el('div', { class: 'toolbar' }, search,
      el('button', { class: 'tb', onclick: async () => {
        const url = await OS.prompt('Bookmark URL', 'https://'); if (!url) return;
        const title = await OS.prompt('Name', host(url)); if (title == null) return;
        await chrome.bookmarks.create({ parentId: '1', title, url: /^[a-z]+:/i.test(url) ? url : 'https://' + url });
        OS.toast('Bookmark added to the bookmarks bar', '⭐'); render();
      } }, '＋ Add')), list);
    const row = (b, depth) => b.url
      ? el('div', { class: 'list-row', style: { paddingLeft: 12 + depth * 18 + 'px' }, onclick: () => OS.browse(b.url) },
        el('span', { class: 'fav' }, '🔖'), el('div', { class: 'list-main' }, el('div', { class: 'list-title' }, b.title || b.url), el('div', { class: 'list-sub' }, host(b.url))))
      : el('div', { class: 'list-row folder', style: { paddingLeft: 12 + depth * 18 + 'px' }, onclick: () => { open.has(b.id) ? open.delete(b.id) : open.add(b.id); render(); } },
        el('span', { class: 'fav' }, open.has(b.id) ? '📂' : '📁'), el('div', { class: 'list-title' }, b.title || 'Bookmarks'));
    const walk = (nodes, depth, outArr) => nodes.forEach((b) => { outArr.push(row(b, depth)); if (!b.url && open.has(b.id) && b.children) walk(b.children, depth + 1, outArr); });
    async function render() {
      const q = search.value.trim();
      if (q) {
        const res = (await chrome.bookmarks.search(q)).filter((b) => b.url);
        list.replaceChildren(...(res.length ? res.map((b) => row(b, 0)) : [el('div', { class: 'empty' }, 'No matches')]));
      } else {
        const [root] = await chrome.bookmarks.getTree();
        const rows = []; walk(root.children, 0, rows); list.replaceChildren(...rows);
      }
    }
    search.addEventListener('input', render);
    render();
    return win;
  }
});

/* ================= History ================= */
Apps.register({
  id: 'history', name: 'History', icon: '🕘', singleton: true, keywords: 'recent visited',
  launch() {
    const win = WM.open({ appId: 'history', title: 'History', icon: '🕘', width: 620, height: 480, bodyClass: 'listapp' });
    if (!needChrome(win, 'history')) return win;
    const search = el('input', { class: 'input', placeholder: 'Search history…', spellcheck: 'false' });
    const list = el('div', { class: 'list' });
    win.body.append(el('div', { class: 'toolbar' }, search), list);
    const render = async () => {
      const items = await chrome.history.search({ text: search.value, startTime: 0, maxResults: 300 });
      let day = '';
      const rows = [];
      items.forEach((h) => {
        const d = new Date(h.lastVisitTime).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
        if (d !== day) { day = d; rows.push(el('div', { class: 'list-head' }, d)); }
        rows.push(el('div', { class: 'list-row', onclick: () => OS.browse(h.url) },
          el('span', { class: 'list-time' }, OS.fmtTime(new Date(h.lastVisitTime))),
          el('div', { class: 'list-main' }, el('div', { class: 'list-title' }, h.title || h.url), el('div', { class: 'list-sub' }, host(h.url)))));
      });
      list.replaceChildren(...(rows.length ? rows : [el('div', { class: 'empty' }, 'Nothing found')]));
    };
    let t; search.addEventListener('input', () => { clearTimeout(t); t = setTimeout(render, 200); });
    render();
    return win;
  }
});

/* ================= System Monitor ================= */
Apps.register({
  id: 'monitor', name: 'System Monitor', icon: '📊', singleton: true, keywords: 'task manager cpu memory performance',
  launch() {
    const win = WM.open({ appId: 'monitor', title: 'System Monitor', icon: '📊', width: 560, height: 500, bodyClass: 'monitor' });
    const wrap = el('div', { class: 'mon' });
    win.body.append(wrap);
    const bar = (pct, label, sub) => el('div', { class: 'mon-item' },
      el('div', { class: 'mon-label' }, el('span', {}, label), el('span', {}, sub)),
      el('div', { class: 'meter' }, el('div', { style: { width: Math.max(0, Math.min(100, pct)).toFixed(1) + '%' } })));
    let prev = null;
    const hist = [];
    const spark = el('canvas', { class: 'spark', width: 500, height: 70 });
    const drawSpark = () => {
      const c = spark.getContext('2d'); const W = spark.width, H = spark.height;
      c.clearRect(0, 0, W, H);
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#7c5cff';
      c.strokeStyle = accent; c.lineWidth = 2; c.beginPath();
      hist.forEach((v, i) => { const x = W - (hist.length - 1 - i) * (W / 59); const y = H - (v / 100) * (H - 4) - 2; i ? c.lineTo(x, y) : c.moveTo(x, y); });
      c.stroke();
      c.lineTo(W, H); c.lineTo(W - (hist.length - 1) * (W / 59), H); c.closePath();
      c.globalAlpha = 0.15; c.fillStyle = accent; c.fill(); c.globalAlpha = 1;
    };
    const tick = async () => {
      const parts = [];
      if (HAS_CHROME && chrome.system && chrome.system.cpu) {
        const cpu = await chrome.system.cpu.getInfo();
        const per = cpu.processors.map((p, i) => {
          const u = p.usage, q = prev && prev[i];
          const total = q ? u.total - q.total : u.total, idle = q ? u.idle - q.idle : u.idle;
          return total > 0 ? 100 * (1 - idle / total) : 0;
        });
        prev = cpu.processors.map((p) => p.usage);
        const avg = per.reduce((a, b) => a + b, 0) / per.length;
        hist.push(avg); if (hist.length > 60) hist.shift();
        parts.push(el('h3', {}, 'Processor'), el('div', { class: 'dim small' }, `${cpu.modelName} · ${cpu.numOfProcessors} threads · ${cpu.archName}`),
          bar(avg, 'Total CPU', avg.toFixed(0) + '%'), spark,
          el('div', { class: 'cores' }, per.map((v, i) => el('div', { class: 'core', title: `Core ${i + 1}: ${v.toFixed(0)}%` }, el('div', { style: { height: v.toFixed(0) + '%' } })))));
        drawSpark();
      } else parts.push(el('div', { class: 'dim' }, 'CPU info needs the system.cpu permission (load as an extension).'));
      if (HAS_CHROME && chrome.system && chrome.system.memory) {
        const m = await chrome.system.memory.getInfo();
        const used = m.capacity - m.availableCapacity;
        parts.push(el('h3', {}, 'Memory'), bar(100 * used / m.capacity, 'RAM in use', `${(used / 2 ** 30).toFixed(1)} / ${(m.capacity / 2 ** 30).toFixed(1)} GB`));
      }
      const bytes = await Store.bytesUsed();
      parts.push(el('h3', {}, 'NebulaOS'),
        el('div', { class: 'row' }, el('span', {}, 'Open windows'), String(WM.wins.size)),
        el('div', { class: 'row' }, el('span', {}, 'Disk used'), OS.fmtSize(bytes)),
        el('div', { class: 'row' }, el('span', {}, 'Uptime'), fmtDur(performance.now())));
      if (HAS_CHROME && chrome.tabs) parts.push(el('div', { class: 'row' }, el('span', {}, 'Chrome tabs'), String((await chrome.tabs.query({})).length)));
      parts.push(el('h3', {}, 'Running apps'), ...[...WM.wins.values()].map((w) => el('div', { class: 'row' },
        el('span', { class: 'mon-app' }, OS.icon(w.icon, 'mon-ico'), w.title), el('button', { class: 'mini', onclick: () => WM.close(w) }, 'End task'))));
      wrap.replaceChildren(...parts);
    };
    tick();
    const iv = setInterval(tick, 1500);
    win.onClose(() => clearInterval(iv));
    return win;
  }
});
function fmtDur(ms) { const s = Math.floor(ms / 1000); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return `${h}h ${m}m ${s % 60}s`; }

/* ================= Clock ================= */
Apps.register({
  id: 'clock', name: 'Clock', icon: '⏰', singleton: true, keywords: 'alarm timer stopwatch reminder',
  launch() {
    const win = WM.open({ appId: 'clock', title: 'Clock', icon: '⏰', width: 480, height: 470, bodyClass: 'clock' });
    const tabsEl = el('div', { class: 'seg' });
    const pane = el('div', { class: 'clock-pane' });
    win.body.append(tabsEl, pane);
    let iv = null;
    const sw = Clock.sw;
    const views = {
      Clock() {
        const t = el('div', { class: 'big-time' }), d = el('div', { class: 'dim' });
        const zones = [['New York', 'America/New_York'], ['London', 'Europe/London'], ['Tokyo', 'Asia/Tokyo'], ['Sydney', 'Australia/Sydney']];
        const zl = el('div', { class: 'zones' });
        const upd = () => {
          const n = new Date(); t.textContent = OS.fmtTime(n, true);
          d.textContent = n.toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
          zl.replaceChildren(...zones.map(([name, tz]) => el('div', { class: 'row' }, el('span', {}, name),
            n.toLocaleTimeString([], { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: !OS.settings.clock24 }))));
        };
        upd(); iv = setInterval(upd, 1000);
        return [t, d, zl];
      },
      Stopwatch() {
        const t = el('div', { class: 'big-time mono' });
        const laps = el('div', { class: 'laps' });
        const fmt = (ms) => `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${String(Math.floor(ms / 10) % 100).padStart(2, '0')}`;
        const now = () => sw.acc + (sw.start ? Date.now() - sw.start : 0);
        const btns = el('div', { class: 'btn-row center' });
        const draw = () => {
          btns.replaceChildren(
            el('button', { class: 'btn primary', onclick: () => { if (sw.start) { sw.acc = now(); sw.start = 0; } else sw.start = Date.now(); draw(); } }, sw.start ? 'Pause' : 'Start'),
            el('button', { class: 'btn', onclick: () => { if (sw.start) { sw.laps.unshift(now()); } else { sw.acc = 0; sw.laps = []; } draw(); } }, sw.start ? 'Lap' : 'Reset'));
          laps.replaceChildren(...sw.laps.map((l, i) => el('div', { class: 'row' }, el('span', {}, `Lap ${sw.laps.length - i}`), fmt(l))));
        };
        const upd = () => { t.textContent = fmt(now()); };
        upd(); draw(); iv = setInterval(upd, 31);
        return [t, btns, laps];
      },
      Reminders() {
        const label = el('input', { class: 'input', placeholder: 'What should I remind you about?' });
        const mins = el('input', { class: 'input small-num', type: 'number', min: '1', value: '10' });
        const list = el('div', { class: 'laps' });
        const render = async () => {
          const all = await Clock.list();
          list.replaceChildren(...(all.length ? all.map((a) => el('div', { class: 'row' },
            el('span', {}, `🔔 ${a.label}`),
            el('span', {}, el('span', { class: 'dim' }, OS.fmtTime(new Date(a.when)) + '  '), el('button', { class: 'mini', onclick: async () => { await Clock.cancel(a.name); render(); } }, 'Cancel'))))
            : [el('div', { class: 'empty' }, 'No reminders set')]));
        };
        const add = async () => {
          const m = parseFloat(mins.value);
          if (!(m > 0)) return OS.toast('Enter a number of minutes', '⚠️');
          await Clock.add(label.value.trim() || 'Reminder', m);
          label.value = ''; render();
          OS.toast(`Reminder set for ${m} min from now`, '⏰');
        };
        label.addEventListener('keydown', (e) => e.key === 'Enter' && add());
        render(); iv = setInterval(render, 15000);
        return [
          el('div', { class: 'remind-form' }, label, el('span', { class: 'dim' }, 'in'), mins, el('span', { class: 'dim' }, 'min'), el('button', { class: 'btn primary', onclick: add }, 'Set')),
          el('div', { class: 'dim small' }, HAS_CHROME && chrome.alarms ? 'Reminders use Chrome alarms, so they pop up as system notifications even if NebulaOS is closed.' : 'Reminders only work while this page is open.'),
          list];
      }
    };
    let current = 'Clock';
    const show = (name) => {
      clearInterval(iv); current = name;
      tabsEl.replaceChildren(...Object.keys(views).map((k) => el('button', { class: k === name ? 'on' : '', onclick: () => show(k) }, k)));
      pane.replaceChildren(...views[name]());
    };
    win.onClose(() => clearInterval(iv));
    Clock.refresh = () => { if (WM.find('clock') && current === 'Reminders') show('Reminders'); };
    show('Clock');
    return win;
  }
});

const Clock = {
  sw: { start: 0, acc: 0, laps: [] },
  local: [],
  async add(label, minutes) {
    const name = `nebula:${Date.now()}:${label}`;
    if (HAS_CHROME && chrome.alarms) await chrome.alarms.create(name, { delayInMinutes: minutes });
    else {
      const when = Date.now() + minutes * 60000;
      const t = setTimeout(() => { OS.toast(label, '⏰', 10000); this.local = this.local.filter((a) => a.name !== name); }, minutes * 60000);
      this.local.push({ name, when, t });
    }
  },
  async list() {
    const parse = (name, when) => ({ name, when, label: name.split(':').slice(2).join(':') });
    if (HAS_CHROME && chrome.alarms) return (await chrome.alarms.getAll()).filter((a) => a.name.startsWith('nebula:')).map((a) => parse(a.name, a.scheduledTime)).sort((a, b) => a.when - b.when);
    return this.local.map((a) => parse(a.name, a.when));
  },
  async cancel(name) {
    if (HAS_CHROME && chrome.alarms) await chrome.alarms.clear(name);
    else { const a = this.local.find((x) => x.name === name); if (a) clearTimeout(a.t); this.local = this.local.filter((x) => x.name !== name); }
  },
  listen() {
    if (HAS_CHROME && chrome.alarms) chrome.alarms.onAlarm.addListener((a) => {
      if (!a.name.startsWith('nebula:')) return;
      OS.toast(a.name.split(':').slice(2).join(':'), '⏰', 10000);
      if (this.refresh) this.refresh();
    });
  }
};
