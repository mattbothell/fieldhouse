# Fieldhouse Launcher

Turns a Windows PC into a TV box, like a Roku or Apple TV: a full-screen home screen of
apps that starts with Windows and is driven by an IR remote through a FLIRC USB receiver.

- **Two views**: a grid with a top shelf (Fieldhouse's tile shows live games), or a carousel. Switch in Menu › View.
- **Tiles**: any app in the Start menu (desktop or Microsoft Store), plus websites, which
  open full screen in Microsoft Edge with their own profile (Edge plays protected video;
  plain Electron can't). Other links (e.g. `steam://open/bigpicture`) open their own app.
- **Remote**: arrows, OK (Enter; hold for Move/Remove), Back (Esc), Menu (F10), and a
  system-wide **Home** key (default Ctrl+Shift+H) that brings the launcher back from any
  app and closes an open website. Menu › Remote buttons learns other keys.
- **Leaving it**: Menu › Exit to Windows desktop, the Exit button that appears when the
  mouse moves, or Ctrl+Shift+Q. Menu › Start with Windows turns auto-start off.

## Files

- `electron/main.mjs`: window, launching, Home key, power, ESPN games for the shelf
- `electron/windows-apps.ps1`: lists Start-menu apps and saves 256-px icons
- `src/`: the screens (React). `focus.ts` and `widgets.tsx` come from `../src/tv`.

## Commands (from the repo root)

- `npm run launcher:dev`: the screens in a browser at http://127.0.0.1:5175, with sample apps
- `npm run launcher`: run it in Electron (on a Mac, with sample apps)
- `bash scripts/build-release.sh launcher`: `release/launcher/Fieldhouse-Launcher-Setup.exe`

Settings and tiles are saved in `%APPDATA%\Fieldhouse Launcher\launcher.json`.
