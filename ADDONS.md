# Writing a Fieldhouse add-on

An add-on is any web service that answers two kinds of requests. The format follows
Stremio's add-on protocol, so if you've seen a Stremio add-on, this will look familiar.
Fieldhouse calls add-ons through its local server, so add-ons don't need CORS headers
(it doesn't hurt to send them).

## 1. Manifest

`GET {base}/manifest.json`

```json
{
  "id": "com.example.myaddon",
  "version": "1.0.0",
  "name": "My Source",
  "description": "What this add-on provides",
  "resources": ["stream"],
  "types": ["event"],
  "idPrefixes": ["espn:"]
}
```

- `types` must include `"event"`.
- `idPrefixes` is optional. Use it to limit an add-on to certain leagues, e.g. `["espn:nfl:", "espn:nba:"]`.

## 2. Streams for an event

`GET {base}/stream/event/{id}/{extra}.json`

- `id` is `espn:{league}:{espnEventId}`, URL-encoded, e.g. `espn%3Anfl%3A401772938`.
  League keys are in `src/leagues.ts` (`nfl`, `nba`, `wnba`, `mlb`, `ncaaf`, `ncaam`, `ncaaw`, `nhl`, `ufc`, `pfl`, `worldcup`, `fiba`, `friendly`, `ucl`).
- `extra` is a query string with event details, so the add-on doesn't have to look anything up:

| key | example |
| --- | --- |
| `league` | `nfl` |
| `sport` | `football` |
| `title` | `Broncos at Chiefs` |
| `start` | `2026-10-30T00:15Z` |
| `home`, `homeName` | `KC`, `Kansas City Chiefs` |
| `away`, `awayName` | `DEN`, `Denver Broncos` |
| `broadcasts` | `Prime Video,KSHB` |

Response:

```json
{
  "streams": [
    { "name": "My Source", "title": "1080p feed", "description": "Optional detail", "url": "https://…/index.m3u8" },
    { "name": "My Source", "title": "Open on the website", "externalUrl": "https://…" }
  ]
}
```

- `url` plays in Fieldhouse's player: HLS (`.m3u8`), DASH (`.mpd`), MPEG-TS, FLV, or a video
  file (`.mp4`, `.webm`). Links without a file extension are identified by reading their first bytes.
- `externalUrl` opens in the browser instead.
- Return `{ "streams": [] }` when you have nothing for the event.

### Streams that need request headers

Some providers only serve a stream with a particular `User-Agent`, `Referer` or token header.
Use Stremio's `behaviorHints` for these:

```json
{
  "title": "1080p feed",
  "url": "https://…/index.m3u8",
  "behaviorHints": {
    "notWebReady": true,
    "proxyHeaders": { "request": { "User-Agent": "MyPlayer/1.0", "Referer": "https://provider.example/" } }
  }
}
```

Streams with headers always play through Fieldhouse's local relay, which adds the headers to every
request, including the playlist, its segments and encryption keys. `notWebReady: true` alone also
forces the relay. Because the Apple TV fetches streams itself, these streams can't be AirPlayed.

## 3. Channel catalogs (optional)

For 24/7 channels rather than scheduled games, list a catalog of type `tv` (or `channel`) and add
`catalog` to `resources`. The channels appear on Fieldhouse's **Channels** page.

```json
{
  "resources": ["stream", "catalog"],
  "types": ["event", "tv"],
  "catalogs": [{ "type": "tv", "id": "my-channels", "name": "My Channels" }]
}
```

`GET {base}/catalog/tv/my-channels.json`

```json
{ "metas": [{ "id": "mychannels:espn", "type": "tv", "name": "ESPN", "logo": "https://…/logo.png" }] }
```

When a channel is picked, Fieldhouse asks for its streams with
`GET {base}/stream/tv/{id}.json` (no `extra`), and the response format is the same as for events.
An add-on can provide only catalogs, only event streams, or both.

## Installing

Run your add-on, then in Fieldhouse open **Sources → Add-ons** and paste its manifest URL.
`addons/sample-addon/server.mjs` is a complete working example. Its **Test Channels** catalog covers
each format the player handles (HLS with audio and subtitle tracks, DASH, MPEG-TS, and a stream that
needs a header), so it doubles as a player test bench.
