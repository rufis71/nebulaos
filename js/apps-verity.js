'use strict';
/* Verity inside NebulaOS.
   - "Verity" runs your original Verity Browser (verity/newtab.html) unchanged, in a NebulaOS window.
   - Links you open from Verity show up in "Web" windows inside NebulaOS, checked by Verity's own privacy shield.
     (The extension lifts the "can't be framed" headers only for NebulaOS's own tab.) */

const WebFrames = {
  ready: null,
  byWindow: new Map(),
  ensure() {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      if (!HAS_CHROME || !chrome.declarativeNetRequest || !chrome.tabs) return false;
      const me = await chrome.tabs.getCurrent();
      if (!me) return false;
      await chrome.declarativeNetRequest.updateSessionRules({
        removeRuleIds: [me.id],
        addRules: [{
          id: me.id, priority: 1,
          action: {
            type: 'modifyHeaders',
            responseHeaders: [
              { header: 'x-frame-options', operation: 'remove' },
              { header: 'content-security-policy', operation: 'remove' },
              { header: 'content-security-policy-report-only', operation: 'remove' }
            ]
          },
          condition: { tabIds: [me.id], resourceTypes: ['sub_frame'] }
        }]
      });
      return true;
    })().catch((e) => { console.warn('Web frames:', e); return false; });
    return this.ready;
  },
  // Ask Verity's background (its privacy shield) whether a URL is allowed.
  check(url) {
    return new Promise((res) => {
      if (!HAS_CHROME || !chrome.runtime || !chrome.runtime.sendMessage) return res({ blocked: false });
      try {
        chrome.runtime.sendMessage({ type: 'CHECK_URL', url }, (r) => { void chrome.runtime.lastError; res(r || { blocked: false }); });
      } catch { res({ blocked: false }); }
    });
  }
};

window.addEventListener('message', (e) => {
  const d = e.data;
  if (!d || d.nebula !== 'nav' || typeof d.url !== 'string') return;
  const w = WebFrames.byWindow.get(e.source);
  if (w) w.onNav(d.url, String(d.title || ''));
});

const webHost = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
const verityUrl = (q) => 'verity/newtab.html' + (q ? '?q=' + encodeURIComponent(q) : '');

/* ================= Verity (your original browser) ================= */
Apps.register({
  id: 'verity', name: 'Verity', icon: 'img:verity/icons/icon128.png', singleton: true, keywords: 'browser web internet search engine',
  launch(args) {
    const win = WM.open({ appId: 'verity', title: 'Verity', icon: 'img:verity/icons/icon128.png', width: 1100, height: 700, bodyClass: 'verity-host' });
    const frame = el('iframe', { class: 'verity-frame', src: verityUrl(args.q), allow: 'clipboard-write' });
    win.body.append(frame);

    // Verity opens websites in new tabs; inside NebulaOS they open in a Web window instead.
    const hook = () => {
      let w, doc;
      try { w = frame.contentWindow; doc = frame.contentDocument; } catch { return; }
      if (!w || !doc) return;
      const nativeOpen = w.open.bind(w);
      w.open = (u, target, feats) => {
        const s = String(u || '');
        if (/^https?:/i.test(s)) { OS.browse(s); return null; }
        return nativeOpen(u, target, feats);
      };
      doc.addEventListener('click', (e) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
        const a = e.target.closest && e.target.closest('a[href]');
        if (!a || !/^https?:/i.test(a.href)) return;
        e.preventDefault();
        OS.browse(a.href);
      }, true);
      doc.addEventListener('keydown', (e) => Shell.hotkey(e));
      doc.addEventListener('pointerdown', () => { WM.focus(win); Shell.toggleStart(false); document.querySelectorAll('.ctxmenu').forEach((m) => m.remove()); }, true);
      if (doc.title) win.setTitle(doc.title.includes('Verity') ? doc.title : `${doc.title} — Verity`);
    };
    frame.addEventListener('load', hook);
    win.onArgs = (a) => { if (a.q) frame.src = verityUrl(a.q); };
    return win;
  }
});

/* ================= Web (a website in a NebulaOS window) ================= */
Apps.register({
  id: 'web', name: 'Web', icon: '🌐', keywords: 'website page url',
  launch(args) {
    const win = WM.open({ appId: 'web', title: args.appName || 'Web', icon: args.appIcon || '🌐', width: 1040, height: 680, bodyClass: 'webwin' });
    win.appName = args.appName || null;
    const entries = []; let idx = -1, expecting = false;
    const url = el('input', { class: 'v-omni', spellcheck: 'false', placeholder: 'Type a web address' });
    const backBtn = el('button', { class: 'v-btn', title: 'Back', onclick: () => idx > 0 && load(entries[--idx]) }, '←');
    const fwdBtn = el('button', { class: 'v-btn', title: 'Forward', onclick: () => idx < entries.length - 1 && load(entries[++idx]) }, '→');
    const frame = el('iframe', {
      class: 'v-frame',
      sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-presentation allow-pointer-lock',
      allow: 'fullscreen; autoplay; clipboard-write; encrypted-media; picture-in-picture'
    });
    const blockedView = el('div', { class: 'web-blocked hidden' });
    win.body.append(el('div', { class: 'v-bar' },
      backBtn, fwdBtn,
      el('button', { class: 'v-btn', title: 'Reload', onclick: () => idx >= 0 && load(entries[idx]) }, '⟳'),
      el('div', { class: 'v-sbox' }, url),
      el('button', { class: 'v-btn', title: 'Search with Verity', onclick: () => Apps.launch('verity') }, OS.icon('img:verity/icons/icon48.png', 'v-btn-ico')),
      el('button', { class: 'v-btn', title: 'Open in a real Chrome tab', onclick: () => idx >= 0 && OS.openUrl(entries[idx]) }, '↗')),
      el('div', { class: 'v-stage' }, frame, blockedView));

    const update = (title) => {
      if (document.activeElement !== url) url.value = entries[idx] || '';
      backBtn.disabled = idx <= 0; fwdBtn.disabled = idx >= entries.length - 1;
      if (title !== undefined) win.setTitle(win.appName || title || webHost(entries[idx]));
    };
    const showBlocked = (u, reason) => {
      frame.classList.add('hidden'); frame.src = 'about:blank';
      blockedView.classList.remove('hidden');
      blockedView.replaceChildren(
        el('div', { class: 'v-block-icon' }, '🛡️'),
        el('h2', {}, 'Verity blocked this site'),
        el('p', { class: 'dim' }, reason || 'Your Verity privacy shield blocked this page.'),
        el('div', { class: 'btn-row center' },
          el('button', { class: 'btn primary', onclick: () => (idx > 0 ? load(entries[--idx]) : WM.close(win)) }, '← Go back'),
          el('button', { class: 'btn', onclick: () => Apps.launch('verity') }, 'Open Verity')));
      update('Blocked');
    };
    async function load(u) {
      update(webHost(u));
      const chk = await WebFrames.check(u);
      if (chk && chk.blocked) return showBlocked(u, chk.reason);
      blockedView.classList.add('hidden'); frame.classList.remove('hidden');
      expecting = true;
      await WebFrames.ensure();
      frame.src = u;
      WebFrames.byWindow.set(frame.contentWindow, ctl);
    }
    function go(u) {
      u = u.trim(); if (!u) return;
      if (!/^https?:\/\//i.test(u)) {
        if (!OS.looksLikeUrl(u)) { Apps.launch('verity', { q: u }); return; }
        u = 'https://' + u;
      }
      entries.splice(idx + 1); entries.push(u); idx++;
      load(u);
    }
    const ctl = {
      async onNav(u, title) {
        const chk = await WebFrames.check(u);
        if (chk && chk.blocked) { entries[idx] = u; return showBlocked(u, chk.reason); }
        if (expecting) { entries[idx] = u; expecting = false; }
        else if (u !== entries[idx]) { entries.splice(idx + 1); entries.push(u); idx++; }
        update(title);
      }
    };
    url.addEventListener('keydown', (e) => { if (e.key === 'Enter') { url.blur(); go(url.value); } });
    win.el.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') { e.preventDefault(); url.focus(); url.select(); }
      if (e.altKey && e.key === 'ArrowLeft') backBtn.click();
      if (e.altKey && e.key === 'ArrowRight') fwdBtn.click();
    });
    win.onClose(() => WebFrames.byWindow.delete(frame.contentWindow));
    WebFrames.byWindow.set(frame.contentWindow, ctl);
    if (args.url) go(args.url); else { update('Web'); url.focus(); }
    return win;
  }
});
