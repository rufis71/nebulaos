'use strict';
/* NebulaOS system apps: Files, Notepad, Terminal, Image Viewer, Settings */

/* ================= Files ================= */
Apps.register({
  id: 'files', name: 'Files', icon: '📁', keywords: 'explorer finder folder',
  launch(args) {
    let cwd = args.path && FS.isDir(args.path) ? args.path : HOME;
    const back = [];
    let selected = null;
    const win = WM.open({ appId: 'files', title: 'Files', icon: '📁', width: 760, height: 480, bodyClass: 'files' });

    const pathInput = el('input', { class: 'input path', spellcheck: 'false' });
    const grid = el('div', { class: 'files-grid', tabindex: '0' });
    const status = el('div', { class: 'statusbar' });
    const picker = el('input', { type: 'file', multiple: true, style: { display: 'none' } });
    picker.addEventListener('change', () => { OS.importFiles(picker.files, cwd); picker.value = ''; });

    const go = (p, push = true) => {
      p = FS.resolve(p, cwd);
      if (!FS.isDir(p)) return OS.toast(`Not a folder: ${p}`, '⚠️');
      if (push && p !== cwd) back.push(cwd);
      cwd = p; selected = null; render();
    };
    const newFolder = async () => {
      const n = await OS.prompt('New folder name', FS.uniqueName(cwd, 'New Folder'));
      if (n) try { FS.mkdir(FS.join(cwd, n)); } catch (e) { OS.toast(e.message, '⚠️'); }
    };
    const newFile = async () => {
      const n = await OS.prompt('New file name', FS.uniqueName(cwd, 'New File.txt'));
      if (n) try { FS.write(FS.join(cwd, n), ''); } catch (e) { OS.toast(e.message, '⚠️'); }
    };

    const places = [['🏠', 'Home', HOME], ['🖥️', 'Desktop', HOME + '/Desktop'], ['📄', 'Documents', HOME + '/Documents'],
      ['🖼️', 'Pictures', HOME + '/Pictures'], ['📥', 'Downloads', HOME + '/Downloads'], ['🎵', 'Music', HOME + '/Music'], ['💽', 'System root', '/']];
    const side = el('div', { class: 'files-side' });

    const toolbar = el('div', { class: 'toolbar' },
      el('button', { class: 'tb', title: 'Back', onclick: () => back.length && go(back.pop(), false) }, '←'),
      el('button', { class: 'tb', title: 'Up', onclick: () => go(FS.split(cwd)[0]) }, '↑'),
      pathInput,
      el('button', { class: 'tb', title: 'New folder', onclick: newFolder }, '📁＋'),
      el('button', { class: 'tb', title: 'New file', onclick: newFile }, '📄＋'),
      el('button', { class: 'tb', title: 'Import files from your computer', onclick: () => picker.click() }, '📥 Import'));
    pathInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(pathInput.value); });

    win.body.append(toolbar, el('div', { class: 'files-main' }, side, grid), status, picker);

    function render() {
      if (!FS.isDir(cwd)) cwd = HOME;
      win.setTitle('Files — ' + (cwd === '/' ? '/' : FS.basename(FS.pretty(cwd)) || '~'));
      pathInput.value = FS.pretty(cwd);
      side.replaceChildren(...places.map(([i, l, p]) => el('div', { class: 'side-item' + (p === cwd ? ' on' : ''), onclick: () => go(p) }, el('span', {}, i), l)));
      let items = [];
      try { items = FS.list(cwd); } catch (e) { OS.toast(e.message, '⚠️'); }
      grid.replaceChildren(...items.map((it) => {
        const n = el('div', { class: 'fitem' + (it.path === selected ? ' sel' : ''), title: `${it.name}\n${it.type === 'dir' ? it.size + ' items' : OS.fmtSize(it.size)}\nModified ${OS.fmtDate(it.mtime)}` },
          el('div', { class: 'fitem-icon' }, OS.fileIcon(it.name, it.type)),
          el('div', { class: 'fitem-name' }, it.name));
        n.addEventListener('mousedown', () => { selected = it.path; grid.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel')); n.classList.add('sel'); });
        n.addEventListener('dblclick', () => (it.type === 'dir' ? go(it.path) : OS.openPath(it.path)));
        n.addEventListener('contextmenu', (e) => Shell.fileMenu(e, it.path));
        return n;
      }));
      if (!items.length) grid.append(el('div', { class: 'empty' }, 'This folder is empty. Drop files here to import them.'));
      status.textContent = `${items.length} item${items.length === 1 ? '' : 's'}`;
    }

    grid.addEventListener('contextmenu', (e) => {
      if (e.target.closest('.fitem')) return;
      e.preventDefault();
      OS.menu(e.clientX, e.clientY, [
        { label: 'New folder', icon: '📁', action: newFolder },
        { label: 'New text file', icon: '📄', action: newFile },
        { label: 'Paste', icon: '📋', disabled: !OS.clipboard, action: () => Shell.paste(cwd) },
        '-',
        { label: 'Import from computer…', icon: '📥', action: () => picker.click() },
        { label: 'Open Terminal here', icon: '⌨️', action: () => Apps.launch('terminal', { cwd }) }
      ]);
    });
    grid.addEventListener('mousedown', (e) => { if (!e.target.closest('.fitem')) { selected = null; grid.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel')); } });
    grid.addEventListener('keydown', (e) => {
      if (e.target !== grid) return;
      if (e.key === 'Backspace') go(FS.split(cwd)[0]);
      if (!selected) return;
      if (e.key === 'Delete') Shell.remove(selected);
      if (e.key === 'F2') Shell.rename(selected);
      if (e.key === 'Enter') FS.isDir(selected) ? go(selected) : OS.openPath(selected);
    });
    grid.addEventListener('dragover', (e) => { e.preventDefault(); grid.classList.add('drop'); });
    grid.addEventListener('dragleave', () => grid.classList.remove('drop'));
    grid.addEventListener('drop', (e) => { e.preventDefault(); grid.classList.remove('drop'); OS.importFiles(e.dataTransfer.files, cwd); });

    win.onClose(Bus.on('fs', render));
    win.onArgs = (a) => a.path && go(a.path);
    render();
    return win;
  }
});

/* ================= Notepad ================= */
Apps.register({
  id: 'notepad', name: 'Notepad', icon: '📝', keywords: 'text editor write',
  launch(args) {
    if (args.path) {
      const open = [...WM.wins.values()].find((w) => w.appId === 'notepad' && w.filePath === args.path);
      if (open) { WM.focus(open); return open; }
    }
    const win = WM.open({ appId: 'notepad', title: 'Notepad', icon: '📝', width: 640, height: 460, bodyClass: 'notepad' });
    let path = null, dirty = false, fontSize = 14, wrap = true;
    const ta = el('textarea', { class: 'editor', spellcheck: 'false', autofocus: true });
    const status = el('div', { class: 'statusbar' });

    const title = () => win.setTitle(`${dirty ? '● ' : ''}${path ? FS.basename(path) : 'Untitled'} — Notepad`);
    const updStatus = () => {
      const before = ta.value.slice(0, ta.selectionStart).split('\n');
      status.textContent = `${path ? FS.pretty(path) : 'Not saved yet'}   ·   Ln ${before.length}, Col ${before[before.length - 1].length + 1}   ·   ${ta.value.length} chars`;
    };
    const load = (p) => {
      try {
        const c = FS.read(p);
        if (c.startsWith('data:') && !TEXT_EXT.test(p)) { OS.toast('That’s not a text file — opening it in the viewer', '🖼️'); Apps.launch('viewer', { path: p }); return false; }
        path = p; win.filePath = p; ta.value = c; dirty = false; title(); updStatus(); return true;
      } catch (e) { OS.toast(e.message, '⚠️'); return false; }
    };
    const saveAs = async () => {
      const p = await OS.prompt('Save as', path ? FS.pretty(path) : '~/Documents/Untitled.txt', 'Save');
      if (!p) return false;
      const full = FS.resolve(p);
      if (FS.exists(full) && full !== path && !(await OS.confirm(`Replace ${FS.basename(full)}?`, 'A file with that name already exists.', 'Replace'))) return false;
      path = full; win.filePath = full;
      return save();
    };
    const save = async () => {
      if (!path) return saveAs();
      try { FS.write(path, ta.value); dirty = false; title(); updStatus(); OS.toast(`Saved ${FS.basename(path)}`, '💾', 1500); return true; }
      catch (e) { OS.toast(e.message, '⚠️'); return false; }
    };
    const openDialog = async () => {
      const p = await OS.prompt('Open file', path ? FS.pretty(FS.split(path)[0]) + '/' : '~/Documents/', 'Open');
      if (p) Apps.launch('notepad', { path: FS.resolve(p) });
    };

    const tb = el('div', { class: 'toolbar' },
      el('button', { class: 'tb', onclick: () => Apps.launch('notepad') }, 'New'),
      el('button', { class: 'tb', onclick: openDialog }, 'Open…'),
      el('button', { class: 'tb', onclick: save }, 'Save'),
      el('button', { class: 'tb', onclick: saveAs }, 'Save as…'),
      el('span', { class: 'spacer' }),
      el('button', { class: 'tb', title: 'Smaller text', onclick: () => { fontSize = Math.max(10, fontSize - 1); ta.style.fontSize = fontSize + 'px'; } }, 'A−'),
      el('button', { class: 'tb', title: 'Larger text', onclick: () => { fontSize = Math.min(32, fontSize + 1); ta.style.fontSize = fontSize + 'px'; } }, 'A+'),
      el('button', { class: 'tb', title: 'Toggle word wrap', onclick: (e) => { wrap = !wrap; ta.style.whiteSpace = wrap ? 'pre-wrap' : 'pre'; e.target.classList.toggle('on', wrap); } }, 'Wrap'),
      el('button', { class: 'tb', title: 'Download to your computer', onclick: () => OS.download(path ? FS.basename(path) : 'Untitled.txt', ta.value) }, '💾'));
    tb.lastChild.previousSibling.classList.add('on');

    ta.addEventListener('input', () => { if (!dirty) { dirty = true; title(); } updStatus(); });
    ta.addEventListener('click', updStatus); ta.addEventListener('keyup', updStatus);
    ta.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); e.shiftKey ? saveAs() : save(); }
      if (e.key === 'Tab') { e.preventDefault(); document.execCommand('insertText', false, '  '); }
    });
    win.beforeClose = async () => !dirty || OS.confirm(`Close without saving${path ? ' ' + FS.basename(path) : ''}?`, 'Your changes will be lost.', 'Discard', true);

    win.body.append(tb, ta, status);
    if (!(args.path && load(args.path))) { if (args.path) { WM.close(win); return null; } title(); updStatus(); }
    if (args.text) { ta.value = args.text; dirty = true; title(); }
    ta.focus();
    return win;
  }
});

/* ================= Image viewer ================= */
Apps.register({
  id: 'viewer', name: 'Image Viewer', icon: '🖼️', keywords: 'photo picture',
  launch(args) {
    const win = WM.open({ appId: 'viewer', title: 'Image Viewer', icon: '🖼️', width: 620, height: 480, bodyClass: 'viewer' });
    let zoom = 1;
    const img = el('img', { class: 'viewer-img', alt: '' });
    const stage = el('div', { class: 'viewer-stage' }, img);
    const setZoom = (z) => { zoom = Math.min(8, Math.max(0.1, z)); img.style.transform = `scale(${zoom})`; };
    let content = '';
    try { content = args.path ? FS.read(args.path) : ''; } catch (e) { OS.toast(e.message, '⚠️'); }
    if (content.startsWith('data:image') || (IMAGE_EXT.test(args.path || '') && content.trim().startsWith('<svg'))) {
      img.src = content.startsWith('data:') ? content : 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(content);
      win.setTitle(FS.basename(args.path) + ' — Image Viewer');
    } else {
      stage.replaceChildren(el('div', { class: 'empty' }, args.path ? 'NebulaOS can’t preview this file type.' : 'Open an image from Files to view it here.'));
    }
    win.body.append(el('div', { class: 'toolbar' },
      el('button', { class: 'tb', onclick: () => setZoom(zoom / 1.25) }, '－'),
      el('button', { class: 'tb', onclick: () => setZoom(1) }, '100%'),
      el('button', { class: 'tb', onclick: () => setZoom(zoom * 1.25) }, '＋'),
      el('span', { class: 'spacer' }),
      args.path && img.src ? el('button', { class: 'tb', onclick: () => Apps.launch('paint', { path: args.path }) }, '🎨 Edit in Paint') : null,
      args.path && content ? el('button', { class: 'tb', onclick: () => OS.download(FS.basename(args.path), content) }, '💾 Download') : null,
      args.path && img.src ? el('button', { class: 'tb', onclick: () => { OS.settings.wallpaper = 'custom'; OS.settings.customWallpaper = img.src; OS.saveSettings(); OS.toast('Wallpaper set', '🎨'); } }, '🖥️ Set as wallpaper') : null
    ), stage);
    stage.addEventListener('wheel', (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.1 : 0.9)); } }, { passive: false });
    return win;
  }
});

/* ================= Terminal ================= */
Apps.register({
  id: 'terminal', name: 'Terminal', icon: '⌨️', keywords: 'shell console command bash',
  launch(args) {
    const win = WM.open({ appId: 'terminal', title: 'Terminal', icon: '⌨️', width: 680, height: 420, bodyClass: 'terminal' });
    let cwd = args.cwd && FS.isDir(args.cwd) ? args.cwd : HOME;
    const hist = []; let hi = 0;
    const out = el('div', { class: 'term-out' });
    const promptEl = el('span', { class: 'term-prompt' });
    const input = el('input', { class: 'term-input', spellcheck: 'false', autocomplete: 'off', autofocus: true });
    const line = el('div', { class: 'term-line' }, promptEl, input);
    const scroller = el('div', { class: 'term-scroll' }, out, line);
    win.body.append(scroller);
    win.body.addEventListener('mouseup', () => { if (!getSelection().toString()) input.focus(); });

    const user = () => OS.settings.username || 'user';
    const setPrompt = () => { promptEl.textContent = `${user()}@nebula:${FS.pretty(cwd)}$ `; win.setTitle(`${user()}@nebula: ${FS.pretty(cwd)}`); };
    const print = (text, cls) => { out.append(el('div', { class: 'term-row' + (cls ? ' ' + cls : '') }, text)); scroller.scrollTop = scroller.scrollHeight; };
    const R = (p) => FS.resolve(p, cwd);

    const tokenize = (s) => {
      const t = []; let cur = '', q = null, has = false;
      for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (q) { if (c === q) q = null; else cur += c; continue; }
        if (c === '"' || c === "'") { q = c; has = true; continue; }
        if (c === '\\' && i + 1 < s.length) { cur += s[++i]; has = true; continue; }
        if (/\s/.test(c)) { if (cur || has) t.push(cur); cur = ''; has = false; continue; }
        if (c === '>') { if (cur || has) t.push(cur); cur = ''; has = false; if (s[i + 1] === '>') { t.push('>>'); i++; } else t.push('>'); continue; }
        cur += c;
      }
      if (q) throw new Error('Unclosed quote');
      if (cur || has) t.push(cur);
      return t;
    };

    const need = (a, usage) => { if (!a.length) throw new Error('usage: ' + usage); return a; };
    const cmds = {
      help: { d: 'List commands', f: (a, io) => {
        Object.entries(cmds).forEach(([k, v]) => io.out(`  ${k.padEnd(10)} ${v.d}`));
        io.out('\nTips: ↑/↓ history · Tab completes · Ctrl+L clears · "echo hi > file.txt" redirects output');
      } },
      clear: { d: 'Clear the screen', f: () => out.replaceChildren() },
      pwd: { d: 'Print working directory', f: (a, io) => io.out(cwd) },
      ls: { d: 'List files  (ls -l for details)', f: (a, io) => {
        const long = a.includes('-l') || a.includes('-la');
        const target = R(a.find((x) => !x.startsWith('-')) || '.');
        const n = FS.get(target);
        if (!n) throw new Error(`ls: ${target}: No such file or directory`);
        if (n.type === 'file') return io.out(FS.basename(target));
        const items = FS.list(target);
        if (long) items.forEach((i) => io.out(`${i.type === 'dir' ? 'd' : '-'}rw-r--r--  ${String(i.type === 'dir' ? i.size : OS.fmtSize(i.size)).padStart(9)}  ${new Date(i.mtime).toLocaleDateString()}  ${i.name}${i.type === 'dir' ? '/' : ''}`));
        else io.out(items.map((i) => i.name + (i.type === 'dir' ? '/' : '')).join('    ') || '');
      } },
      cd: { d: 'Change directory', f: (a) => {
        const t = R(a[0] || '~');
        if (!FS.exists(t)) throw new Error(`cd: ${a[0]}: No such folder`);
        if (!FS.isDir(t)) throw new Error(`cd: ${a[0]}: Not a folder`);
        cwd = t;
      } },
      mkdir: { d: 'Make directory  (-p for parents)', f: (a) => { need(a.filter((x) => x !== '-p'), 'mkdir FOLDER'); const p = a.includes('-p'); a.filter((x) => x !== '-p').forEach((d) => FS.mkdir(R(d), p)); } },
      touch: { d: 'Create empty file', f: (a) => need(a, 'touch FILE').forEach((f) => { if (!FS.exists(R(f))) FS.write(R(f), ''); }) },
      cat: { d: 'Print file contents', f: (a, io) => need(a, 'cat FILE').forEach((f) => { const c = FS.read(R(f)); io.out(c.startsWith('data:') ? `[binary data, ${OS.fmtSize(c.length)}]` : c.replace(/\n$/, '')); }) },
      echo: { d: 'Print text', f: (a, io) => io.out(a.join(' ')) },
      rm: { d: 'Remove file  (-r for folders)', f: (a) => {
        need(a.filter((x) => !x.startsWith('-')), 'rm FILE  (rm -r FOLDER for folders)');
        const r = a.some((x) => /^-r|^-rf|^-fr/.test(x));
        a.filter((x) => !x.startsWith('-')).forEach((f) => {
          const p = R(f);
          if (FS.isDir(p) && !r) throw new Error(`rm: ${f}: is a directory (use rm -r)`);
          FS.rm(p);
        });
      } },
      mv: { d: 'Move / rename', f: (a) => { if (a.length < 2) throw new Error('usage: mv SRC DEST'); FS.move(R(a[0]), R(a[1])); } },
      cp: { d: 'Copy', f: (a) => { const s = a.filter((x) => x !== '-r'); if (s.length < 2) throw new Error('usage: cp SRC DEST'); FS.copy(R(s[0]), R(s[1])); } },
      tree: { d: 'Show folder tree', f: (a, io) => {
        const t = R(a[0] || '.'); io.out(FS.pretty(t));
        FS.walk(t, (p, node, depth) => io.out('  '.repeat(depth) + '├─ ' + FS.basename(p) + (node.type === 'dir' ? '/' : '')));
      } },
      grep: { d: 'Find text in a file: grep TEXT FILE', f: (a, io) => {
        if (a.length < 2) throw new Error('usage: grep TEXT FILE');
        FS.read(R(a[1])).split('\n').forEach((l, i) => { if (l.toLowerCase().includes(a[0].toLowerCase())) io.out(`${i + 1}: ${l}`); });
      } },
      wc: { d: 'Count lines, words, chars', f: (a, io) => { need(a, 'wc FILE'); const c = FS.read(R(a[0])); io.out(`${c.split('\n').length} lines  ${c.split(/\s+/).filter(Boolean).length} words  ${c.length} chars`); } },
      edit: { d: 'Open a file in Notepad', f: (a) => { const p = R(a[0] || 'untitled.txt'); if (!FS.exists(p)) FS.write(p, ''); Apps.launch('notepad', { path: p }); } },
      open: { d: 'Open a file, folder, app, or URL', f: (a, io) => {
        const t = a.join(' ');
        if (!t) return Apps.launch('files', { path: cwd });
        const app = Apps.list.find((x) => x.id === t.toLowerCase() || x.name.toLowerCase() === t.toLowerCase());
        if (app) return Apps.launch(app.id);
        if (FS.exists(R(t))) return OS.openPath(R(t));
        if (OS.looksLikeUrl(t)) return OS.browse(t);
        const store = typeof APP_CATALOG !== 'undefined' && APP_CATALOG.find((x) => x.name.toLowerCase() === t.toLowerCase());
        if (store) throw new Error(`open: ${store.name} isn’t installed yet. Get it in Settings › App Store.`);
        throw new Error(`open: can’t find “${t}”. Try "apps" to list apps.`);
      } },
      apps: { d: 'List installed apps', f: (a, io) => Apps.list.forEach((x) => io.out(`  ${OS.iconText(x.icon)}  ${x.id.padEnd(10)} ${x.name}`)) },
      calc: { d: 'Calculator: calc 2*(3+4)^2', f: (a, io) => io.out(fmtNum(MathEval(a.join(' ')))) },
      date: { d: 'Show date and time', f: (a, io) => io.out(new Date().toString()) },
      whoami: { d: 'Show user name', f: (a, io) => io.out(user()) },
      uname: { d: 'System info', f: (a, io) => io.out(`NebulaOS ${OS.version} ` + (navigator.userAgentData?.platform || navigator.platform) + ' chrome-extension') },
      history: { d: 'Command history', f: (a, io) => hist.forEach((h, i) => io.out(`${String(i + 1).padStart(4)}  ${h}`)) },
      search: { d: 'Search with Verity', f: (a) => OS.webSearch(a.join(' ')) },
      verity: { d: 'Open the Verity browser', f: (a) => (a.length ? OS.webSearch(a.join(' ')) : Apps.launch('verity')) },
      tabs: { d: 'List open Chrome tabs', f: async (a, io) => {
        if (!HAS_CHROME || !chrome.tabs) throw new Error('tabs: Chrome APIs unavailable');
        (await chrome.tabs.query({})).forEach((t, i) => io.out(`${String(i + 1).padStart(3)}  ${t.active ? '*' : ' '} ${t.title}`));
      } },
      notify: { d: 'Pop a notification', f: (a) => OS.toast(a.join(' ') || 'Hello!', '🔔') },
      lock: { d: 'Lock the screen', f: () => Shell.lock() },
      reboot: { d: 'Restart NebulaOS', f: () => location.reload() },
      exit: { d: 'Close this terminal', f: () => WM.close(win) },
      neofetch: { d: 'Show off', f: async (a, io) => {
        let files = 0; FS.walk('/', (p, n) => { if (n.type === 'file') files++; });
        const tabsN = HAS_CHROME && chrome.tabs ? (await chrome.tabs.query({})).length : '–';
        const art = ['     .-~~~-.    ', '   .\'  ___  \'.  ', '  /  .\'   \'.  \\ ', ' |~~|  (●)  |~~|', '  \\  \'.___.\'  / ', '   \'.       .\'  ', '     \'-...-\'    '];
        const info = [`${user()}@nebula`, '─────────────', `OS: NebulaOS ${OS.version}`, `Host: ${navigator.userAgentData?.brands?.find((b) => /Chrome/.test(b.brand))?.brand || 'Chromium'}`, `Files: ${files}`, `Chrome tabs: ${tabsN}`, `Resolution: ${screen.width}x${screen.height}`];
        art.forEach((l, i) => io.out(l + '  ' + (info[i] || '')));
      } }
    };
    cmds.ll = { d: 'Same as ls -l', f: (a, io) => cmds.ls.f(['-l', ...a], io) };
    cmds.dir = { d: 'Same as ls', f: (a, io) => cmds.ls.f(a, io) };
    cmds.cls = { d: 'Same as clear', f: () => out.replaceChildren() };

    // Commands that belong to a real Mac terminal, not to NebulaOS.
    const MAC_CMDS = new Set(['sudo', 'brew', 'npm', 'npx', 'node', 'python', 'python3', 'pip', 'pip3', 'curl', 'wget', 'git', 'bash', 'sh', 'zsh',
      'chmod', 'chown', 'tar', 'openssl', 'unzip', 'zip', 'ssh', 'scp', 'xcode-select', 'defaults', 'killall', 'ps', 'kill', 'java', 'ruby', 'gem',
      'swift', 'swiftc', 'make', 'cargo', 'go', 'osascript', 'softwareupdate', 'launchctl', 'diskutil', 'ping', 'ifconfig', 'export', 'source',
      'alias', 'which', 'man', 'nano', 'vim', 'vi', 'code', 'ln', 'xattr', 'codesign', 'hdiutil', 'pkgutil', 'installer', 'mdfind', 'say']);
    const MAC_HINT = 'NebulaOS’s Terminal can only run NebulaOS commands (type "help" to see them). This looks like code for your Mac — paste it into the Terminal app on your Mac instead: Applications › Utilities › Terminal.';

    // Split one line into commands joined by && or ; (outside quotes) and spot shell features NebulaOS doesn't have.
    const splitLine = (line) => {
      const parts = []; let cur = '', q = null;
      for (let i = 0; i < line.length; i++) {
        const c = line[i], n = line[i + 1];
        if (q) { cur += c; if (c === q) q = null; continue; }
        if (c === '"' || c === "'") { q = c; cur += c; continue; }
        if (c === '\\' && n !== undefined) { cur += c + n; i++; continue; }
        if (c === '`' || (c === '$' && n === '(') || (c === '<' && n === '<') || c === '<') return { unsupported: true };
        if (c === '|' && n !== '|') return { unsupported: true };
        if ((c === '&' && n === '&') || (c === '|' && n === '|')) { parts.push(cur); cur = ''; i++; continue; }
        if (c === ';') { parts.push(cur); cur = ''; continue; }
        if (c === '&') return { unsupported: true }; // running in the background
        cur += c;
      }
      parts.push(cur);
      return { parts: parts.map((x) => x.trim()).filter(Boolean) };
    };

    const runOne = async (s) => {
      const toks = tokenize(s);
      let redirect = null;
      const ri = toks.findIndex((t) => t === '>' || t === '>>');
      if (ri >= 0) { redirect = { mode: toks[ri], file: toks[ri + 1] }; if (!redirect.file) throw new Error('syntax error: expected a file after ' + toks[ri]); toks.splice(ri); }
      const [name, ...a] = toks;
      const cmd = cmds[name];
      if (!cmd) throw new Error(MAC_CMDS.has(name) ? `${name}: that’s a Mac command. ${MAC_HINT}` : `${name}: command not found. Type "help" to see what this Terminal can do.`);
      const buf = [];
      await cmd.f(a, { out: (t) => (redirect ? buf.push(t) : print(t)) });
      if (redirect) {
        const p = R(redirect.file);
        const prev = redirect.mode === '>>' && FS.exists(p) ? FS.read(p) : '';
        FS.write(p, prev + buf.join('\n') + '\n');
      }
    };

    // Runs what was typed or pasted. Pasted code can be several lines; nothing runs if any of it can't run here,
    // so a half-run paste never leaves stray folders behind.
    const run = async (raw) => {
      const lines = String(raw).split(/\r?\n/);
      const shown = lines.length > 6 ? [...lines.slice(0, 5), `… (${lines.length - 5} more lines)`] : lines;
      shown.forEach((l, i) => print((i === 0 ? promptEl.textContent : '> ') + (l.length > 300 ? l.slice(0, 300) + '…' : l), 'echo'));
      const todo = [];
      for (const line of lines) {
        const t = line.trim();
        if (!t || t.startsWith('#')) continue;
        const sp = splitLine(t);
        if (sp.unsupported) { print(MAC_HINT, 'err'); setPrompt(); return; }
        for (const part of sp.parts) {
          let first = '';
          try { first = tokenize(part)[0] || ''; } catch { first = ''; }
          if (MAC_CMDS.has(first)) { print(`${first}: that’s a Mac command. ${MAC_HINT}`, 'err'); setPrompt(); return; }
          todo.push(part);
        }
      }
      if (!todo.length) { setPrompt(); return; }
      hist.push(lines.length > 1 ? todo.join(' && ') : raw.trim()); hi = hist.length;
      for (const part of todo) {
        try { await runOne(part); }
        catch (e) { print(e.message, 'err'); break; } // like &&: stop at the first error
      }
      setPrompt();
    };

    const complete = () => {
      const v = input.value.slice(0, input.selectionStart);
      const parts = v.split(/\s+/); const last = parts[parts.length - 1];
      let opts;
      if (parts.length === 1) opts = Object.keys(cmds).filter((c) => c.startsWith(last));
      else {
        const slash = last.lastIndexOf('/');
        const dirPart = slash >= 0 ? last.slice(0, slash + 1) : '';
        const base = last.slice(slash + 1);
        try { opts = FS.list(R(dirPart || '.')).filter((i) => i.name.startsWith(base)).map((i) => dirPart + i.name.replace(/ /g, '\\ ') + (i.type === 'dir' ? '/' : '')); } catch { opts = []; }
      }
      if (opts.length === 1) { parts[parts.length - 1] = opts[0] + (parts.length === 1 ? ' ' : ''); input.value = parts.join(' ') + input.value.slice(input.selectionStart); }
      else if (opts.length > 1) { print(promptEl.textContent + input.value, 'echo'); print(opts.join('    ')); }
    };

    // Pasting several lines runs them in order (like a real terminal) instead of squashing them into one line.
    input.addEventListener('paste', (e) => {
      const text = (e.clipboardData || window.clipboardData).getData('text');
      if (!/\r?\n/.test(text.trim())) return;
      e.preventDefault();
      const before = input.value.slice(0, input.selectionStart), after = input.value.slice(input.selectionEnd);
      input.value = '';
      run(before + text.replace(/\s+$/, '') + after);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { const v = input.value; input.value = ''; run(v); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (hi > 0) input.value = hist[--hi]; }
      else if (e.key === 'ArrowDown') { e.preventDefault(); hi = Math.min(hist.length, hi + 1); input.value = hist[hi] || ''; }
      else if (e.key === 'Tab') { e.preventDefault(); complete(); }
      else if (e.ctrlKey && e.key.toLowerCase() === 'l') { e.preventDefault(); out.replaceChildren(); }
      else if (e.ctrlKey && e.key.toLowerCase() === 'c' && !getSelection().toString()) { print(promptEl.textContent + input.value + '^C', 'echo'); input.value = ''; }
    });

    let motd = ''; try { motd = FS.read('/system/motd.txt').trim(); } catch { /* none */ }
    print(`NebulaOS shell ${OS.version}`, 'dim');
    if (motd) print(motd, 'dim');
    setPrompt();
    input.focus();
    return win;
  }
});

/* ================= Settings ================= */
Apps.register({
  id: 'settings', name: 'Settings', icon: '⚙️', singleton: true, keywords: 'wallpaper theme preferences',
  launch(args = {}) {
    const win = WM.open({ appId: 'settings', title: 'Settings', icon: '⚙️', width: 680, height: 520, bodyClass: 'settings' });
    const s = OS.settings;
    const pane = el('div', { class: 'settings-pane' });
    const sections = {
      'Personalize': () => {
        const up = el('input', { type: 'file', accept: 'image/*', style: { display: 'none' } });
        up.addEventListener('change', () => {
          const f = up.files[0]; if (!f) return;
          if (f.size > 8 * 1024 * 1024) return OS.toast('Pick an image under 8 MB', '⚠️');
          const r = new FileReader();
          r.onload = () => { s.wallpaper = 'custom'; s.customWallpaper = r.result; OS.saveSettings(); show('Personalize'); };
          r.readAsDataURL(f);
        });
        return [
          el('h3', {}, 'Wallpaper'),
          el('div', { class: 'wp-grid' },
            WALLPAPERS.map((w, i) => el('button', { class: 'wp' + (s.wallpaper === i || (!s.wallpaper && i === 0) ? ' on' : ''), style: { background: w }, onclick: () => { s.wallpaper = i; OS.saveSettings(); show('Personalize'); } })),
            el('button', { class: 'wp upload' + (s.wallpaper === 'custom' ? ' on' : ''), style: s.customWallpaper ? { background: `center/cover url("${s.customWallpaper}")` } : {}, onclick: () => up.click() }, s.customWallpaper ? '' : '＋ Your image')),
          up,
          el('h3', {}, 'Accent color'),
          el('div', { class: 'accent-row' }, ACCENTS.map((c) => el('button', { class: 'accent' + ((s.accent || ACCENTS[0]) === c ? ' on' : ''), style: { background: c }, title: c, onclick: () => { s.accent = c; OS.saveSettings(); show('Personalize'); } })))
        ];
      },
      'System': () => {
        const toggle = (key, label, def = false) => {
          const cb = el('input', { type: 'checkbox' }); cb.checked = s[key] === undefined ? def : !!s[key];
          cb.addEventListener('change', () => { s[key] = cb.checked; OS.saveSettings(); });
          return el('label', { class: 'row' }, el('span', {}, label), cb);
        };
        const name = el('input', { class: 'input', value: s.username || 'user', spellcheck: 'false' });
        name.addEventListener('change', () => { s.username = name.value.trim().replace(/\s+/g, '-') || 'user'; OS.saveSettings(); });
        return [
          el('h3', {}, 'General'),
          el('label', { class: 'row' }, el('span', {}, 'User name'), name),
          toggle('clock24', '24-hour clock'),
          toggle('boot', 'Boot animation', true),
          el('h3', {}, 'Keyboard shortcuts'),
          el('div', { class: 'kbd-list' },
            [['Alt + Space', 'Start menu'], ['Alt + T', 'New terminal'], ['Alt + W', 'Close window'], ['Alt + L', 'Lock screen'], ['Ctrl + S', 'Save (Notepad)'], ['F2 / Delete', 'Rename / delete (Files)']]
              .map(([k, d]) => el('div', { class: 'row' }, el('span', {}, d), el('kbd', {}, k))))
        ];
      },
      'Storage': () => {
        const used = el('span', {}, '…');
        Store.bytesUsed().then((b) => { used.textContent = OS.fmtSize(b); });
        let files = 0, dirs = 0; FS.walk('/', (p, n) => (n.type === 'file' ? files++ : dirs++));
        const restore = el('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' } });
        restore.addEventListener('change', () => {
          const f = restore.files[0]; if (!f) return;
          const r = new FileReader();
          r.onload = async () => {
            try {
              const data = JSON.parse(r.result);
              if (!data.fs || data.fs.type !== 'dir') throw new Error('Not a NebulaOS backup');
              if (!(await OS.confirm('Restore this backup?', 'Your current files will be replaced by the ones in the backup.', 'Restore', true))) return;
              FS.root = data.fs; await FS.flush(); if (data.settings) { Object.assign(OS.settings, data.settings); await OS.saveSettings(); }
              FS.save(); OS.toast('Backup restored', '✅'); show('Storage');
            } catch (e) { OS.toast('Restore failed: ' + e.message, '⚠️'); }
          };
          r.readAsText(f);
        });
        return [
          el('h3', {}, 'Disk'),
          el('div', { class: 'row' }, el('span', {}, 'Space used'), used),
          el('div', { class: 'row' }, el('span', {}, 'Files / folders'), `${files} / ${dirs}`),
          el('h3', {}, 'Backup'),
          el('div', { class: 'btn-row' },
            el('button', { class: 'btn', onclick: () => OS.download(`nebulaos-backup-${new Date().toISOString().slice(0, 10)}.json`, 'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify({ fs: FS.root, settings: OS.settings }))) }, '⬇️ Export backup'),
            el('button', { class: 'btn', onclick: () => restore.click() }, '⬆️ Restore backup'), restore),
          el('h3', {}, 'Danger zone'),
          el('button', { class: 'btn danger', onclick: async () => {
            if (!(await OS.confirm('Reset NebulaOS to factory state?', 'All files, settings and your account in NebulaOS will be deleted. This can’t be undone.', 'Reset everything', true))) return;
            FS.root = FS.defaultTree(); await FS.flush(); OS.settings = {}; await OS.saveSettings(); await Store.set('nebula.account', null); location.reload();
          } }, 'Reset everything')
        ];
      },
      'App Store': () => AppStore.section(() => { const y = pane.scrollTop; show('App Store'); pane.scrollTop = y; }),
      'Account': () => {
        const a = OS.account;
        if (a) {
          return [
            el('div', { class: 'acct-card' },
              el('div', { class: 'acct-avatar' }, (a.name || a.email)[0].toUpperCase()),
              el('div', {}, el('div', { class: 'acct-name' }, a.name), el('div', { class: 'dim' }, a.email),
                el('div', { class: 'dim small' }, `Member since ${new Date(a.created).toLocaleDateString([], { dateStyle: 'long' })}`))),
            el('h3', {}, 'Edit account'),
            ...accountForm(a, 'Save changes'),
            el('h3', {}, 'Sign out'),
            el('p', { class: 'dim small' }, 'Signing out removes your account details from NebulaOS. Your files and settings stay.'),
            el('button', { class: 'btn danger', onclick: async () => {
              if (!(await OS.confirm('Sign out of NebulaOS?', 'Your name and email will be removed from this computer.', 'Sign out', true))) return;
              OS.account = null; await Store.set('nebula.account', null); Bus.emit('account'); OS.toast('Signed out', '👋'); show('Account');
            } }, 'Sign out')
          ];
        }
        return [
          el('div', { class: 'acct-hero' },
            el('div', { class: 'acct-hero-icon' }, '🧑‍🚀'),
            el('div', {}, el('div', { class: 'acct-name' }, 'Create your NebulaOS account'),
              el('div', { class: 'dim small' }, 'Add your name and email so NebulaOS knows who you are.'))),
          ...accountForm(null, 'Sign up'),
          el('p', { class: 'dim small' }, 'Your account is saved only on this computer. Your email isn’t sent anywhere.')
        ];
      },
      'About': () => [
        el('div', { class: 'about' },
          el('img', { src: 'icons/icon128.png', alt: '' }),
          el('h2', {}, `NebulaOS ${OS.version}`),
          el('p', {}, 'A desktop operating system that runs as a Chrome extension.'),
          el('p', { class: 'dim' }, `${Apps.list.length} apps installed · running on ${navigator.userAgentData?.platform || navigator.platform}`),
          (() => {
            const status = el('p', { class: 'dim small' });
            const restart = el('button', { class: 'btn primary hidden', onclick: () => Updates.restart() }, '⟳ Restart now');
            const say = (r) => {
              restart.classList.toggle('hidden', r.status !== 'ready');
              status.textContent = {
                current: 'You’re on the latest version. NebulaOS checks for updates by itself.',
                ready: `Version ${r.version} is ready. It starts the next time you open NebulaOS, or restart now.`,
                downloading: `Downloading version ${r.version}…`,
                checking: 'Checking…',
                core: `Version ${r.version} changes the core of NebulaOS, so this one needs a one-time reinstall from the release page.`,
                error: `Couldn’t check: ${r.message}`,
                off: 'Updates only work in the Chrome extension.'
              }[r.status] || '';
            };
            if (Updates.state) say(Updates.state);
            const check = el('button', { class: 'btn', onclick: async () => { say({ status: 'checking' }); say(await Updates.check()); } }, 'Check for updates');
            return el('div', { class: 'btn-row center' }, check, restart, status);
          })())
      ]
    };
    function accountForm(a, label) {
      const name = el('input', { class: 'input', placeholder: 'Your name', value: a ? a.name : '', autocomplete: 'name', spellcheck: 'false' });
      const email = el('input', { class: 'input', type: 'email', placeholder: 'you@example.com', value: a ? a.email : '', autocomplete: 'email', spellcheck: 'false' });
      const err = el('div', { class: 'acct-err' });
      const submit = async () => {
        const n = name.value.trim(), m = email.value.trim().toLowerCase();
        if (!n) { err.textContent = 'Please enter your name.'; name.focus(); return; }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(m)) { err.textContent = 'That email doesn’t look right — check it and try again.'; email.focus(); return; }
        OS.account = { name: n.slice(0, 60), email: m, created: (a && a.created) || Date.now() };
        await Store.set('nebula.account', OS.account);
        Bus.emit('account');
        OS.toast(a ? 'Account updated' : `Welcome, ${OS.account.name}!`, a ? '✅' : '🎉');
        show('Account');
      };
      [name, email].forEach((i) => i.addEventListener('keydown', (e) => e.key === 'Enter' && submit()));
      return [
        el('label', { class: 'acct-field' }, el('span', {}, 'Name'), name),
        el('label', { class: 'acct-field' }, el('span', {}, 'Email'), email),
        err,
        el('button', { class: 'btn primary', onclick: submit }, label)
      ];
    }
    const nav = el('div', { class: 'settings-nav' });
    function show(name) {
      nav.replaceChildren(...Object.keys(sections).map((k) => el('div', { class: 'side-item' + (k === name ? ' on' : ''), onclick: () => show(k) }, k)));
      pane.replaceChildren(el('h2', {}, name), ...sections[name]());
    }
    win.body.append(nav, pane);
    show(sections[args.section] ? args.section : 'Personalize');
    win.onArgs = (a) => { if (a.section && sections[a.section]) show(a.section); };
    return win;
  }
});
