'use strict';
/* NebulaOS window manager */

const WM = {
  z: 100,
  seq: 0,
  wins: new Map(),
  active: null,
  layer: null,
  bar: null,

  init(layer, bar) { this.layer = layer; this.bar = bar; },

  open(opts) {
    const id = ++this.seq;
    const area = this.layer.getBoundingClientRect();
    const w = Math.min(opts.width || 640, area.width - 20);
    const h = Math.min(opts.height || 440, area.height - 20);
    const off = (this.wins.size % 8) * 26;
    const x = Math.max(8, (area.width - w) / 2 - 90 + off);
    const y = Math.max(8, (area.height - h) / 2 - 50 + off);

    const win = {
      id, appId: opts.appId, icon: opts.icon || '🪟', title: opts.title || 'Window',
      minimized: false, maximized: false, cleanup: [], beforeClose: null,
      onClose(fn) { this.cleanup.push(fn); },
      setTitle: (t) => { win.title = t; titleEl.textContent = t; this.renderBar(); },
      close: () => this.close(win),
      focus: () => this.focus(win)
    };

    const titleEl = el('span', { class: 'win-title' }, win.title);
    const button = (cls, label, glyph, fn) => el('button', {
      class: 'win-btn ' + cls, title: label,
      onpointerdown: (e) => e.stopPropagation(),
      onclick: (e) => { e.stopPropagation(); fn(); }
    }, glyph);
    const head = el('div', { class: 'win-head' },
      OS.icon(win.icon, 'win-icon'), titleEl,
      el('div', { class: 'win-btns' },
        button('min', 'Minimize', '—', () => this.minimize(win)),
        button('max', 'Maximize', '▢', () => this.toggleMax(win)),
        button('close', 'Close', '✕', () => this.close(win))));
    const body = el('div', { class: 'win-body' + (opts.bodyClass ? ' ' + opts.bodyClass : '') });
    const grip = el('div', { class: 'win-resize' });
    const root = el('div', {
      class: 'window opening', tabindex: '-1',
      style: { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' }
    }, head, body, grip);

    win.el = root; win.body = body; win.head = head;
    this.layer.append(root);
    requestAnimationFrame(() => root.classList.remove('opening'));
    this.wins.set(id, win);

    root.addEventListener('pointerdown', () => this.focus(win), true);
    head.addEventListener('dblclick', () => this.toggleMax(win));
    this._drag(win, head);
    this._resize(win, grip);
    this.focus(win);
    return win;
  },

  _drag(win, head) {
    head.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const root = win.el;
      let sx = e.clientX, sy = e.clientY;
      let ox = root.offsetLeft, oy = root.offsetTop;
      let moved = false;
      head.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
        if (!moved && win.maximized) {
          // pull a maximized window off the top: restore it under the pointer
          const ratio = (ev.clientX) / root.offsetWidth;
          this.toggleMax(win);
          ox = ev.clientX - root.offsetWidth * ratio; oy = 0; sx = ev.clientX; sy = ev.clientY;
        }
        moved = true;
        document.body.classList.add('dragging');
        const area = this.layer.getBoundingClientRect();
        const nx = Math.min(Math.max(ox + ev.clientX - sx, -root.offsetWidth + 80), area.width - 80);
        const ny = Math.min(Math.max(oy + ev.clientY - sy, 0), area.height - 40);
        root.style.left = nx + 'px'; root.style.top = ny + 'px';
      };
      const up = (ev) => {
        head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up);
        document.body.classList.remove('dragging');
        if (moved && ev.clientY <= 2) this.toggleMax(win, true); // drop on top edge to maximize
      };
      head.addEventListener('pointermove', move); head.addEventListener('pointerup', up);
    });
  },

  _resize(win, grip) {
    grip.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (win.maximized) return;
      const root = win.el, sx = e.clientX, sy = e.clientY, w = root.offsetWidth, h = root.offsetHeight;
      grip.setPointerCapture(e.pointerId);
      document.body.classList.add('dragging');
      const move = (ev) => {
        root.style.width = Math.max(300, w + ev.clientX - sx) + 'px';
        root.style.height = Math.max(180, h + ev.clientY - sy) + 'px';
        Bus.emit('resize:' + win.id);
      };
      const up = () => {
        grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up);
        document.body.classList.remove('dragging');
      };
      grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up);
    });
  },

  focus(win) {
    if (this.active === win && !win.minimized) return;
    if (win.minimized) { win.minimized = false; win.el.classList.remove('minimized'); }
    win.el.style.zIndex = ++this.z;
    this.wins.forEach((w) => w.el.classList.toggle('active', w === win));
    this.active = win;
    if (!win.el.contains(document.activeElement)) {
      const f = win.body.querySelector('[autofocus]');
      (f || win.el).focus({ preventScroll: true });
    }
    this.renderBar();
  },

  minimize(win) {
    win.minimized = true;
    win.el.classList.add('minimized');
    win.el.classList.remove('active');
    if (this.active === win) {
      this.active = null;
      const next = [...this.wins.values()].filter((w) => !w.minimized).sort((a, b) => b.el.style.zIndex - a.el.style.zIndex)[0];
      if (next) this.focus(next);
    }
    this.renderBar();
  },

  toggleMax(win, force) {
    win.maximized = force === undefined ? !win.maximized : force;
    win.el.classList.toggle('maximized', win.maximized);
    setTimeout(() => Bus.emit('resize:' + win.id), 220);
  },

  async close(win) {
    if (win.beforeClose && !(await win.beforeClose())) return;
    win.cleanup.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
    win.el.classList.add('closing');
    this.wins.delete(win.id);
    setTimeout(() => win.el.remove(), 160);
    if (this.active === win) {
      this.active = null;
      const next = [...this.wins.values()].filter((w) => !w.minimized).sort((a, b) => b.el.style.zIndex - a.el.style.zIndex)[0];
      if (next) this.focus(next);
    }
    this.renderBar();
  },

  find(appId) { return [...this.wins.values()].find((w) => w.appId === appId); },

  renderBar() {
    this.bar.replaceChildren(...[...this.wins.values()].map((w) => el('button', {
      class: 'task' + (w === this.active ? ' active' : '') + (w.minimized ? ' min' : ''),
      title: w.title,
      onclick: () => (w === this.active && !w.minimized ? this.minimize(w) : this.focus(w)),
      oncontextmenu: (e) => {
        e.preventDefault();
        OS.menu(e.clientX, e.clientY - 90, [
          { label: w.maximized ? 'Restore' : 'Maximize', icon: '▢', action: () => { this.focus(w); this.toggleMax(w); } },
          { label: 'Minimize', icon: '—', action: () => this.minimize(w) },
          '-',
          { label: 'Close', icon: '✕', action: () => this.close(w) }
        ]);
      }
    }, OS.icon(w.icon, 'task-icon'), el('span', { class: 'task-label' }, w.title))));
  }
};
