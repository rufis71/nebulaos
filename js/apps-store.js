'use strict';
/* NebulaOS App Store (Settings › App Store).
   NebulaOS lives inside Chrome, so it can't install real programs. It installs web apps: websites that work like
   full apps. Each installed app gets a desktop icon, a start-menu entry and its own window. */

const APP_CATALOG = [
  // Built-in games and apps that ship inside NebulaOS (they work offline and run as part of NebulaOS).
  { cat: 'Games', name: 'ATC Academy', icon: 'img:apps/atc-academy/icons/icon128.png', page: 'apps/atc-academy/app.html', url: 'nebula://atc-academy',
    desc: 'Be the air traffic controller: speak clearances into your mic, AI pilots read back. Single player and online multiplayer.', builtIn: true },
  { cat: 'Create', name: 'Photopea', icon: '🖌️', url: 'https://www.photopea.com', desc: 'Photoshop-style photo editor. Opens PSD, PNG, JPG and more.' },
  { cat: 'Create', name: 'Excalidraw', icon: '✏️', url: 'https://excalidraw.com', desc: 'Hand-drawn style whiteboard for sketches and diagrams.' },
  { cat: 'Create', name: 'tldraw', icon: '📐', url: 'https://www.tldraw.com', desc: 'Fast, simple drawing canvas.' },
  { cat: 'Create', name: 'Squoosh', icon: '🗜️', url: 'https://squoosh.app', desc: 'Shrink and convert images without losing quality.' },
  { cat: 'Learn', name: 'Desmos', icon: '📈', url: 'https://www.desmos.com/calculator', desc: 'Graphing calculator.' },
  { cat: 'Learn', name: 'GeoGebra', icon: '📊', url: 'https://www.geogebra.org/calculator', desc: 'Graphing, geometry and algebra.' },
  { cat: 'Learn', name: 'Wikipedia', icon: '📚', url: 'https://en.wikipedia.org', desc: 'The free encyclopedia.' },
  { cat: 'Learn', name: 'Khan Academy', icon: '🎓', url: 'https://www.khanacademy.org', desc: 'Free lessons in math, science and more.' },
  { cat: 'Learn', name: 'Scratch', icon: '🐱', url: 'https://scratch.mit.edu/projects/editor/', desc: 'Make games and animations with code blocks.' },
  { cat: 'Code', name: 'CodePen', icon: '💻', url: 'https://codepen.io/pen/', desc: 'Write HTML, CSS and JavaScript and see it live.' },
  { cat: 'Games', name: 'Lichess', icon: '♟️', url: 'https://lichess.org', desc: 'Free online chess against people or the computer.' },
  { cat: 'Games', name: '2048', icon: '🔢', url: 'https://play2048.co', desc: 'Slide tiles to reach 2048.' },
  { cat: 'Games', name: 'Monkeytype', icon: '⌨️', url: 'https://monkeytype.com', desc: 'Typing speed test.' },
  { cat: 'Games', name: 'GeoFS', icon: '✈️', url: 'https://www.geo-fs.com/geofs.php', desc: 'Flight simulator over real satellite maps.' },
  { cat: 'Explore', name: 'Flightradar24', icon: '🛫', url: 'https://www.flightradar24.com', desc: 'Live map of planes in the sky.' },
  { cat: 'Explore', name: 'OpenStreetMap', icon: '🗺️', url: 'https://www.openstreetmap.org', desc: 'Free world map.' },
  { cat: 'Explore', name: 'Windy', icon: '🌬️', url: 'https://www.windy.com', desc: 'Live weather and wind maps.' },
  { cat: 'Watch', name: 'YouTube', icon: '▶️', url: 'https://www.youtube.com', desc: 'Watch videos. Comes installed. To sign in, press ↗ in its window to use a Chrome tab.', preinstalled: true }
];

// Real Chrome extensions that also work on websites shown in NebulaOS windows.
// They install into Chrome (not into NebulaOS), so the buttons open the Chrome Web Store.
const EXTENSION_PICKS = [
  { name: 'uBlock Origin Lite', icon: '🛡️', desc: 'Blocks ads on websites, including ones open in NebulaOS.' },
  { name: 'Dark Reader', icon: '🌙', desc: 'Dark mode for every website.' },
  { name: 'Google Translate', icon: '🌐', desc: 'Translate words or whole pages.' },
  { name: 'Bitwarden', icon: '🔐', desc: 'Free password manager that fills in sign-ins.' },
  { name: 'Grammarly', icon: '✍️', desc: 'Spelling and grammar help when you type on websites.' }
];

const AppStore = {
  installed: [],
  slug(name) { return 'webapp:' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); },
  isInstalled(url) { return this.installed.some((a) => a.url === url); },

  async load() {
    this.installed = await Store.get('nebula.apps.installed', []);
    // Apps that come installed (once per app, so uninstalling one sticks).
    const given = await Store.get('nebula.apps.preinstalled', []);
    const add = APP_CATALOG.filter((a) => a.preinstalled && !given.includes(a.url));
    for (const a of add) {
      if (!this.isInstalled(a.url)) this.installed.push({ id: this.slug(a.name), name: a.name, icon: a.icon, url: a.url });
      given.push(a.url);
    }
    if (add.length) { await Store.set('nebula.apps.installed', this.installed); await Store.set('nebula.apps.preinstalled', given); }
    this.installed.forEach((a) => this.register(a));
  },
  register(a) {
    if (Apps.byId[a.id]) return;
    Apps.register({
      id: a.id, name: a.name, icon: a.icon, keywords: 'installed web app', installed: true,
      launch: () => (a.page ? this.openPackage(a) : Apps.launch('web', { url: a.url, appName: a.name, appIcon: a.icon }))
    });
  },
  async install(app) {
    if (this.isInstalled(app.url)) return;
    const a = { id: this.slug(app.name), name: app.name, icon: app.icon || '🌐', url: app.url };
    if (app.page) a.page = app.page;
    if (Apps.byId[a.id]) a.id += '-' + Date.now().toString(36);
    this.installed.push(a);
    await Store.set('nebula.apps.installed', this.installed);
    this.register(a);
    Bus.emit('apps');
    OS.toast(`${a.name} installed — it's on your desktop`, '✅');
  },
  async uninstall(url) {
    const a = this.installed.find((x) => x.url === url);
    if (!a) return;
    [...WM.wins.values()].filter((w) => w.appId === a.id || (w.appId === 'web' && w.appName === a.name)).forEach((w) => WM.close(w));
    this.installed = this.installed.filter((x) => x !== a);
    await Store.set('nebula.apps.installed', this.installed);
    Apps.list = Apps.list.filter((x) => x.id !== a.id);
    delete Apps.byId[a.id];
    Bus.emit('apps');
    OS.toast(`${a.name} removed`, '🗑️');
  },

  // A built-in app: its pages ship inside NebulaOS and run in a window (with microphone and on-device AI allowed).
  openPackage(a) {
    const ex = WM.find(a.id);
    if (ex) { WM.focus(ex); return ex; }
    const win = WM.open({ appId: a.id, title: a.name, icon: a.icon, width: 1240, height: 780, bodyClass: 'pkg-host' });
    const frame = el('iframe', { class: 'verity-frame', src: a.page, allow: 'microphone; autoplay; clipboard-write; fullscreen; language-model' });
    win.body.append(frame);
    frame.addEventListener('load', () => {
      let doc; try { doc = frame.contentDocument; } catch { return; }
      if (!doc) return;
      doc.addEventListener('keydown', (e) => Shell.hotkey(e));
      doc.addEventListener('pointerdown', () => { WM.focus(win); Shell.toggleStart(false); document.querySelectorAll('.ctxmenu').forEach((m) => m.remove()); }, true);
    });
    return win;
  },

  // Settings › App Store
  section(refresh) {
    const card = (app) => {
      const inst = this.isInstalled(app.url);
      return el('div', { class: 'store-card' },
        el('div', { class: 'store-icon' }, OS.icon(app.icon)),
        el('div', { class: 'store-info' }, el('div', { class: 'store-name' }, app.name), el('div', { class: 'dim small' }, app.desc || new URL(app.url).hostname), app.builtIn ? el('span', { class: 'store-badge' }, 'Built in · works offline') : null),
        inst
          ? el('div', { class: 'store-btns' },
            el('button', { class: 'btn', onclick: () => Apps.launch(this.installed.find((x) => x.url === app.url).id) }, 'Open'),
            el('button', { class: 'mini', title: 'Uninstall', onclick: async () => { await this.uninstall(app.url); refresh(); } }, 'Remove'))
          : el('button', { class: 'btn primary', onclick: async () => { await this.install(app); refresh(); } }, 'Install'));
    };
    const cats = [...new Set(APP_CATALOG.map((a) => a.cat))];
    const custom = this.installed.filter((a) => !APP_CATALOG.some((c) => c.url === a.url));

    const nameIn = el('input', { class: 'input', placeholder: 'App name', spellcheck: 'false' });
    const urlIn = el('input', { class: 'input', placeholder: 'https://…', spellcheck: 'false' });
    const err = el('div', { class: 'acct-err' });
    const addCustom = async () => {
      let u = urlIn.value.trim();
      const n = nameIn.value.trim();
      if (!n) { err.textContent = 'Give the app a name.'; return; }
      if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
      try { new URL(u); } catch { err.textContent = 'That web address doesn’t look right.'; return; }
      if (!OS.looksLikeUrl(u)) { err.textContent = 'That web address doesn’t look right.'; return; }
      const chk = await WebFrames.check(u);
      if (chk && chk.blocked) { err.textContent = 'Verity’s privacy shield blocks that site.'; return; }
      const host = new URL(u).hostname;
      await this.install({ name: n, url: u, icon: `img:https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64` });
      refresh();
    };
    [nameIn, urlIn].forEach((i) => i.addEventListener('keydown', (e) => e.key === 'Enter' && addCustom()));

    return [
      el('p', { class: 'dim small' }, 'NebulaOS runs inside Chrome, so it installs web apps: websites that work like full apps. Each one gets a desktop icon and its own window. Real programs (like Roblox or Minecraft) have to be installed on your computer itself.'),
      ...cats.flatMap((c) => [el('h3', {}, c), el('div', { class: 'store-grid' }, APP_CATALOG.filter((a) => a.cat === c).map(card))]),
      el('h3', {}, 'Add any website as an app'),
      el('div', { class: 'store-add' }, nameIn, urlIn, el('button', { class: 'btn primary', onclick: addCustom }, 'Install')),
      err,
      custom.length ? el('div', { class: 'store-grid' }, custom.map((a) => card({ ...a, desc: new URL(a.url).hostname }))) : null,
      el('p', { class: 'dim small' }, 'Some websites won’t show inside a window, or need you to sign in in a normal Chrome tab. Press ↗ in the app’s window if a page stays blank.'),
      el('h3', {}, 'Chrome extensions that work with NebulaOS'),
      el('p', { class: 'dim small' }, 'These install into Chrome itself, and then also work on websites and apps you open in NebulaOS.'),
      el('div', { class: 'store-grid' }, EXTENSION_PICKS.map((x) => el('div', { class: 'store-card' },
        el('div', { class: 'store-icon' }, x.icon),
        el('div', { class: 'store-info' }, el('div', { class: 'store-name' }, x.name), el('div', { class: 'dim small' }, x.desc)),
        el('button', { class: 'btn', onclick: () => OS.openUrl('https://chromewebstore.google.com/search/' + encodeURIComponent(x.name)) }, 'Get ↗'))))
    ];
  }
};
