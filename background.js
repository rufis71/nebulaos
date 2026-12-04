// Verity (search engine, privacy shield, tracker blocking) runs in this same service worker.
importScripts('verity/background.js');
// Self-updating: downloads new versions and serves them to NebulaOS (see nebula-updater.js).
importScripts('nebula-updater.js');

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


