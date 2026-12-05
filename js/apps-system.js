'use strict';
/* NebulaOS system apps: Files, Notepad, Image Viewer, Settings */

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
      if (!FS.isMine(p)) p = HOME; // Files only shows your own files
      if (!FS.isDir(p)) return OS.toast(`Not a folder: ${FS.pretty(p)}`, '⚠️');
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
      ['🖼️', 'Pictures', HOME + '/Pictures'], ['📥', 'Downloads', HOME + '/Downloads'], ['🎵', 'Music', HOME + '/Music']];
    const side = el('div', { class: 'files-side' });

    const toolbar = el('div', { class: 'toolbar' },
      el('button', { class: 'tb', title: 'Back', onclick: () => back.length && go(back.pop(), false) }, '←'),
      el('button', { class: 'tb', title: 'Up', onclick: () => cwd !== HOME && go(FS.split(cwd)[0]) }, '↑'),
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
        { label: 'Import from computer…', icon: '📥', action: () => picker.click() }
      ]);
    });
    grid.addEventListener('mousedown', (e) => { if (!e.target.closest('.fitem')) { selected = null; grid.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel')); } });
    grid.addEventListener('keydown', (e) => {
      if (e.target !== grid) return;
      if (e.key === 'Backspace' && cwd !== HOME) go(FS.split(cwd)[0]);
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
            [['Alt + Space', 'Start menu'], ['Alt + W', 'Close window'], ['Alt + L', 'Lock screen'], ['Ctrl + S', 'Save (Notepad)'], ['F2 / Delete', 'Rename / delete (Files)']]
              .map(([k, d]) => el('div', { class: 'row' }, el('span', {}, d), el('kbd', {}, k))))
        ];
      },
      'Storage': () => {
        const used = el('span', {}, '…');
        Store.bytesUsed().then((b) => { used.textContent = OS.fmtSize(b); });
        let files = 0, dirs = 0; FS.walk(HOME, (p, n) => (n.type === 'file' ? files++ : dirs++));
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
