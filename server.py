#!/usr/bin/env python3
"""NIGHT OPS ROOM - static file server + /api/presence A2A probe proxy.

Python 3 stdlib only. See CLAUDE.md section 2 for the contract.

    python server.py               # serve on http://127.0.0.1:7788/
    python server.py --port 8080   # custom port
    python server.py --probe       # print one presence result as JSON and exit
"""

import argparse
import concurrent.futures
import json
import mimetypes
import socket
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CONFIG_PATH = ROOT / "config.json"
HOST = "127.0.0.1"
DEFAULT_PORT = 7788
CARD_PATH = "/.well-known/agent-card.json"
PROBE_TIMEOUT = 1.5      # per-request timeout (s)
PROBE_DEADLINE = 1.7     # hard wall-clock cap for the whole parallel probe (s)
CACHE_TTL = 4.0          # server-side cache (s)

# Never route localhost probes through a system proxy.
_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))
_EXECUTOR = concurrent.futures.ThreadPoolExecutor(max_workers=8, thread_name_prefix="probe")

_state_lock = threading.Lock()
_seen = {}               # id -> {"firstSeenTs": int|None, "lastSeenTs": int|None}
_cache = {"at": 0.0, "payload": None}


def now_ms():
    return int(time.time() * 1000)


def load_agents():
    """Return {id: url} from config.json (agents.<id>.url)."""
    try:
        data = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        print("config.json unreadable: %s" % exc, file=sys.stderr)
        return {}
    agents = data.get("agents") or {}
    return {aid: str(a.get("url", "")).rstrip("/") for aid, a in agents.items() if a.get("url")}


def load_meta():
    """Optional presentation fields (label/role/accent) from config.json, per agent."""
    try:
        data = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        agents = data.get("agents") or {}
    except Exception:
        return {}
    out = {}
    for aid, spec in agents.items():
        if not isinstance(spec, dict):
            continue
        meta = {k: spec[k] for k in ("label", "role", "accent") if isinstance(spec.get(k), str)}
        if meta:
            out[aid] = meta
    return out


def classify_error(exc):
    """Map an exception to TIMEOUT / REFUSED / HTTP_<code> / BAD_JSON."""
    if isinstance(exc, urllib.error.HTTPError):
        return "HTTP_%d" % exc.code
    if isinstance(exc, ValueError):
        return "BAD_JSON"
    reason = getattr(exc, "reason", exc)
    if isinstance(reason, (socket.timeout, TimeoutError)) or "timed out" in str(reason).lower():
        return "TIMEOUT"
    return "REFUSED"


def empty_result(error, latency_ms=None, status=None):
    return {
        "online": False, "httpStatus": status, "latencyMs": latency_ms, "error": error,
        "name": None, "version": None, "description": None, "url": None,
        "capabilities": None,
    }


def fetch_card(base_url):
    """Fetch and parse one agent card. Returns a partial result dict."""
    started = time.monotonic()
    req = urllib.request.Request(base_url + CARD_PATH, headers={
        "Accept": "application/json", "User-Agent": "nightops-presence/1.0"})
    try:
        with _OPENER.open(req, timeout=PROBE_TIMEOUT) as resp:
            status = resp.status
            body = resp.read(256 * 1024)
        latency = int((time.monotonic() - started) * 1000)
        try:
            card = json.loads(body.decode("utf-8"))
            if not isinstance(card, dict):
                raise ValueError("card is not an object")
        except (ValueError, UnicodeDecodeError):
            return empty_result("BAD_JSON", latency, status)
    except Exception as exc:  # noqa: BLE001 - every failure becomes a status code
        latency = int((time.monotonic() - started) * 1000)
        status = exc.code if isinstance(exc, urllib.error.HTTPError) else None
        return empty_result(classify_error(exc), latency, status)
    caps = card.get("capabilities")
    return {
        "online": True, "httpStatus": status, "latencyMs": latency, "error": None,
        "name": card.get("name"), "version": card.get("version"),
        "description": card.get("description"), "url": card.get("url") or base_url + "/",
        "capabilities": caps if isinstance(caps, dict) else None,
    }


def stamp(aid, result, checked_at):
    """Attach firstSeenTs / lastSeenTs (lastSeenTs only moves on success)."""
    with _state_lock:
        seen = _seen.setdefault(aid, {"firstSeenTs": None, "lastSeenTs": None})
        if result["online"]:
            if seen["firstSeenTs"] is None:
                seen["firstSeenTs"] = checked_at
            seen["lastSeenTs"] = checked_at
        result["firstSeenTs"] = seen["firstSeenTs"]
        result["lastSeenTs"] = seen["lastSeenTs"]
    result["checkedAt"] = checked_at
    return result


def probe_all(extra=None):
    """Probe every configured agent (plus ad-hoc ones from ?extra=) in parallel."""
    agents = load_agents()
    if extra:
        agents.update(extra)
    checked_at = now_ms()
    futures = {aid: _EXECUTOR.submit(fetch_card, url) for aid, url in agents.items()}
    concurrent.futures.wait(futures.values(), timeout=PROBE_DEADLINE)
    out = {}
    for aid, fut in futures.items():
        if fut.done() and fut.exception() is None:
            result = fut.result()
        else:
            fut.cancel()
            result = empty_result("TIMEOUT", int(PROBE_DEADLINE * 1000))
        out[aid] = stamp(aid, result, checked_at)
    meta = load_meta()
    for aid, entry in out.items():
        if aid in meta:
            entry.update(meta[aid])
    return {"ts": now_ms(), "source": "a2a", "agents": out}


def parse_extra(query):
    """?extra=scout:9902,ops:9903 -> {id: 'http://127.0.0.1:PORT'} (config wins on clashes)."""
    raw = (urllib.parse.parse_qs(query).get("extra") or [""])[0]
    out = {}
    for item in raw.split(","):
        item = item.strip()
        if not item or ":" not in item:
            continue
        aid, _, port = item.partition(":")
        aid = "".join(ch for ch in aid if ch.isalnum() or ch in "-_")[:24]
        if not aid or not port.isdigit() or not (0 < int(port) < 65536):
            continue
        out[aid] = "http://127.0.0.1:%d" % int(port)
    return out


def get_presence(extra=None):
    """Cached presence: at most one probe round per CACHE_TTL seconds, per extra-set."""
    key = ",".join(sorted("%s:%s" % (k, v) for k, v in (extra or {}).items()))
    with _cache_lock:
        fresh = time.monotonic() - _cache["at"] < CACHE_TTL
        if _cache["payload"] is not None and fresh and _cache.get("key") == key:
            return _cache["payload"]
        payload = probe_all(extra)
        _cache["payload"] = payload
        _cache["at"] = time.monotonic()
        _cache["key"] = key
        return payload


_cache_lock = threading.Lock()


class Handler(BaseHTTPRequestHandler):
    server_version = "NightOps/1.0"
    sys_version = ""

    def log_message(self, fmt, *args):  # silence default access log
        pass

    def log_line(self, status):
        ms = int((time.monotonic() - self._t0) * 1000)
        path = urllib.parse.urlsplit(self.path).path
        sys.stderr.write("%s %s %d %dms\n" % (self.command, path, status, ms))
        sys.stderr.flush()

    def send_body(self, status, body, ctype, head_only=False):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store, max-age=0")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if not head_only:
            self.wfile.write(body)
        self.log_line(status)

    def send_text(self, status, text, head_only=False):
        self.send_body(status, text.encode("utf-8"), "text/plain; charset=utf-8", head_only)

    def do_HEAD(self):
        self.handle_get(head_only=True)

    def do_GET(self):
        self.handle_get(head_only=False)

    def handle_get(self, head_only):
        self._t0 = time.monotonic()
        path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
        if path == "/favicon.ico":
            self.send_response(204)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return self.log_line(204)
        if path == "/api/presence":
            extra = parse_extra(urllib.parse.urlsplit(self.path).query)
            body = json.dumps(get_presence(extra)).encode("utf-8")
            return self.send_body(200, body, "application/json; charset=utf-8", head_only)
        self.serve_static(path, head_only)

    def resolve(self, path):
        """Map a URL path to a file inside ROOT, or None (traversal / missing)."""
        parts = [p for p in path.replace("\\", "/").split("/") if p]
        if any(p == ".." or ":" in p for p in parts):
            return None
        target = (ROOT.joinpath(*parts) if parts else ROOT).resolve()
        try:
            target.relative_to(ROOT)
        except ValueError:
            return None
        if target.is_dir():
            target = target / "index.html"  # never list directories
        return target if target.is_file() else False

    def serve_static(self, path, head_only):
        target = self.resolve(path)
        if target is None:
            return self.send_text(403, "403 Forbidden\n", head_only)
        if target is False:
            return self.send_text(404, "404 Not Found\n", head_only)
        ctype = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype += "; charset=utf-8"
        try:
            body = target.read_bytes()
        except OSError:
            return self.send_text(500, "500 Internal Server Error\n", head_only)
        self.send_body(200, body, ctype, head_only)


def main():
    mimetypes.add_type("application/javascript", ".js")
    mimetypes.add_type("text/css", ".css")
    mimetypes.add_type("image/svg+xml", ".svg")
    parser = argparse.ArgumentParser(description="NIGHT OPS ROOM server")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--host", default=HOST,
                        help="bind address; use 0.0.0.0 to allow phones on the same Wi-Fi")
    parser.add_argument("--probe", action="store_true", help="print one probe as JSON and exit")
    args = parser.parse_args()

    if args.probe:
        print(json.dumps(probe_all(), indent=2))
        return 0

    httpd = ThreadingHTTPServer((args.host, args.port), Handler)
    httpd.daemon_threads = True
    shown = "127.0.0.1" if args.host in ("0.0.0.0", "", "::") else args.host
    print("NIGHT OPS ROOM -> http://%s:%d/  (Ctrl+C to stop)" % (shown, args.port), flush=True)
    if args.host == "0.0.0.0":
        print("LAN mode: open http://<ip-pc-ini>:%d/ from a phone on the same Wi-Fi" % args.port, flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
