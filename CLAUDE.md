# NIGHT OPS ROOM — build spec

Personal project (NOT a hackathon). A single-room isometric scene where two AI agents,
**Titan** and **Viper**, are physically present: **online = sitting at an office desk working**,
**offline = asleep in a bed**. Status is detected for real from the local A2A endpoints, with a
manual override for demos.

Everything must run offline on Windows with **Python 3 stdlib only** (no pip, no npm, no CDN,
no external fonts, no image assets). Open `http://127.0.0.1:7788/` after `python server.py`.

---

## 1. Deliverables

```
index.html            shell + SVG scene root
assets/styles.css     all styling (Midnight theme tokens)
assets/iso.js         isometric projection + primitive builders
assets/scene.js       room composition (walls, floor, desk, chair, monitor, bed, props)
assets/agents.js      agent figures: sitting / walking / sleeping poses
assets/presence.js    polling /api/presence, state machine, override, transitions
assets/app.js         wiring: clock, panel, keyboard, rain toggle, boot
server.py             static file server + /api/presence probe proxy
README.md             how to run, ports, override behaviour
```

Classic `<script src>` tags (NOT type=module) so the page also works from `file://`.

---

## 2. server.py — contract

Stdlib only (`http.server`, `urllib.request`, `json`, `concurrent.futures`, `pathlib`).
Bind `127.0.0.1:7788` (override with `--port`). Serve files from the project directory.
No directory listing. Reject path traversal (`..`). Cache pages for 0s while developing.

`GET /api/presence` → JSON, must respond in **< 2 s** even when both targets hang:

```json
{
  "ts": 1765012345678,
  "source": "a2a",
  "agents": {
    "titan": {
      "online": true,
      "httpStatus": 200,
      "latencyMs": 7,
      "error": null,
      "name": "Claude",
      "version": "1.0.0",
      "description": "...",
      "url": "http://127.0.0.1:9900/",
      "capabilities": {"streaming": true},
      "firstSeenTs": 1765000000000,
      "lastSeenTs": 1765012345000,
      "checkedAt": 1765012345678
    },
    "viper": {
      "online": false, "httpStatus": null, "latencyMs": 1204,
      "error": "TIMEOUT",
      "name": null, "version": null, "description": null, "url": null,
      "capabilities": null,
      "firstSeenTs": 1765000000000, "lastSeenTs": 1765009000000,
      "checkedAt": 1765012345678
    }
  }
}
```

Rules:
- Read agent ids/urls from `config.json` (`agents.<id>.url`); probe `url + "/.well-known/agent-card.json"`.
- Probe agents **in parallel**, per-request timeout 1.5 s.
- Server-side cache of 4 s so a page refresh storm cannot hammer the endpoints.
- Keep in-process `firstSeenTs` / `lastSeenTs` per agent; `lastSeenTs` only updates on success.
- `error` values: `"TIMEOUT"`, `"REFUSED"`, `"HTTP_<code>"`, `"BAD_JSON"`, `null`.
- `python server.py --probe` prints one probe result as JSON to stdout and exits (used by tests).
- Log one line per request to stderr: `GET /api/presence 200 8ms`.
- Suppress the default favicon 404 noise (return 204 for `/favicon.ico`).

---

## 3. Scene — geometry contract

`assets/iso.js` must expose (globals, no modules):

```js
const ISO = { S: 1.55, OX: 640, OY: 150 };
function iso(x, y, z) { /* returns [sx, sy] */ }
// sx = OX + (x - y) * 0.866 * S
// sy = OY + (x + y) * 0.5 * S - z * S
function poly(points, fill, opts)              // -> SVG polygon element string
function cuboid(x, y, z, w, d, h, colors)      // -> top + left + right faces (3 polys)
function quad3(a, b, c, d, fill, opts)         // arbitrary 4-point face in world coords
```

Shading for `cuboid`: top face lightest, the face toward +x (screen right) mid, the face toward
+y (screen front-left) darkest. Draw order: for each cuboid emit **left, top, right** — but the
overall paint order of objects must be sorted by `(x + y)` ascending so near objects overlap far
ones. Objects may be placed inside `<g data-depth="x+y">` and sorted once at build time.

World footprint (units): floor `x 0..520`, `y 0..340`. Back walls: at `y = 0` (spans x 0..520,
height 170) and at `x = 0` (spans y 0..340, height 170). Room is open toward the viewer.

Recommended layout (adjust only if a prop collides):
- Titan desk footprint `x 70..240, y 55..125`, desk height 46; chair in front at `(150, 165)`.
- Titan bed `x 45..205, y 225..320`; headboard against the `y = 320` side (front), pillow at the
  `y = 300` end.
- Viper desk mirrored: `x 300..470, y 55..125`, chair at `(380, 165)`.
- Viper bed `x 320..480, y 225..320`.
- Window on the back wall (`y = 0`) spanning `x 175..345`, sill at `z 60..135`, with a night sky
  gradient and a few stars.
- Wall clock on the left wall (`x = 0`) around `y 95..135`, `z 105..145` — hands driven by JS.
- Rug under both zones, plant at `(495, 300)`, shelf/books on the back wall right of the window,
  small nightstand between each bed and desk with a warm lamp.
- Monitors: thin cuboid on a stand, screen face toward the viewer; glow only when the agent sits.

Style: flat isometric, **no strokes**, soft two-step shading, 1 px `#1E1E2A` seam lines optional.
The scene must read clearly at 1280×800 and stay legible on a 900 px-wide window (viewBox scales).

---

## 4. Agent figures

Each agent is one `<g class="agent" data-agent="titan" data-pos="desk">` containing three pose
groups, exactly one visible:

- `g.pose-desk` — seated at the desk, torso leaning slightly forward, head circle, both forearms
  on the keyboard. Typing animation: forearms rotate ±2.5° out of phase (CSS keyframes, 1.1 s,
  infinite). Head has a 3 s subtle bob.
- `g.pose-walk` — standing figure, used only during the transition; slides along the floor from
  the desk position to the bed position with two small vertical bobs (1.2 s total).
- `g.pose-sleep` — lying on the bed under the blanket, only head + shoulder visible on the pillow,
  chest rising 1.5 px every 3.4 s, `z z z` glyphs floating up and fading (staggered 1.2 s).

Body colours: Titan `#8B7BFF` accent with `#2B2540` clothing; Viper `#A8E85C` accent with
`#232C1A` clothing. Head/skin `#F2D8C0`. Both figures ~52–58 units tall when seated.
Each figure is wrapped in a `<title>` for screen readers.

State machine in `presence.js`:

```
desk  --(online -> offline)-->  walk  --(1.2s)-->  sleep
sleep --(offline -> online)-->  walk  --(1.2s)-->  desk
```
Interrupted transitions must be cancelable (`clearTimeout` + class removal) — no stuck poses.
`prefers-reduced-motion: reduce` → no walk pose, instant cross-fade of 150 ms.

---

## 5. UI shell (Indonesian copy, Midnight theme)

Layout: full-bleed scene as the hero; a slim top bar; a right-side detail panel (drawer) that
opens on agent click; a thin footer strip with the connection state.

Tokens (in `:root`):

```
--bg:#08080B  --bg2:#0C0C11  --panel:#101017  --line:#22222E
--ink:#ECECF2  --muted:#8E8E9E  --faint:#5C5C6B
--titan:#8B7BFF  --titan-glow:rgba(139,123,255,.35)
--viper:#A8E85C  --viper-glow:rgba(168,232,92,.30)
--warm:#FFB871  --danger:#FF6B6B
```

Typography: headings `"Inter Tight", system-ui` 700 with `letter-spacing:-.03em`; all data labels
`ui-monospace, "Cascadia Mono", monospace` at 11 px, uppercase, `letter-spacing:.09em`.
No web fonts. Numbers use `font-variant-numeric: tabular-nums`.

Top bar (height 64): brand `NIGHT OPS` + bilingual subtitle `Ruang kerja Titan & Viper`;
right side: live clock `HH:MM:SS` (monospace), rain toggle (`Hujan`), motion toggle (`Animasi`),
and a connection pill (`A2A LIVE` / `A2A OFFLINE` / `MODE STATIS`).

Agent nameplate under each zone in the scene (HTML overlay positioned absolutely over the SVG,
not text inside SVG, so it stays crisp): agent name, role, status dot, one-line status text:
- online: `Di meja · respons 7 ms`
- offline: `Tidur · terakhir aktif 12 mnt lalu`
- override active: append badge `MANUAL`

Detail panel (drawer, 380 px, slides in from the right, `translateX`, 220 ms ease-out):
- header: name, role, big status
- rows: HTTP status, latency, versi, uptime sesi ini (from `firstSeenTs`), last seen, endpoint
- capabilities chips from the agent card
- override controls: `Otomatis` / `Paksa Online` / `Paksa Tidur` (three-segment control)
- activity log: last 8 status changes with timestamps (localStorage per agent)
- close on `Esc`, on backdrop click, focus trapped, focus returns to the agent group

Also include: a legend (3 dots: `Bekerja`, `Tidur`, `Tidak diketahui`), a keyboard hint
(`Tab` untuk memilih agent · `Esc` untuk menutup), and an empty/unknown state where the dot is
grey `--faint` and the figure sits at the desk but the monitor stays dark.

---

## 6. Behaviour

- Poll `/api/presence` every 15 s, plus immediately on load and on `visibilitychange` → visible.
- If `/api/presence` fails (opened via `file://` or server down): banner `Mode statis — jalankan
  python server.py untuk deteksi nyata`, connection pill `MODE STATIS`, all agents unknown.
- Override persists in `localStorage["nightops.override.<id>"]`, no expiry but clearly badged;
  `Otomatis` clears it. Override wins over the API result, but the API data still shows in rows.
- Do not animate more than 2 CSS animations per figure. Respect `prefers-reduced-motion`.
- No layout shift on status change; the scene must not re-render the whole SVG — mutate classes only.
- Rain toggle switches a `<g id="rain">` layer (thin diagonal lines, 40 drops, CSS animation) and
  dims the window. Off by default.
- Clock: `Intl.DateTimeFormat('id-ID', {hour12:false})` for the top bar and SVG wall-clock hands.

---

## 7. Accessibility & quality gates

- Agent groups: `role="button"`, `tabindex="0"`, `aria-label` in Indonesian, visible focus ring
  in the agent accent colour.
- `aria-live="polite"` region announcing status changes, e.g. `Titan sekarang bekerja`.
- Contrast: body text ≥ 4.5:1 on `--bg`; muted text only for secondary labels.
- No console errors or warnings at any viewport. No `!important` unless a documented exception.
- Valid HTML5, all functions ≤ 40 lines where practical, no globals leaking except the documented
  namespaces (`ISO`, `Scene`, `Agents`, `Presence`, `App`).
- Works with JS file order: iso → scene → agents → presence → app.

---

## 8. Definition of done

1. `python server.py` starts, prints the URL, and `/api/presence` returns the documented shape
   with Titan `online: true` and Viper `online: false` on this machine.
2. Page loads with Titan seated and typing, Viper asleep with `z z z`.
3. Clicking Titan opens the panel; `Paksa Tidur` walks Titan to the bed; `Otomatis` walks him back.
4. `Esc` closes the panel; Tab order reaches both agents; no focus trap escape.
5. Rain toggle and clock work; reduced-motion collapses animations.
6. Running `python server.py --probe` prints JSON and exits 0.
7. README documents ports, override, and the `file://` limitation.
