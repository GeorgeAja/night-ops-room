# NIGHT OPS ROOM

A single-room isometric scene where two A2A agents, **Titan** and **Viper**, are physically
present: online = sitting at the desk working, offline = asleep in bed.

Everything runs offline on Windows with **Python 3 stdlib only** — no pip, no npm, no CDN.

Two scenes ship side by side:

| Page | Style |
|---|---|
| `index.html` | **top-down pixel art** (default) — tile room, agents as 16-bit characters, control bar |
| `iso.html` | isometric flat SVG — the earlier take, kept for comparison |

The pixel page adds a control bar: `Tambah Agent` (name + A2A port + colour, stored in
`localStorage["nightops.agents"]`, polled through `/api/presence?extra=id:port`), `Layout`
(cycles `kantor` → `terbuka` → `malam`), and `Settings` (labels, room clock, light effects,
animation — persisted in `localStorage["nightops.settings"]`).

## Run

```
python server.py               # http://127.0.0.1:7788/
python server.py --port 8080   # different port
python server.py --probe       # print one presence probe as JSON and exit (exit code 0)
```

Then open <http://127.0.0.1:7788/>. The server binds to `127.0.0.1` only.

## Ports

| What            | Address                                   |
|-----------------|-------------------------------------------|
| NIGHT OPS page  | `http://127.0.0.1:7788/` (`--port` to change) |
| Titan (A2A)     | `http://127.0.0.1:9900`                   |
| Viper (A2A)     | `http://127.0.0.1:9901`                   |

Agent ids and URLs come from `config.json` (`agents.<id>.url`). An agent is **online** when
`<url>/.well-known/agent-card.json` answers HTTP 2xx with a JSON object.

## `GET /api/presence`

- Probes all agents **in parallel**, 1.5 s timeout each; always answers in < 2 s.
- Results are cached server-side for **4 s** (refresh storms don't hammer the agents).
- `firstSeenTs` / `lastSeenTs` are kept in memory for the life of the server process;
  `lastSeenTs` only advances on a successful probe.
- `error` is one of `TIMEOUT`, `REFUSED`, `HTTP_<code>`, `BAD_JSON`, or `null`.
- Each request logs one line to stderr, e.g. `GET /api/presence 200 8ms`.
- `/favicon.ico` returns 204; directory listing is disabled; `..` paths get 403;
  all responses are `Cache-Control: no-store`.

## Manual override

Click an agent (or Tab to it and press Enter) to open the detail panel, then choose:

- **Otomatis** — follow the real A2A status (clears the override).
- **Paksa bekerja** — force the agent to the desk.
- **Paksa tidur** — force the agent to bed.

The override is stored in `localStorage["nightops.override.<id>"]`, has no expiry, and is
always shown with a `MANUAL` badge. It wins over the API result, but the real API data still
appears in the panel rows. Clicking `Otomatis` clears it.

## Agents in the room

`config.json` decides who appears. Each entry gets a desk, a nameplate and a panel:

| id | endpoint | role |
|---|---|---|
| `titan` | 9900 | Orchestrator (Hermes profile `default`) |
| `viper` | 9901 | Security (Hermes profile `agent2`) |
| `recon` | 9902 | Sub-agent (Hermes profile `recon-worker`) |
| `review` | 9903 | Sub-agent (Hermes profile `review-worker`) |

Agent cards are read from `<url>/.well-known/agent-card.json`; optional `label`, `role` and
`accent` fields are passed through to the UI so each agent keeps its own colour. Add another
worker by appending an entry here and enabling `platforms.a2a` in that Hermes profile.

Agents the page has never seen are adopted automatically: they take the next free desk, get a
nameplate and a colour, and stay removable only if they were added from the UI.

## `/api/presence?extra=<id>:<port>,<id>:<port>`

Ad-hoc agents added from the UI are probed without touching `config.json`. The extra list is
part of the cache key, so each set of extras gets its own 4 s cache entry.

## File map

```
index.html              shell: topbar, scene host, roster, drawer
assets/styles.css       Midnight theme, hairlines, phone layout
assets/iso.js           projection + primitives  (camera: S, OX, OY; viewBox 1340x830)
assets/scene.js         room: walls, floor, desk, chair, monitor, bed, lamps, window, clock, plant
assets/agents.js        figures with desk / walk / sleep poses and their keyframes
assets/presence.js      polling, state machine, override, history
assets/app.js           wiring for the isometric page
assets/pixel.js         pixel engine: fixed 480x320 canvas, sprite-from-characters renderer
assets/world.js         tile room: floors, walls, furniture, anchors, spare desks
assets/sprites.js       agent character art (stand / walk / sit / sleep)
assets/app-pixel.js     canvas loop, transitions, hit testing, panel, control bar
config.json             agent ids, labels, A2A urls, server port
```

To reframe the room, change `S`, `OX`, `OY` in `assets/iso.js` and the `viewBox` in
`index.html` / `fitViewBox()` in `assets/app.js`. The figure anchors are computed by
`computeAnchors()` in `assets/scene.js` and follow the camera automatically.

## `file://` limitation

The page uses classic `<script>` tags, so `index.html` also opens directly from disk. In that
case (or when the server is down) `/api/presence` can't be reached: the page shows the banner
*"Mode statis — jalankan python server.py untuk deteksi nyata"*, the pill reads `MODE STATIS`,
and both agents are shown as unknown (grey dot, seated, monitor dark). Manual overrides still
work. Run `python server.py` for real detection.
