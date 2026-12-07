# Fieldhouse

Personal live-sports guide and player (React + Vite, Electron desktop app, Cloudflare
website in `cloud/`, tvOS app in `tvos/`, Android in `android/`). See README.md.
Stream sources are limited to legal ones (user M3U/IPTV, HDHomeRun, free channels).

## Fieldhouse Launcher (`launcher/`) — current work

A separate Windows app that turns a PC into a Roku/Apple TV-style TV box. Read
`launcher/README.md` first. Decisions already made with the owner:

- Starts with Windows, full screen over the desktop (not an Explorer shell replacement).
  With a mouse/keyboard attached it must be easy to leave: Exit button on mouse move,
  Ctrl+Shift+Q, Menu › Exit to Windows desktop.
- Remote: FLIRC USB receiver (remote buttons arrive as keyboard keys).
- Tiles: installed Start-menu apps plus websites (opened full screen in Edge). No custom tile art.
- Two views: grid (Apple TV style, top shelf) and carousel. Look: "Ember" (near-black,
  off-white, amber #F2A541, Space Grotesk headings). Mockups were approved; show new
  visuals for approval before building them.

Status: v1 was built on a Mac and has **not been run on Windows yet**. Check first:
1. App list and icons (`launcher/electron/windows-apps.ps1`, compiled C# via Add-Type).
2. The Home key (Ctrl+Shift+H) bringing the launcher back over other apps.
3. Websites: Edge opens full screen, and Home closes it (taskkill of the Edge tree).
4. Launching apps via `explorer.exe shell:AppsFolder\<AppID>`.

Commands (repo root): `npm run launcher` (run it), `npm run launcher:dev` (screens in a
browser with sample apps), `bash scripts/build-release.sh launcher` (Git Bash; makes
`release/launcher/Fieldhouse-Launcher-Setup.exe`).

Later: offer it as a download on fieldhousetv.app (`cloud/downloads.js` serves assets of
the *latest* GitHub release, so test builds go out as pre-releases).

## Conventions

- The repo is private; keep it that way. Commits use the repo-local git identity.
- Never commit secrets (Android signing key, `.dev.vars`, admin password files).
