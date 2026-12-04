// Verity — live security updater.
// Downloads public block lists as DATA ONLY (never executed), validates them,
// and installs them as declarativeNetRequest dynamic rules. No re-install needed.
'use strict';

const SEC_LISTS = {
  trackers: {url: 'https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts', min: 20000, max: 400000, ruleBase: 10000, maxRules: 20, label: 'Ads & trackers'},
  malware:  {url: 'https://urlhaus.abuse.ch/downloads/hostfile/', min: 20, max: 200000, ruleBase: 20000, maxRules: 5, label: 'Malware & phishing'},
  adult:    {url: 'https://raw.githubusercontent.com/StevenBlack/hosts/master/alternates/porn-only/hosts', min: 1000, max: 200000, store: 'sec_adult', label: 'Adult sites'},
  social:   {url: 'https://raw.githubusercontent.com/StevenBlack/hosts/master/alternates/social-only/hosts', min: 50, max: 50000, store: 'sec_social', label: 'Social sites'},
};
const SEC_PER_RULE = 1000;
const SEC_FRESH_MS = 12 * 3600e3;
const SEC_RETRY_MS = 3600e3;
const SEC_ALARM = 'verity-sec-update';
const SEC_PROTECTED = ['google.com','gstatic.com','googleapis.com','youtube.com','wikipedia.org','wikimedia.org','duckduckgo.com','github.com','githubusercontent.com','microsoft.com','apple.com','amazon.com','ebay.com','walmart.com','canva.com','anthropic.com','claude.ai','bbc.co.uk','bbc.com','cloudflare.com'];
const SEC_FALLBACK = {trackers: 60000, malware: 30000, adult: 12000, social: 4000};

const _lget = k => new Promise(r => chrome.storage.local.get(k, r));
const _lset = o => new Promise(r => chrome.storage.local.set(o, r));

function secIsProtected(d) {
  return SEC_PROTECTED.some(p => d === p || d.endsWith('.' + p));
}
// Parse a hosts file / domain list into a clean, de-duplicated array. Text is only ever split — never evaluated.
function parseHosts(text) {
  const out = new Set();
  const re = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
  for (let line of String(text || '').split(/\r?\n/)) {
    line = line.replace(/#.*/, '').trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    let d = parts.length > 1 && /^(0\.0\.0\.0|127\.0\.0\.1)$/.test(parts[0]) ? parts[1] : parts.length === 1 ? parts[0] : '';
    d = (d || '').toLowerCase();
    if (!d || d.length > 253 || d === 'localhost' || !re.test(d) || /^\d+(\.\d+)+$/.test(d)) continue;
    if (secIsProtected(d)) continue;
    out.add(d);
  }
  return [...out];
}
function domainInSet(domain, set) {
  if (!set || !domain) return false;
  const parts = domain.split('.');
  for (let i = 0; i < parts.length - 1; i++) if (set.has(parts.slice(i).join('.'))) return true;
  return false;
}

let _secSets = null;
async function getSecSets() {
  if (_secSets) return _secSets;
  const d = await _lget(['sec_adult', 'sec_social']);
  _secSets = {adult: new Set(d.sec_adult || []), social: new Set(d.sec_social || [])};
  return _secSets;
}

async function secState() { return (await _lget('secState')).secState || {}; }

async function installDnrRules(kind, domains, enabled) {
  const cfg = SEC_LISTS[kind];
  const old = (await chrome.declarativeNetRequest.getDynamicRules()).map(r => r.id).filter(id => id >= cfg.ruleBase && id < cfg.ruleBase + 1000);
  const add = [];
  if (enabled) {
    const list = domains.slice(0, cfg.maxRules * SEC_PER_RULE);
    for (let i = 0; i * SEC_PER_RULE < list.length; i++) {
      add.push({
        id: cfg.ruleBase + i, priority: 1,
        action: {type: 'block'},
        condition: {
          requestDomains: list.slice(i * SEC_PER_RULE, (i + 1) * SEC_PER_RULE),
          resourceTypes: kind === 'malware'
            ? ['main_frame', 'sub_frame', 'script', 'xmlhttprequest', 'image', 'stylesheet', 'ping', 'media', 'font', 'other']
            : ['sub_frame', 'script', 'xmlhttprequest', 'image', 'stylesheet', 'ping', 'media', 'font', 'other'],
        },
      });
    }
  }
  await chrome.declarativeNetRequest.updateDynamicRules({removeRuleIds: old, addRules: add});
  return add.length;
}

async function fetchList(kind, st) {
  const cfg = SEC_LISTS[kind];
  const headers = {};
  if (st.etag && !st.force) headers['If-None-Match'] = st.etag;
  const r = await fetch(cfg.url, {headers, cache: 'no-store', credentials: 'omit'});
  if (r.status === 304) return {notModified: true};
  if (!r.ok) throw new Error(kind + ' HTTP ' + r.status);
  const domains = parseHosts(await r.text());
  if (domains.length < cfg.min) throw new Error(kind + ' list too small (' + domains.length + ')');
  if (domains.length > cfg.max) throw new Error(kind + ' list too large (' + domains.length + ')');
  return {domains, etag: r.headers.get('ETag') || ''};
}

let _secRunning = null;
async function runSecurityUpdate(opts) {
  opts = opts || {};
  if (_secRunning) return _secRunning;
  _secRunning = (async () => {
    const state = await secState();
    const now = Date.now();
    if (!opts.manual) {
      if (state.lastOk && now - state.lastOk < SEC_FRESH_MS) return state;
      if (state.lastTry && state.lastFail && now - state.lastTry < SEC_RETRY_MS) return state;
    }
    const prof = await getProfile();
    state.lastTry = now;
    state.lists = state.lists || {};
    const errors = [];
    for (const kind of Object.keys(SEC_LISTS)) {
      const cfg = SEC_LISTS[kind];
      const cur = state.lists[kind] || {};
      try {
        const res = await fetchList(kind, {etag: cur.etag, force: !!opts.manual && !cur.count});
        if (res.notModified) { cur.checked = now; state.lists[kind] = cur; continue; }
        // Never accept a list that suddenly shrank by more than half.
        if (cur.count && res.domains.length < cur.count * 0.5) throw new Error(kind + ' list shrank suspiciously');
        if (cfg.store) {
          await _lset({[cfg.store]: res.domains});
          _secSets = null;
        } else {
          const on = kind === 'trackers' ? prof.blockTrackers !== false : prof.blockMalware !== false;
          await installDnrRules(kind, res.domains, on);
          await _lset({['sec_' + kind + '_cache']: res.domains.slice(0, cfg.maxRules * SEC_PER_RULE)});
        }
        state.lists[kind] = {count: res.domains.length, etag: res.etag, updated: now, checked: now};
      } catch (e) {
        errors.push(String(e && e.message || e));
      }
    }
    if (errors.length) { state.lastFail = now; state.errors = errors; } else { state.lastOk = now; state.lastFail = 0; state.errors = []; }
    await _lset({secState: state});
    return state;
  })();
  try { return await _secRunning; } finally { _secRunning = null; }
}

// Re-apply on/off switches from the active profile without re-downloading.
async function secSync(opts) {
  try {
    const prof = await getProfile();
    const c = await _lget(['sec_trackers_cache', 'sec_malware_cache']);
    await installDnrRules('trackers', c.sec_trackers_cache || [], prof.blockTrackers !== false);
    await installDnrRules('malware', c.sec_malware_cache || [], prof.blockMalware !== false);
    if (opts && opts.manual) runSecurityUpdate({manual: false}).catch(() => {});
  } catch (e) { console.warn('Verity: secSync failed', e); }
}

async function secStatus() {
  const s = await secState();
  const lists = Object.keys(SEC_LISTS).map(k => ({
    key: k, label: SEC_LISTS[k].label,
    count: (s.lists && s.lists[k] && s.lists[k].count) || 0,
    updated: (s.lists && s.lists[k] && s.lists[k].updated) || 0,
  }));
  return {lastOk: s.lastOk || 0, lastTry: s.lastTry || 0, errors: s.errors || [], lists, fallback: SEC_FALLBACK};
}

chrome.alarms.create(SEC_ALARM, {periodInMinutes: 360, delayInMinutes: 1});
chrome.alarms.onAlarm.addListener(a => { if (a.name === SEC_ALARM) runSecurityUpdate({}).catch(() => {}); });
chrome.runtime.onInstalled.addListener(() => { runSecurityUpdate({manual: true}).catch(() => {}); });
chrome.runtime.onStartup.addListener(() => { runSecurityUpdate({}).catch(() => {}); });
