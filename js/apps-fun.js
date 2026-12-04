'use strict';
/* NebulaOS everyday apps: Calculator, Paint, Snake */

/* ================= Calculator ================= */
Apps.register({
  id: 'calc', name: 'Calculator', icon: '🧮', keywords: 'math',
  launch() {
    const win = WM.open({ appId: 'calc', title: 'Calculator', icon: '🧮', width: 320, height: 470, bodyClass: 'calc' });
    let expr = '', justEval = false;
    const exprEl = el('div', { class: 'calc-expr' });
    const resEl = el('div', { class: 'calc-res' }, '0');
    const preview = () => { exprEl.textContent = expr || ' '; try { resEl.textContent = expr ? fmtNum(MathEval(expr)) : '0'; resEl.classList.remove('err'); } catch { /* incomplete */ } };
    const press = (k) => {
      if (k === 'C') { expr = ''; }
      else if (k === '⌫') { expr = expr.slice(0, -1); }
      else if (k === '=') {
        try { const v = fmtNum(MathEval(expr)); exprEl.textContent = expr + ' ='; resEl.textContent = v; expr = v === 'Error' ? '' : v; justEval = true; return; }
        catch (e) { resEl.textContent = e.message; resEl.classList.add('err'); return; }
      } else {
        if (justEval && /[\d.(a-z]/.test(k[0])) expr = '';
        expr += k;
      }
      justEval = false; preview();
    };
    const keys = [['C', '(', ')', '/'], ['7', '8', '9', '*'], ['4', '5', '6', '-'], ['1', '2', '3', '+'], ['0', '.', '⌫', '='], ['sqrt(', '^', 'pi', '%']];
    const label = { '/': '÷', '*': '×', '-': '−', 'sqrt(': '√', pi: 'π' };
    win.body.append(el('div', { class: 'calc-display' }, exprEl, resEl),
      el('div', { class: 'calc-keys' }, keys.flat().map((k) => el('button', {
        class: 'ck' + (/[\/*\-+=^%]/.test(k) && k.length === 1 ? ' op' : '') + (k === '=' ? ' eq' : '') + (k === 'C' ? ' clr' : ''),
        onclick: () => press(k)
      }, label[k] || k))));
    win.el.addEventListener('keydown', (e) => {
      if (/^[\d.+\-*/()^%]$/.test(e.key)) { e.preventDefault(); press(e.key); }
      else if (e.key === 'Enter' || e.key === '=') { e.preventDefault(); press('='); }
      else if (e.key === 'Backspace') { e.preventDefault(); press('⌫'); }
      else if (e.key === 'Escape') press('C');
    });
    preview();
    return win;
  }
});

/* ================= Paint ================= */
Apps.register({
  id: 'paint', name: 'Paint', icon: '🎨', keywords: 'draw sketch image',
  launch(args) {
    const win = WM.open({ appId: 'paint', title: 'Paint', icon: '🎨', width: 900, height: 580, bodyClass: 'paint' });
    let path = args.path || null, tool = 'pen', color = '#7c5cff', size = 6, dirty = false;
    const canvas = el('canvas', { class: 'paint-canvas', width: 1000, height: 640 });
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const undo = [];
    const blank = () => { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); };
    blank();
    const snapshot = () => { undo.push(ctx.getImageData(0, 0, canvas.width, canvas.height)); if (undo.length > 30) undo.shift(); };
    const title = () => win.setTitle(`${dirty ? '● ' : ''}${path ? FS.basename(path) : 'Untitled'} — Paint`);

    if (path) {
      try {
        const src = FS.read(path);
        const img = new Image();
        img.onload = () => {
          canvas.width = Math.min(img.width, 3000); canvas.height = Math.min(img.height, 3000);
          blank(); ctx.drawImage(img, 0, 0);
        };
        img.src = src.startsWith('data:') ? src : 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src);
      } catch (e) { OS.toast(e.message, '⚠️'); path = null; }
    }

    const swatches = ['#000000', '#ffffff', '#ef4444', '#f59e0b', '#facc15', '#22c55e', '#14b8a6', '#38bdf8', '#7c5cff', '#ec4899', '#8b5a2b', '#6b7280'];
    const colorIn = el('input', { type: 'color', value: color, title: 'Custom color' });
    colorIn.addEventListener('input', () => { color = colorIn.value; });
    const sizeIn = el('input', { type: 'range', min: '1', max: '60', value: String(size), title: 'Brush size' });
    sizeIn.addEventListener('input', () => { size = +sizeIn.value; });
    const toolBtns = {};
    const pickTool = (t) => { tool = t; Object.entries(toolBtns).forEach(([k, b]) => b.classList.toggle('on', k === t)); };
    const tools = [['pen', '✏️', 'Pen'], ['eraser', '🧽', 'Eraser'], ['line', '📏', 'Line'], ['rect', '⬛', 'Rectangle'], ['circle', '⚪', 'Ellipse'], ['fill', '🪣', 'Fill']];

    const save = async (as) => {
      if (!path || as || !/\.png$/i.test(path)) {
        const p = await OS.prompt('Save image as', path ? FS.pretty(path).replace(/\.[^.]+$/, '.png') : '~/Pictures/drawing.png', 'Save');
        if (!p) return;
        path = FS.resolve(p.endsWith('.png') ? p : p + '.png');
      }
      try { FS.write(path, canvas.toDataURL('image/png')); dirty = false; title(); OS.toast(`Saved ${FS.basename(path)}`, '💾', 1500); }
      catch (e) { OS.toast(e.message, '⚠️'); }
    };

    win.body.append(
      el('div', { class: 'toolbar paint-tools' },
        tools.map(([id, g, t]) => (toolBtns[id] = el('button', { class: 'tb' + (id === tool ? ' on' : ''), title: t, onclick: () => pickTool(id) }, g))),
        el('span', { class: 'sep' }),
        swatches.map((c) => el('button', { class: 'swatch', style: { background: c }, title: c, onclick: () => { color = c; colorIn.value = c; } })),
        colorIn, sizeIn,
        el('span', { class: 'spacer' }),
        el('button', { class: 'tb', title: 'Undo (Ctrl+Z)', onclick: () => doUndo() }, '↶'),
        el('button', { class: 'tb', title: 'Clear', onclick: () => { snapshot(); blank(); dirty = true; title(); } }, '🗑️'),
        el('button', { class: 'tb', onclick: () => save(false) }, 'Save'),
        el('button', { class: 'tb', onclick: () => OS.download((path ? FS.basename(path) : 'drawing.png'), canvas.toDataURL('image/png')) }, '💾')),
      el('div', { class: 'paint-stage' }, canvas));

    const doUndo = () => { const s = undo.pop(); if (s) { if (s.width !== canvas.width || s.height !== canvas.height) { canvas.width = s.width; canvas.height = s.height; } ctx.putImageData(s, 0, 0); } };
    const pos = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height]; };
    let drawing = false, start = null, base = null, last = null;

    const floodFill = (x, y) => {
      x = Math.floor(x); y = Math.floor(y);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height); const d = img.data; const W = canvas.width, H = canvas.height;
      const i0 = (y * W + x) * 4; const target = [d[i0], d[i0 + 1], d[i0 + 2], d[i0 + 3]];
      const c = parseInt(color.slice(1), 16); const fill = [(c >> 16) & 255, (c >> 8) & 255, c & 255, 255];
      if (target.every((v, i) => v === fill[i])) return;
      const seen = new Uint8Array(W * H);
      const match = (i) => !seen[i >> 2] && Math.abs(d[i] - target[0]) + Math.abs(d[i + 1] - target[1]) + Math.abs(d[i + 2] - target[2]) + Math.abs(d[i + 3] - target[3]) < 40;
      const stack = [[x, y]];
      while (stack.length) {
        let [cx, cy] = stack.pop();
        let i = (cy * W + cx) * 4;
        while (cx >= 0 && match(i)) { cx--; i -= 4; }
        cx++; i += 4;
        let up = false, down = false;
        while (cx < W && match(i)) {
          d[i] = fill[0]; d[i + 1] = fill[1]; d[i + 2] = fill[2]; d[i + 3] = 255; seen[i >> 2] = 1;
          if (cy > 0) { const m = match(i - W * 4); if (m && !up) { stack.push([cx, cy - 1]); up = true; } else if (!m) up = false; }
          if (cy < H - 1) { const m = match(i + W * 4); if (m && !down) { stack.push([cx, cy + 1]); down = true; } else if (!m) down = false; }
          cx++; i += 4;
        }
      }
      ctx.putImageData(img, 0, 0);
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      snapshot(); dirty = true; title();
      const [x, y] = pos(e);
      if (tool === 'fill') { floodFill(x, y); return; }
      drawing = true; start = [x, y]; last = [x, y];
      base = ctx.getImageData(0, 0, canvas.width, canvas.height);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      if (tool === 'pen' || tool === 'eraser') { ctx.beginPath(); ctx.fillStyle = tool === 'eraser' ? '#fff' : color; ctx.arc(x, y, size / 2, 0, Math.PI * 2); ctx.fill(); }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      const [x, y] = pos(e);
      ctx.strokeStyle = tool === 'eraser' ? '#fff' : color; ctx.lineWidth = tool === 'eraser' ? size * 2 : size;
      if (tool === 'pen' || tool === 'eraser') { ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(x, y); ctx.stroke(); last = [x, y]; return; }
      ctx.putImageData(base, 0, 0);
      ctx.beginPath();
      if (tool === 'line') { ctx.moveTo(...start); ctx.lineTo(x, y); }
      if (tool === 'rect') ctx.rect(start[0], start[1], x - start[0], y - start[1]);
      if (tool === 'circle') ctx.ellipse((start[0] + x) / 2, (start[1] + y) / 2, Math.abs(x - start[0]) / 2, Math.abs(y - start[1]) / 2, 0, 0, Math.PI * 2);
      if (e.shiftKey && tool !== 'line') { ctx.fillStyle = color; ctx.fill(); } else ctx.stroke();
    });
    canvas.addEventListener('pointerup', () => { drawing = false; });
    win.el.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); doUndo(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(e.shiftKey); }
    });
    win.beforeClose = async () => !dirty || OS.confirm('Close without saving your drawing?', 'Unsaved changes will be lost.', 'Discard', true);
    title();
    return win;
  }
});

/* ================= Snake ================= */
Apps.register({
  id: 'snake', name: 'Snake', icon: '🐍', keywords: 'game play',
  launch() {
    const win = WM.open({ appId: 'snake', title: 'Snake', icon: '🐍', width: 440, height: 520, bodyClass: 'snake' });
    const N = 20, CELL = 20;
    const canvas = el('canvas', { width: N * CELL, height: N * CELL, class: 'snake-canvas' });
    const ctx = canvas.getContext('2d');
    const scoreEl = el('span', {}), bestEl = el('span', {});
    win.body.append(el('div', { class: 'snake-head' }, scoreEl, bestEl), canvas,
      el('div', { class: 'dim small center' }, 'Arrow keys / WASD to steer · Space to pause'));
    let snake, dir, nextDir, food, score, alive, paused, best = 0, loop = null;
    Store.get('nebula.snake.best', 0).then((b) => { best = b; hud(); });
    const hud = () => { scoreEl.textContent = `Score ${score}`; bestEl.textContent = `Best ${best}`; };
    const place = () => { do { food = [Math.floor(Math.random() * N), Math.floor(Math.random() * N)]; } while (snake.some((s) => s[0] === food[0] && s[1] === food[1])); };
    const reset = () => { snake = [[10, 10], [9, 10], [8, 10]]; dir = [1, 0]; nextDir = dir; score = 0; alive = true; paused = false; place(); hud(); schedule(); };
    const schedule = () => { clearInterval(loop); loop = setInterval(step, Math.max(55, 130 - score * 3)); };
    const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#7c5cff';
    const draw = () => {
      ctx.fillStyle = '#0d1117'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#161b22';
      for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) if ((x + y) % 2) ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
      ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(food[0] * CELL + CELL / 2, food[1] * CELL + CELL / 2, CELL / 2.6, 0, Math.PI * 2); ctx.fill();
      snake.forEach((s, i) => { ctx.fillStyle = i ? accent() : '#ffffff'; ctx.beginPath(); ctx.roundRect(s[0] * CELL + 1, s[1] * CELL + 1, CELL - 2, CELL - 2, 5); ctx.fill(); });
      if (!alive || paused) {
        ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = '600 26px system-ui';
        ctx.fillText(alive ? 'Paused' : 'Game over', canvas.width / 2, canvas.height / 2 - 6);
        ctx.font = '15px system-ui'; ctx.fillText(alive ? 'Press Space' : 'Press Space or click to play again', canvas.width / 2, canvas.height / 2 + 22);
      }
    };
    function step() {
      if (!alive || paused || win.minimized) return;
      dir = nextDir;
      const h = [snake[0][0] + dir[0], snake[0][1] + dir[1]];
      if (h[0] < 0 || h[1] < 0 || h[0] >= N || h[1] >= N || snake.some((s) => s[0] === h[0] && s[1] === h[1])) {
        alive = false; clearInterval(loop);
        if (score > best) { best = score; Store.set('nebula.snake.best', best); OS.toast(`New high score: ${best}!`, '🏆'); }
        hud(); draw(); return;
      }
      snake.unshift(h);
      if (h[0] === food[0] && h[1] === food[1]) { score++; hud(); place(); schedule(); } else snake.pop();
      draw();
    }
    win.el.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      const map = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
      if (map[k]) { e.preventDefault(); const [x, y] = map[k]; if (x !== -dir[0] || y !== -dir[1]) nextDir = [x, y]; }
      if (k === ' ') { e.preventDefault(); if (!alive) reset(); else { paused = !paused; draw(); } }
    });
    canvas.addEventListener('click', () => { if (!alive) reset(); win.el.focus(); });
    win.onClose(() => clearInterval(loop));
    reset(); draw();
    win.el.focus();
    return win;
  }
});
