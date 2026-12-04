# NebulaOS

A desktop operating system that runs as a Chrome extension.

## Install
1. Unzip this folder somewhere permanent.
2. Open chrome://extensions and switch on **Developer mode** (top right).
3. Click **Load unpacked** and pick the `nebulaos` folder.
4. Open a new tab, or click the NebulaOS icon in the toolbar.

Don't want it on every new tab? Delete the `chrome_url_overrides` block in
manifest.json and reload the extension; the toolbar button still opens it.

## Updating
NebulaOS checks for new versions every few hours (or Settings > About >
Check for updates) and downloads them by itself. Click **⬆️ Update ready** in the
taskbar, then **Install update**. The first time, Chrome asks you to pick your
nebulaos folder and allow NebulaOS to save changes to it. Then close NebulaOS
completely (all its tabs) and open it again: the new version is running.
Your files, settings and apps are kept.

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

If you also have the separate Verity extension installed, turn one of them off
in chrome://extensions: both want to be your new tab page.

## App Store
Settings > App Store installs web apps (Photopea, Excalidraw, Desmos, Lichess,
GeoFS and more), or any website you like, with a desktop icon and its own window.
It also lists Chrome extensions that work alongside NebulaOS.
Built-in game: ATC Academy (air traffic control voice trainer) ships inside
NebulaOS in apps/atc-academy and works offline; install it from the App Store.

## Apps
Verity, Files, Notepad, Terminal, Image Viewer, Settings, Web, Tabs, Bookmarks,
History, Web, System Monitor, Clock (with reminders), Calculator, Paint, Snake.

## Shortcuts
Alt+Space start menu · Alt+T terminal · Alt+W close window · Alt+L lock
