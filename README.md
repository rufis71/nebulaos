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
When a new version is out, NebulaOS shows a **⬆️ Update** button in the taskbar
(or check in Settings > About). Click it, download the update, swap the old
nebulaos folder for the new one (same place, same name), and press
**Reload NebulaOS**. Your files and settings are kept.

## Publishing a new version (for the developer)
1. Raise "version" in manifest.json (e.g. 1.4.0 -> 1.4.1).
2. Push the change to GitHub, then push a matching tag: v1.4.1.
   The workflow in .github/workflows builds NebulaOS.zip and publishes a release.
   (Or by hand: GitHub > Releases > Draft a new release, tag v1.4.1, attach NebulaOS.zip.)
3. Make sure NEBULA_UPDATE_REPO at the top of js/updates.js names that repository.

## Verity
Your Verity Browser (v15.6.1) is built in, unchanged: search, answers, images,
news, shopping, stocks, profiles, privacy shield, tracker blocking and HTTPS upgrades.
Open it from the desktop or start menu, or type "v" + space in Chrome's address bar.
Websites you open from Verity show up in NebulaOS "Web" windows, checked by
Verity's privacy shield. The arrow button opens a page in a real Chrome tab.

If you also have the separate Verity extension installed, turn one of them off
in chrome://extensions: both want to be your new tab page.

## Apps
Verity, Files, Notepad, Terminal, Image Viewer, Settings, Web, Tabs, Bookmarks,
History, Web, System Monitor, Clock (with reminders), Calculator, Paint, Snake.

## Shortcuts
Alt+Space start menu · Alt+T terminal · Alt+W close window · Alt+L lock
