# Fieldhouse

A personal live-sports guide and player. The front page shows every game for today
and the next two days, grouped by league (pro football, basketball, baseball, then
college, then hockey, fighting and international events), each with a generated
matchup thumbnail. Pick a game to open the player and choose from the streams your
sources found.

## Running it

Needs Node.js 20.19+ (`brew install node`). The Mac app's AirPlay helper also needs Apple's command
line tools (`xcode-select --install`).

Newer npm versions skip packages' own install steps, which leaves Electron without its app files.
`npm install` checks for this and finishes Electron's install itself (`scripts/fix-electron.mjs`).

```bash
npm install
npm run dev          # browser, with live reload: http://127.0.0.1:5173
npm start            # browser, production build: http://127.0.0.1:4747
npm run app          # desktop window (Electron)
```

### Website (fieldhousetv.app)

The same app, hosted on Cloudflare behind a sign-in, with account requests approved by the admin,
a user agreement before adding sources, and phone and tablet layouts. See [cloud/README.md](cloud/README.md).

### Mac app

```bash
npm run package:mac   # builds release/Fieldhouse.app and copies it to /Applications
```

Rerun it after changing the code to update the installed app. The icon is drawn in
`build/icon.svg`. After editing it, run `npm run icon` and then `npm run package:mac`.

## Where the data comes from

- **Schedule, scores, logos, flags:** ESPN's public scoreboard API. No key or login.
  Boxing and the Olympics aren't in that API yet; they'll need another schedule source.
- **Video:** whatever sources you attach under **Sources**:
  - **Add-ons:** small web services that return streams for an event. See [ADDONS.md](ADDONS.md).
    Try the included example with `npm run sample-addon`, then install
    `http://127.0.0.1:7001/manifest.json`.
  - **Playlists:** M3U playlists from an IPTV service, an HDHomeRun tuner
    (`http://<tuner-ip>/lineup.m3u`) or your own media server. Channels are matched to games by
    network name (e.g. "ESPN") or by both team names. You can also search all your channels
    from the player. Provider headers in the playlist (`#EXTVLCOPT:http-user-agent=…`,
    `#EXTHTTP:{…}`, or `url|User-Agent=…`) are applied automatically.
  - **IPTV logins (Xtream Codes):** a server address, username and password. The login is checked
    when you sign in, and the account's live channels are listed like a playlist's.
  - **A pasted stream link** on any game's page (also accepts `url|User-Agent=…&Referer=…`).
- **24/7 channels:** the **Channels** page lists every playlist channel plus channel catalogs from
  add-ons, with search.

## The player

- **Formats:** HLS, DASH, MPEG-TS, FLV and MP4/WebM. Links without an extension are identified by
  reading their first bytes.
- **Relay:** each stream is tried directly first. If it blocks cross-origin playback, or the source
  requires request headers, it plays through the local relay, which has no time limit.
- **Reconnects:** when a live stream drops or freezes for 20 seconds, the player reconnects on its
  own, waiting 1, 2, 4… up to 30 seconds between tries (8 tries), then offers **Try again**.
- **Settings menu:** quality (or Auto), audio language and subtitles, when the stream has more
  than one option.

## AirPlay

- **Mac app:** the **AirPlay** button opens Apple's device menu right in the app. Chromium (which
  Electron is built on) can't AirPlay, so the app hands the stream to a small native helper
  (`native/airplay/main.swift`, built by `npm run build:airplay`) that plays it with Apple's AVPlayer.
  While the Apple TV is playing, the app shows Pause/Play, Go to live and Stop AirPlay. Picking
  another source keeps playing on the Apple TV.
- **Safari:** the button opens Safari's own AirPlay menu. In Safari, HLS plays with Safari's
  built-in support (not hls.js), which is what allows AirPlay.
- **Chrome on a Mac:** the button offers a link to open in Safari.

The Apple TV fetches the stream itself. For streams that need the relay or request headers, the
Mac app makes its relay reachable on your home network so the Apple TV can go through it. Other
devices can only reach the stream relay, nothing else, and only with a random key that changes every
launch. The first time, macOS may ask whether Fieldhouse can accept incoming connections or find
devices on your network. Allow both. From Safari these streams can't be AirPlayed.

Apple TV only accepts HLS and plain video files over AirPlay, so DASH, MPEG-TS and FLV streams
can't be sent. The button explains this. macOS Screen Mirroring (Control Center) works from any app as a fallback. macOS Screen Mirroring (Control Center) works from
any app as a fallback.

## How it fits together

```
src/            React app (front page, thumbnails, channels, sources)
src/player/     playback engines (hls.js, dash.js, mpegts.js, native) and format detection
server/api.mjs  local API: /api/fetch (add-ons, playlists), /api/hls (stream relay),
                /api/probe (format detection)
server/server.mjs  serves the built app + API (used by npm start and Electron)
electron/       desktop wrapper (starts the server and the AirPlay helper)
native/airplay/ Swift AirPlay helper for the Mac app
addons/         example add-on and player test channels
```

## Later

- Packaged Mac/Windows installers (electron-builder).
- Apple TV: a native tvOS app that reads the same schedule and add-on protocol.
