// Example Fieldhouse add-on, and a test bench for the player. It returns public
// test videos for every event, and lists a catalog of "channels" that cover each
// format the player supports (HLS, DASH, MPEG-TS, a stream that needs headers).
//
//   npm run sample-addon   then install  http://127.0.0.1:7001/manifest.json
import http from 'node:http';

const PORT = Number(process.env.PORT) || 7001;
const BASE = `http://127.0.0.1:${PORT}`;
const MUX = 'https://test-streams.mux.dev/x36xhzz';

const manifest = {
  id: 'fieldhouse.sample',
  version: '1.1.0',
  name: 'Test Streams',
  description: 'Public test videos for checking the player. Same streams for every event, plus test channels.',
  resources: ['stream', 'catalog'],
  types: ['event', 'tv'],
  idPrefixes: ['espn:', 'test:'],
  catalogs: [{ type: 'tv', id: 'test-channels', name: 'Test Channels' }],
};

const channels = [
  {
    id: 'test:apple',
    name: 'Apple test (HLS, audio + subtitle tracks)',
    streams: [{ title: 'Adaptive HLS', url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8' }],
  },
  {
    id: 'test:dash',
    name: 'Akamai test (DASH)',
    streams: [{ title: 'DASH', url: 'https://dash.akamaized.net/akamai/bbb_30fps/bbb_30fps.mpd' }],
  },
  {
    id: 'test:mpegts',
    name: 'Mux test (MPEG-TS)',
    streams: [{ title: 'Raw MPEG-TS', url: `${MUX}/url_0/url_462/193039199_mp4_h264_aac_hd_7.ts` }],
  },
  {
    id: 'test:headers',
    name: 'Protected test (needs a header)',
    streams: [{
      title: 'HLS that only plays with the right header',
      url: `${BASE}/protected/playlist.m3u8`,
      behaviorHints: { notWebReady: true, proxyHeaders: { request: { 'X-Sample-Key': 'demo' } } },
    }],
  },
];

function eventStreams(extra) {
  const title = extra.get('title') || 'this event';
  return [
    { name: 'Test Streams', title: 'Apple sample stream (adaptive HLS)', description: `Stand-in for ${title}`, url: channels[0].streams[0].url },
    { name: 'Test Streams', title: 'Mux sample stream (HLS)', description: `Stand-in for ${title}`, url: `${MUX}/x36xhzz.m3u8` },
  ];
}

// A playlist that refuses requests without the X-Sample-Key header, to test header support.
function protectedPlaylist(req, res) {
  if (req.headers['x-sample-key'] !== 'demo') {
    res.writeHead(403, { 'content-type': 'text/plain' });
    return res.end('Missing X-Sample-Key header');
  }
  const segments = [462, 463, 464, 465, 466].map((n) => `#EXTINF:10.0,\n${MUX}/url_0/url_${n}/193039199_mp4_h264_aac_hd_7.ts`).join('\n');
  res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
  res.end(`#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:11\n#EXT-X-PLAYLIST-TYPE:VOD\n${segments}\n#EXT-X-ENDLIST\n`);
}

function send(res, status, body) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
  });
  res.end(JSON.stringify(body));
}

http
  .createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname === '/manifest.json') return send(res, 200, manifest);
    if (pathname === '/protected/playlist.m3u8') return protectedPlaylist(req, res);

    if (pathname === '/catalog/tv/test-channels.json') {
      return send(res, 200, { metas: channels.map(({ id, name }) => ({ id, type: 'tv', name })) });
    }

    // /stream/{type}/{id}.json  or  /stream/{type}/{id}/{extra}.json
    const match = pathname.match(/^\/stream\/([^/]+)\/([^/]+?)(?:\/([^/]*))?\.json$/);
    if (match) {
      const [, type, rawId, extra = ''] = match;
      const id = decodeURIComponent(rawId);
      if (type === 'event') return send(res, 200, { streams: eventStreams(new URLSearchParams(extra)) });
      if (type === 'tv') {
        const channel = channels.find((c) => c.id === id);
        return send(res, 200, { streams: (channel?.streams ?? []).map((s) => ({ name: 'Test Streams', ...s })) });
      }
      return send(res, 200, { streams: [] });
    }
    send(res, 404, { error: 'Not found' });
  })
  .listen(PORT, '127.0.0.1', () => {
    console.log(`Test Streams add-on: ${BASE}/manifest.json`);
  });
