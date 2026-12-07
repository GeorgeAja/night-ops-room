# NIGHT OPS ROOM

**A tiny pixel-art office where your AI agents actually live.** Two (or twenty) A2A agents
share one room: when an agent's endpoint answers, its character sits down at a desk and works;
when it goes dark, the character walks to bed and sleeps.

![NIGHT OPS ROOM — top-down pixel scene](docs/room.png)

Runs on **Python 3 stdlib only** — no pip, no npm, no CDN, no image assets. Every tile,
prop and character is drawn procedurally on a 480×320 canvas and integer-scaled on screen.

---

## Quick start

```
python server.py                 # http://127.0.0.1:7788/
```

Open <http://127.0.0.1:7788/>. The server binds to `127.0.0.1` only.
Without any agent running the page still works: it drops into *static mode* and shows the
room with everyone offline.

```
python server.py --port 8080     # different port
python server.py --probe         # print one presence probe as JSON and exit
```

Windows shortcuts: double-click `start.bat` (local) or `start-lan.bat` (exposes the page on
the LAN for a second screen).

## How presence works

An agent is **online** when `<url>/.well-known/agent-card.json` answers HTTP 2xx with a JSON
object — the standard A2A agent card. There is no agent-side plugin, no heartbeat, no websocket:
the page polls the server, and the server probes the cards.

```
browser ──GET /api/presence──▶ server.py ──probe (parallel, 1.5 s)──▶ each A2A endpoint
        ◀──JSON state─────────           ◀──agent card────────────────
```

| Default endpoint | Agent    | Role                            |
|------------------|----------|---------------------------------|
| `127.0.0.1:9900` | `titan`  | Orchestrator (Hermes `default`) |
| `127.0.0.1:9901` | `viper`  | Security (Hermes `agent2`)      |
| `127.0.0.1:9902` | `recon`  | Sub-agent (`recon-worker`)      |
| `127.0.0.1:9903` | `review` | Sub-agent (`review-worker`)     |

Any A2A-compatible agent works — Hermes, or anything else that serves an agent card.

## The room

The engine renders a 30×20 tile interior (layouts `kantor` / `terbuka` / `malam`) with an
office, a bedroom, a lounge and a corridor. Agents get a desk with a nameplate and a colour
taken from their agent card; the monitor glows while they're online.

- **Control bar** — `Tambah Agent` (name + A2A port + colour, kept in
  `localStorage["nightops.agents"]`, probed via `/api/presence?extra=id:port`),
  `Layout` (cycles room layouts), `Settings` (labels, room clock, light effects, animation,
  persisted in `localStorage["nightops.settings"]`).
- **Keyboard** — `Tab` cycles agents, `Enter` opens the detail drawer, `Esc` closes it.
- **Manual override** — pick *Paksa bekerja* / *Paksa tidur* in the drawer to pin an agent
  regardless of its real state. Shown with a `MANUAL` badge, stored in
  `localStorage["nightops.override.<id>"]`, cleared by *Otomatis*. The real API data stays
  visible in the panel rows, so an override never hides the truth.
- Agents the page has never seen before are adopted automatically: they take the next free
  desk and get a nameplate and a colour.

A second scene ships alongside the default page:

| Page | Style |
|---|---|
| `index.html` | **top-down pixel art** (default) — tile room, 16-bit characters, control bar |
| `iso.html` | isometric flat SVG — the earlier take, kept for comparison |

## `GET /api/presence`

- Probes all agents **in parallel**, 1.5 s timeout each; always answers in < 2 s.
- Results cached server-side for **4 s** (refresh storms don't hammer the agents).
- `firstSeenTs` / `lastSeenTs` live in memory for the life of the process; `lastSeenTs` only
  advances on a successful probe.
- `error` is one of `TIMEOUT`, `REFUSED`, `HTTP_<code>`, `BAD_JSON`, or `null`.
- One log line per request on stderr, e.g. `GET /api/presence 200 8ms`.
- `/favicon.ico` returns 204, directory listing is disabled, `..` paths get 403, everything is
  `Cache-Control: no-store`.
- `?extra=<id>:<port>,<id>:<port>` probes ad-hoc agents without touching `config.json`; the
  extra list is part of the cache key, so each set gets its own 4 s entry.

## Configuration

`config.json` decides who appears in the room:

```json
{
  "agents": {
    "titan": { "label": "Titan", "role": "Orchestrator", "port": 9900,
               "url": "http://127.0.0.1:9900", "accent": "#8B7BFF" }
  },
  "server": { "port": 7788 }
}
```

`label`, `role` and `accent` are passed through to the UI so each agent keeps its own colour.
Add a worker by appending an entry (and enabling `platforms.a2a` in that agent's config).

## File map

```
index.html              shell: topbar, scene host, roster, drawer
assets/styles.css       Midnight theme, hairlines, phone layout
assets/pixel.js         pixel engine: fixed 480x320 canvas, sprite-from-characters renderer
assets/world.js         tile room: floors, walls, furniture, anchors, spare desks
assets/sprites.js       agent character art (stand / walk / sit / sleep)
assets/app-pixel.js     canvas loop, transitions, hit testing, panel, control bar
assets/presence.js      polling, state machine, override, history
assets/iso.js           isometric projection + primitives (camera: S, OX, OY; viewBox 1340x830)
assets/scene.js         isometric room: walls, floor, desk, chair, monitor, bed, lamps, window
assets/agents.js        isometric figures with desk / walk / sleep poses and keyframes
assets/app.js           wiring for the isometric page
server.py               static file server + parallel A2A presence probe
config.json             agent ids, labels, A2A urls, server port
PIXEL-SPEC.md           binding art spec: palette, tile map, module contracts
SPEC-INTERFACES.md      DOM/JS interface contracts between the modules
```

`PIXEL-SPEC.md` is the contract the pixel scene was built against — palette, tile map,
furniture anchors, module APIs. Read it before changing the art.

To reframe the isometric room, change `S`, `OX`, `OY` in `assets/iso.js` and the `viewBox` in
`iso.html` / `fitViewBox()` in `assets/app.js`; figure anchors are computed by
`computeAnchors()` in `assets/scene.js` and follow the camera automatically.

## `file://` limitation

The pages use classic `<script>` tags, so `index.html` also opens straight from disk. In that
case (or when the server is down) `/api/presence` is unreachable: the banner reads *"Mode
statis — jalankan python server.py untuk deteksi nyata"*, the pill shows `MODE STATIS`, and
every agent is drawn as unknown (grey dot, seated, monitor dark). Overrides still work.

## License

MIT — see [LICENSE](LICENSE).
