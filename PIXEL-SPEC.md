# PIXEL-SPEC.md — top-down pixel-art rebuild (binding contract)

The isometric scene stays as `iso.html` (untouched). The new default page renders a **top-down
pixel-art interior** on canvas, in the spirit of the reference screenshots: dense props, 16-bit
feel, agents as small characters who sit at desks when online and sleep in beds when offline.

Everything is procedural art — no images, no fonts, no CDN. Python stdlib only for the server.

## Engine (already written: assets/pixel.js)

```js
window.PX = {
  W: 480, H: 320, TILE: 16,        // logical resolution, integer-scaled on screen
  canvas(w, h),                    // { el, ctx } with imageSmoothingEnabled = false
  sprite(rows, palette),           // rows of equal length, '.' = transparent -> canvas
  draw(ctx, spr, x, y, flip),      // integer blit
  fill(ctx, x, y, w, h, color),
  speckle(ctx, x, y, w, h, color, seed, density),  // stable dither texture
  shadow(ctx, x, y, w, h, alpha),  // 1px furniture shadow
  rng(seed)
};
```

Rules: never draw at fractional coordinates, never use gradients except the two monitor glows,
never anti-alias text into the canvas (labels are DOM), keep the palette below.

## Map — 30 × 20 tiles (480 × 320 px)

```
x: 0        10        20        29
y0  ┌───────────────────┬─────────┐   ← top wall (1 tile, with a 6px darker cap)
    │  OFFICE (wood)    │ CORRIDOR│
    │  titan desk       │ lockers │
    │  viper desk       │ vending │
y12 ├───────┬───────────┤ plants  │
    │ BEDROOM│ LOUNGE   │ chairs  │
y19 └───────┴───────────┴─────────┘
```

- Walls: 1-tile ring, face colour on the bottom edge of each wall tile so it reads as volume.
- Office floor: wood planks, `speckle` grain, plank seams every 4 px vertically.
- Bedroom floor: carpet `#2F3340` with a lighter inset rug.
- Lounge floor: darker wood.
- Corridor floor: grey tiles `#3E4350` with 1px grout.
- Doors: 2-tile gaps in the interior walls, drawn as darker floor + threshold line.

Furniture anchors (tile coordinates, adjust only to avoid collisions):
- Titan desk footprint `(3,3)-(5,4)`, chair at `(4,5)`, monitor on the desk top edge.
- Viper desk footprint `(14,3)-(16,4)`, chair at `(15,5)`.
- Empty desks for atmosphere at `(8,2)` and `(10,8)`.
- Titan bed `(2,14)-(3,16)`, pillow at the top end, sleep anchor `(3,14)`.
- Viper bed `(6,14)-(7,16)`, sleep anchor `(7,14)`.
- Lounge: sofa at `(12,16)-(13,17)`, round table `(15,15)`, plants, coffee machine on the
  corridor wall, water cooler.
- Corridor: lockers `(22,2)-(23,3)`, vending machine `(26,2)`, extra chairs, plants, a bin.

## Palette

```
wallFace #2A2233  wallTop #3A2F45  wallTrim #4A3B58
wood1 #7A5638  wood2 #6B4A33  wood3 #5C3F2B  woodDark #4A3223
carpet #2F3340  carpetLite #353A49  tileA #3E4350  tileB #464C5B  grout #2C303A
deskTop #8A6A46  deskEdge #6B5034  deskDark #563F29
metal #565D6B  metalDark #3B414D  metalLite #6E7686
screenOff #1B2230  screenOn #7FD3E8  glow rgba(127,211,232,.25)
chairSeat #A2453F  chairDark #7A322E  chairBase #3B414D
plantPot #8A5A3B  leaf #4E8C53  leafDark #3A6B40
sofa #3C4A63  sofaDark #2E3A4F  rug #463A5E  rugEdge #5A4A78
warm #FFB871  lamp #FFD9A0  paper #E8E4D8
titan #8B7BFF  viper #A8E85C  warn #FF6B6B
ink #ECECF2  muted #8E8E9E  line #22222E
```

## Module contracts (binding)

```js
// assets/world.js
window.World = {
  build(),   // -> {
             //   bg:       canvas 480x320 (floor, walls, furniture, room lighting)
             //   overlay:  canvas 480x320 transparent (chair backs + desk front edges
             //             that must paint OVER a seated agent)
             //   anchors:  { titan: { desk:{x,y}, bed:{x,y} }, viper: {…} },   // feet/base point in px
             //   tags:     { titan:{x,y}, viper:{x,y} },                        // where the DOM name tag sits
             //   bounds:   { deskTitan:[x,y,w,h], … }                           // clickable regions
             // }
};

// assets/sprites.js
window.Sprites = {
  build(agentId, { accent }),  // -> {
                               //   stand:  canvas 10x16  (facing down, idle)
                               //   walk:   [canvas, canvas]  2-frame walk cycle
                               //   sit:    canvas 10x14  (back view, at the desk)
                               //   sleep:  canvas 22x12  (lying under a blanket, head on pillow)
                               // }
  zzz: canvas                 // small "z" glyph pair drawn above a sleeper
};

// assets/app-pixel.js — owns the canvas, the loop and the DOM wiring.
```

Sprite drawing convention: `stand`/`walk` are 10×16 with the feet on the last row; draw them at
`(x - 5, y - 16)`. `sit` is 10×14 drawn at `(x - 5, y - 14)`. `sleep` is 22×12 drawn centred on
the bed anchor.

## Behaviour carried over from the isometric build

- Same status logic: `/api/presence`, 15 s poll, override, history — `assets/presence.js` is reused
  unchanged, do not touch it.
- Online → agent sits at the desk, monitor on; offline → agent lies in bed, monitor off.
- Transition: 1.2 s walk between anchors (two-frame cycle, 150 ms per frame, one bob), then the
  target pose. Interruptible: a new change clears the pending timer.
- Control bar bottom-left, pixel style: `Tambah Agent`, `Layout`, `Settings`.
  - **Tambah Agent** — small modal: nama, port A2A, warna. Appends an agent to
    `localStorage["nightops.agents"]`; new agents reuse the first free desk and start as
    `Tidak diketahui`. They also appear in the roster and can be removed from their panel.
  - **Layout** — cycles three furniture arrangements (`kantor`, `terbuka`, `malam`) by re-running
    `World.build()` with a variant flag; agents keep their state.
  - **Settings** — popover with checkboxes persisted in `localStorage["nightops.settings"]`:
    `Label nama`, `Jam ruangan` (small wall clock), `Efek cahaya` (monitor glow + lamp pools),
    `Animasi`.
- Accessibility: the canvas is a single focusable element with an `aria-label`; every agent also
  has a focusable DOM name tag in the footer roster (already exists). Clicking the canvas hits the
  agent whose `bounds` contain the point.
- Crispness: integer scale only, `image-rendering: pixelated`, canvas CSS size set in JS on resize.
