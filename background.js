// Verity (search engine, privacy shield, tracker blocking) runs in this same service worker.
importScripts('verity/background.js');

// NebulaOS background service worker

// Toolbar button: focus an open NebulaOS tab, or open a new one.
chrome.action.onClicked.addListener(async () => {
  const url = chrome.runtime.getURL('os.html');
  const tabs = await chrome.tabs.query({ url });
  if (tabs.length) {
    await chrome.tabs.update(tabs[0].id, { active: true });
    await chrome.windows.update(tabs[0].windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url });
  }
});

// Reminders set in the Clock app fire here, even when no NebulaOS tab is open.
chrome.alarms.onAlarm.addListener((alarm) => {
  if (!alarm.name.startsWith('nebula:')) return;
  const label = alarm.name.split(':').slice(2).join(':') || 'Reminder';
  chrome.notifications.create({
    type: 'basic',
    iconUrl: 'icons/icon128.png',
    title: 'NebulaOS reminder',
    message: label,
    priority: 2
  });
});


// Updates: once a new version has been written into the nebulaos folder (Settings › About / the Update button),
// it takes over the next time NebulaOS is closed completely. When the last NebulaOS tab or new tab closes,
// reload the extension so Chrome reads the new files from disk.
async function nebulaOpenPages() {
  const base = chrome.runtime.getURL('');
  const tabs = await chrome.tabs.query({});
  return tabs.filter((t) => (t.url || t.pendingUrl || '').startsWith(base) || /^chrome:\/\/newtab/.test(t.url || t.pendingUrl || ''));
}
chrome.tabs.onRemoved.addListener(async () => {
  const { 'nebula.update.pending': pending } = await chrome.storage.local.get('nebula.update.pending');
  if (!pending || pending === chrome.runtime.getManifest().version) return;
  if ((await nebulaOpenPages()).length) return;
  chrome.runtime.reload();
});
chrome.runtime.onInstalled.addListener(async () => {
  const { 'nebula.update.pending': pending } = await chrome.storage.local.get('nebula.update.pending');
  if (pending && pending === chrome.runtime.getManifest().version) await chrome.storage.local.remove('nebula.update.pending');
});
