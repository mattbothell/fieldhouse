package com.mattbothell.fieldhouse;

import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * The Android version of the desktop app's local relay (server/api.mjs). The web app asks
 * its own address for /api/fetch, /api/hls, /api/probe and /api/hls/stop; those requests are
 * answered here, natively, so playlists, add-ons and streams load without the browser's
 * cross-origin limits and with the headers a source needs. Everything else is served as usual.
 */
public class Relay extends BridgeWebViewClient {
    // IPTV services commonly turn away players they don't recognize, so identify as VLC.
    private static final String USER_AGENT = "VLC/3.0.21 LibVLC/3.0.21";
    private static final int CONNECT_TIMEOUT_MS = 20000;
    private static final int MAX_TEXT_BYTES = 30 * 1024 * 1024;
    private static final Set<String> BLOCKED_HEADERS = new HashSet<>(java.util.Arrays.asList(
        "host", "connection", "content-length", "transfer-encoding", "upgrade", "keep-alive", "te", "trailer"));

    // Open upstream connections by player session, so a stream can be cut off when the app
    // moves on to another one (many IPTV accounts allow a single connection).
    private static final Map<String, Set<HttpURLConnection>> sessions = new ConcurrentHashMap<>();

    public Relay(Bridge bridge) {
        super(bridge);
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        String host = uri.getHost();
        String path = uri.getPath();
        if ("localhost".equals(host) && path != null && path.startsWith("/api/") && "GET".equalsIgnoreCase(request.getMethod())) {
            try {
                switch (path) {
                    case "/api/fetch": return handleFetch(uri, request);
                    case "/api/hls": return handleHls(uri, request);
                    case "/api/probe": return handleProbe(uri, request);
                    case "/api/hls/stop": return handleStop(uri);
                    default: return text(404, "Not found");
                }
            } catch (Exception e) {
                URL target = target(uri);
                return text(502, "Could not reach " + (target != null ? target.getHost() : "the server") + ": " + e.getMessage());
            }
        }
        return super.shouldInterceptRequest(view, request);
    }

    // --- helpers ----------------------------------------------------------------------

    private static WebResourceResponse text(int status, String body) {
        return response(status, "text/plain", body.getBytes(StandardCharsets.UTF_8), null);
    }

    private static WebResourceResponse response(int status, String type, byte[] body, Map<String, String> headers) {
        return stream(status, type, new ByteArrayInputStream(body), headers);
    }

    private static WebResourceResponse stream(int status, String type, InputStream body, Map<String, String> headers) {
        Map<String, String> h = headers != null ? headers : new HashMap<>();
        h.put("Cache-Control", "no-store");
        h.put("Access-Control-Allow-Origin", "*");
        String mime = type;
        String charset = null;
        if (type != null && type.contains(";")) {
            mime = type.substring(0, type.indexOf(';')).trim();
            int i = type.toLowerCase(Locale.ROOT).indexOf("charset=");
            if (i >= 0) charset = type.substring(i + 8).trim();
        }
        // WebResourceResponse rejects 1xx/3xx codes and needs a reason phrase.
        int code = status >= 200 && status < 600 && (status < 300 || status >= 400) ? status : 502;
        return new WebResourceResponse(mime == null ? "application/octet-stream" : mime, charset, code, code < 400 ? "OK" : "Error", h, body);
    }

    private static URL target(Uri uri) {
        String raw = uri.getQueryParameter("url");
        if (raw == null) return null;
        try {
            URL url = new URL(raw);
            String p = url.getProtocol();
            return "http".equals(p) || "https".equals(p) ? url : null;
        } catch (Exception e) {
            return null;
        }
    }

    /** Extra request headers for the source, passed as ?h=<JSON object>. */
    private static Map<String, String> sourceHeaders(Uri uri) {
        Map<String, String> out = new HashMap<>();
        String raw = uri.getQueryParameter("h");
        if (raw == null) return out;
        try {
            JSONObject o = new JSONObject(raw);
            Iterator<String> keys = o.keys();
            int n = 0;
            while (keys.hasNext() && n++ < 20) {
                String name = keys.next();
                Object value = o.get(name);
                if (!name.matches("^[A-Za-z0-9-]+$") || BLOCKED_HEADERS.contains(name.toLowerCase(Locale.ROOT))) continue;
                if (!(value instanceof String) || ((String) value).matches("(?s).*[\\r\\n].*")) continue;
                out.put(name, (String) value);
            }
        } catch (Exception ignored) {
            // Bad header list: send none.
        }
        return out;
    }

    /** Opens the upstream request, following redirects (including http ↔ https, which HttpURLConnection won't). */
    private static HttpURLConnection open(URL url, Uri uri, WebResourceRequest request, int readTimeoutMs) throws IOException {
        Map<String, String> headers = sourceHeaders(uri);
        URL current = url;
        for (int hop = 0; hop < 8; hop++) {
            HttpURLConnection c = (HttpURLConnection) current.openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(CONNECT_TIMEOUT_MS);
            c.setReadTimeout(readTimeoutMs);
            c.setRequestProperty("User-Agent", USER_AGENT);
            for (Map.Entry<String, String> e : headers.entrySet()) c.setRequestProperty(e.getKey(), e.getValue());
            String range = header(request, "Range");
            if (range != null) c.setRequestProperty("Range", range);
            int status = c.getResponseCode();
            if (status >= 300 && status < 400 && c.getHeaderField("Location") != null) {
                current = new URL(current, c.getHeaderField("Location"));
                c.disconnect();
                continue;
            }
            return c;
        }
        throw new IOException("too many redirects");
    }

    private static String header(WebResourceRequest request, String name) {
        for (Map.Entry<String, String> e : request.getRequestHeaders().entrySet()) {
            if (e.getKey().equalsIgnoreCase(name)) return e.getValue();
        }
        return null;
    }

    /** The first byte of a "bytes=N-M" range, or -1. */
    private static long rangeStart(String range) {
        if (range == null) return -1;
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("bytes=(\\d+)-").matcher(range.trim());
        return m.lookingAt() ? Long.parseLong(m.group(1)) : -1;
    }

    private static InputStream body(HttpURLConnection c) throws IOException {
        InputStream in = c.getResponseCode() >= 400 ? c.getErrorStream() : c.getInputStream();
        return in != null ? in : new ByteArrayInputStream(new byte[0]);
    }

    private static byte[] readAll(InputStream in, int max) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) {
            out.write(buf, 0, n);
            if (out.size() > max) throw new IOException("Response too large");
        }
        return out.toByteArray();
    }

    private static void track(String session, HttpURLConnection c) {
        if (session == null || session.isEmpty()) return;
        sessions.computeIfAbsent(session, k -> Collections.newSetFromMap(new ConcurrentHashMap<>())).add(c);
    }

    private static void untrack(String session, HttpURLConnection c) {
        if (session == null) return;
        Set<HttpURLConnection> set = sessions.get(session);
        if (set == null) return;
        set.remove(c);
        if (set.isEmpty()) sessions.remove(session);
    }

    // --- endpoints --------------------------------------------------------------------

    /** /api/fetch?url=… — the remote text body (add-on JSON, M3U playlists, Xtream API). */
    private WebResourceResponse handleFetch(Uri uri, WebResourceRequest request) throws IOException {
        URL url = target(uri);
        if (url == null) return text(400, "Missing or invalid url");
        HttpURLConnection c = open(url, uri, request, 60000);
        try {
            byte[] bytes = readAll(body(c), MAX_TEXT_BYTES);
            String type = c.getContentType();
            return response(c.getResponseCode(), type != null ? type : "text/plain; charset=utf-8", bytes, null);
        } finally {
            c.disconnect();
        }
    }

    private static boolean isPlaylist(URL url, HttpURLConnection c) {
        String type = c.getContentType();
        return (type != null && type.toLowerCase(Locale.ROOT).contains("mpegurl")) || url.getPath().toLowerCase(Locale.ROOT).matches(".*\\.m3u8?$");
    }

    /** Points every URI in an HLS playlist back at the relay, with the source's headers and session. */
    static String rewritePlaylist(String text, URL base, String headerParam, String session) {
        StringBuilder suffix = new StringBuilder();
        if (headerParam != null && !headerParam.isEmpty()) suffix.append("&h=").append(Uri.encode(headerParam));
        if (session != null && !session.isEmpty()) suffix.append("&s=").append(Uri.encode(session));
        StringBuilder out = new StringBuilder();
        for (String line : text.split("\\r?\\n", -1)) {
            String trimmed = line.trim();
            if (trimmed.isEmpty()) {
                out.append(line);
            } else if (trimmed.startsWith("#")) {
                java.util.regex.Matcher m = java.util.regex.Pattern.compile("URI=\"([^\"]+)\"").matcher(line);
                StringBuffer sb = new StringBuffer();
                while (m.find()) m.appendReplacement(sb, java.util.regex.Matcher.quoteReplacement("URI=\"" + relay(base, m.group(1), suffix) + "\""));
                m.appendTail(sb);
                out.append(sb);
            } else {
                out.append(relay(base, trimmed, suffix));
            }
            out.append('\n');
        }
        return out.toString();
    }

    private static String relay(URL base, String uri, CharSequence suffix) {
        try {
            return "/api/hls?url=" + Uri.encode(new URL(base, uri).toString()) + suffix;
        } catch (Exception e) {
            return uri;
        }
    }

    /** /api/hls?url=… — playlists (rewritten) and media bytes, including continuous MPEG-TS streams. */
    private WebResourceResponse handleHls(Uri uri, WebResourceRequest request) throws IOException {
        URL url = target(uri);
        if (url == null) return text(400, "Missing or invalid url");
        String session = uri.getQueryParameter("s");
        // No read timeout on media: a live stream may pause between chunks.
        HttpURLConnection c = open(url, uri, request, 0);
        if (isPlaylist(url, c)) {
            try {
                String text = new String(readAll(body(c), MAX_TEXT_BYTES), StandardCharsets.UTF_8);
                String rewritten = rewritePlaylist(text, c.getURL(), uri.getQueryParameter("h"), session);
                return response(c.getResponseCode(), "application/vnd.apple.mpegurl", rewritten.getBytes(StandardCharsets.UTF_8), null);
            } finally {
                c.disconnect();
            }
        }
        Map<String, String> headers = new HashMap<>();
        for (String name : new String[] {"Content-Length", "Content-Range", "Accept-Ranges"}) {
            String v = c.getHeaderField(name);
            if (v != null) headers.put(name, v);
        }
        track(session, c);
        final HttpURLConnection conn = c;
        // For a Range request, the WebView skips to the range's start in whatever stream it's
        // given, expecting the whole file. The server already sent just the range (206), so
        // that first skip must not drop any bytes.
        final long rangeStart = c.getResponseCode() == 206 ? rangeStart(header(request, "Range")) : -1;
        InputStream in = new FilterInputStream(body(c)) {
            private boolean started = false;

            @Override
            public long skip(long n) throws IOException {
                if (!started && rangeStart > 0 && n == rangeStart) {
                    started = true;
                    return n;
                }
                started = true;
                return super.skip(n);
            }

            @Override
            public int read() throws IOException {
                started = true;
                return super.read();
            }

            @Override
            public int read(byte[] b, int off, int len) throws IOException {
                started = true;
                return super.read(b, off, len);
            }

            @Override
            public void close() throws IOException {
                untrack(session, conn);
                try {
                    super.close();
                } finally {
                    conn.disconnect();
                }
            }
        };
        String type = c.getContentType();
        return stream(c.getResponseCode(), type != null ? type : "application/octet-stream", in, headers);
    }

    private static String sniff(String contentType, byte[] head, int len) {
        String type = contentType == null ? "" : contentType.toLowerCase(Locale.ROOT);
        String text = new String(head, 0, Math.min(len, 512), StandardCharsets.ISO_8859_1);
        if (type.contains("mpegurl") || text.trim().startsWith("#EXTM3U")) return "hls";
        if (type.contains("dash+xml") || text.contains("<MPD")) return "dash";
        if (text.startsWith("FLV") || type.contains("x-flv")) return "flv";
        if (type.contains("mp2t") || (len > 0 && head[0] == 0x47 && (len <= 188 || head[188] == 0x47))) return "mpegts";
        if ((text.length() >= 8 && text.substring(4, 8).equals("ftyp")) || type.startsWith("video/mp4") || type.startsWith("video/webm")) return "native";
        return "unknown";
    }

    /** /api/probe?url=… — reads a stream's first bytes to tell its format. */
    private WebResourceResponse handleProbe(Uri uri, WebResourceRequest request) {
        URL url = target(uri);
        if (url == null) return text(400, "Missing or invalid url");
        String kind = "unknown";
        int status = 0;
        HttpURLConnection c = null;
        try {
            c = open(url, uri, request, 10000);
            status = c.getResponseCode();
            if (status < 400) {
                byte[] head = new byte[1024];
                int len = 0;
                InputStream in = c.getInputStream();
                int n;
                while (len < head.length && (n = in.read(head, len, head.length - len)) > 0) len += n;
                kind = sniff(c.getContentType(), head, len);
            }
        } catch (Exception ignored) {
            // Unreachable: report unknown and let the player try anyway.
        } finally {
            if (c != null) c.disconnect();
        }
        String json = "{\"kind\":\"" + kind + "\",\"status\":" + status + "}";
        return response(200, "application/json", json.getBytes(StandardCharsets.UTF_8), null);
    }

    /** /api/hls/stop?keep=a,b — cuts every relayed stream except those sessions. */
    private WebResourceResponse handleStop(Uri uri) {
        String raw = uri.getQueryParameter("keep");
        Set<String> keep = new HashSet<>();
        if (raw != null) for (String s : raw.split(",")) if (!s.isEmpty()) keep.add(s);
        int stopped = 0;
        for (Map.Entry<String, Set<HttpURLConnection>> e : sessions.entrySet()) {
            if (keep.contains(e.getKey())) continue;
            for (HttpURLConnection c : e.getValue()) {
                // Disconnecting from another thread closes the socket, ending the read.
                new Thread(c::disconnect).start();
                stopped++;
            }
            sessions.remove(e.getKey());
        }
        return response(200, "application/json", ("{\"stopped\":" + stopped + "}").getBytes(StandardCharsets.UTF_8), null);
    }
}
