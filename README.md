# NebulaOS

A desktop operating system that runs as a Chrome extension.

## Install
1. Unzip this folder somewhere permanent.
2. Open chrome://extensions and switch on **Developer mode** (top right).
3. Click **Load unpacked** and pick the `nebulaos` folder.
4. Click the puzzle-piece icon in Chrome's toolbar and pin NebulaOS.
   Click the NebulaOS icon (or press Alt+Shift+N, Option+Shift+N on a Mac) to open it.
   NebulaOS opens only when you click it; your new tabs stay normal.

## Updating
Nothing to do. NebulaOS checks for new versions by itself every few hours, even
while it's closed, and saves them inside Chrome (no downloads, no folders).
If NebulaOS was closed, the next time you open it you're on the new version.
If it's open, it checks every 15 minutes (and whenever you open it or come
back to its tab); the taskbar then shows "Refresh to update" - click it to
switch to the new version.
Your files, settings and apps are kept.

Rarely, an update changes NebulaOS's core (manifest.json, background.js,
nebula-updater.js, nav.js, or Verity's background files). Chrome only lets
those change by hand, so NebulaOS shows "New version" with a link instead.

## Publishing a new version (for the developer)
1. Raise "version" in manifest.json (e.g. 1.4.0 -> 1.4.1).
2. Push to main on GitHub. The workflow in .github/workflows notices the new
   version, builds NebulaOS.zip and publishes it as a release.
   Everyone's NebulaOS then offers it under Settings > About > Check for updates.

## Verity
Your Verity Browser (v15.6.1) is built in, unchanged: search, answers, images,
news, shopping, stocks, profiles, privacy shield, tracker blocking and HTTPS upgrades.
Open it from the desktop or start menu, or type "v" + space in Chrome's address bar.
Websites you open from Verity show up in NebulaOS "Web" windows, checked by
Verity's privacy shield. The arrow button opens a page in a real Chrome tab.

Your separate Verity extension can stay installed alongside NebulaOS.

## App Store
Settings > App Store installs web apps (including YouTube) (Photopea, Excalidraw, Desmos, Lichess,
GeoFS and more), or any website you like, with a desktop icon and its own window.
It also lists Chrome extensions that work alongside NebulaOS.
Built-in game: ATC Academy (air traffic control voice trainer) ships inside
NebulaOS in apps/atc-academy and works offline; install it from the App Store.

## Apps
Verity, Files, Notepad, Image Viewer, Settings, Web, Tabs, Bookmarks,
History, Web, System Monitor, Clock (with reminders), Calculator, Paint, Snake.

## Shortcuts
Alt+Space start menu · Alt+W close window · Alt+L lock
