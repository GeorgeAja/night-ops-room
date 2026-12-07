/* NIGHT OPS ROOM — world builder (top-down pixel interior).
   World.build(variant) -> { bg, overlay, anchors, tags, bounds }
   All drawing goes through PX.fill / PX.draw / PX.speckle / PX.shadow at integer coords. */

(function () {
  'use strict';

  var C = {
    wallFace: '#2A2233', wallTop: '#3A2F45', wallTrim: '#4A3B58',
    wood1: '#8A6242', wood2: '#745135', wood3: '#62442E', woodDark: '#4E3626',
    carpet: '#2F3340', carpetLite: '#353A49', tileA: '#3E4350', tileB: '#464C5B', grout: '#2C303A',
    deskTop: '#96704A', deskEdge: '#745135', deskDark: '#5C4130',
    cork: '#9A6E45', cardboard: '#A27B4F', cardDark: '#7E5C38', book: ['#A2453F', '#3C4A63', '#4E8C53', '#C99A4E', '#5A4A78'],
    outline: 'rgba(18,10,6,0.55)', scuff: 'rgba(28,16,8,0.45)',
    metal: '#565D6B', metalDark: '#3B414D', metalLite: '#6E7686',
    screenOff: '#1B2230', screenOn: '#7FD3E8',
    chairSeat: '#A2453F', chairDark: '#7A322E', chairBase: '#3B414D',
    plantPot: '#8A5A3B', leaf: '#4E8C53', leafDark: '#3A6B40',
    sofa: '#3C4A63', sofaDark: '#2E3A4F', rug: '#463A5E', rugEdge: '#5A4A78',
    warm: '#FFB871', lamp: '#FFD9A0', paper: '#E8E4D8',
    titan: '#8B7BFF', viper: '#A8E85C', warn: '#FF6B6B',
    ink: '#ECECF2', muted: '#8E8E9E', line: '#22222E'
  };

  var T = 16;

  /* Fixed layout (logical px). Work zones and beds never move between variants. */
  var L = {
    titanDesk: { x: 48, y: 52 }, viperDesk: { x: 224, y: 52 },
    titanChair: { x: 72, y: 94 }, viperChair: { x: 248, y: 94 },
    titanBed: { x: 32, y: 224 }, viperBed: { x: 96, y: 224 },
    deskW: 48
  };

  /* Per-variant extras: empty desks (top-left px; [128,34] = tile (8,2), [160,130] = tile (10,8))
     and lighting strength. */
  var CLOSED = [[128, 34], [160, 130], [32, 130], [96, 130], [232, 130]];
  var VARIANTS = {
    kantor:  { desks: CLOSED, tint: 0.12, lamp: 1.0 },
    terbuka: { desks: [[128, 34], [24, 130], [80, 130], [136, 130], [192, 130], [248, 130]],
               tint: 0.05, lamp: 0.8 },
    malam:   { desks: CLOSED, tint: 0.32, lamp: 1.7 }
  };

  function F(ctx, x, y, w, h, c) { PX.fill(ctx, x, y, w, h, c); }

  /* 1px darker outline on the left and top edge so furniture separates from the floor. */
  function edge(ctx, x, y, w, h) {
    F(ctx, x - 1, y - 1, w + 1, 1, C.outline);
    F(ctx, x - 1, y, 1, h, C.outline);
  }

  /* ---------- floors ---------- */
  /* Horizontal planks, 3px board + 1px seam = a seam every 4px, staggered end joints. */
  function woodFloor(ctx, x, y, w, h, cols, seed) {
    var r = PX.rng(seed);
    F(ctx, x, y, w, h, cols[0]);
    for (var py = 0, row = 0; py < h; py += 4, row++) {
      F(ctx, x, y + py, w, 3, r() < 0.5 ? cols[0] : cols[1]);
      F(ctx, x, y + py + 3, w, 1, cols[2]);
      var off = (row * 13) % 32;
      for (var px = off; px < w; px += 32) { F(ctx, x + px, y + py, 1, 3, cols[2]); }
    }
    PX.speckle(ctx, x, y, w, h, cols[2], seed + 7, 0.05);
    PX.speckle(ctx, x, y, w, h, cols[3], seed + 11, 0.02);
  }

  function carpetFloor(ctx, x, y, w, h) {
    F(ctx, x, y, w, h, C.carpet);
    PX.speckle(ctx, x, y, w, h, C.carpetLite, 41, 0.18);
    /* inset rug at the foot of the beds */
    var rx = 40, ry = 278, rw = 80, rh = 20;
    F(ctx, rx, ry, rw, rh, C.rugEdge);
    F(ctx, rx + 2, ry + 2, rw - 4, rh - 4, C.rug);
    PX.speckle(ctx, rx + 2, ry + 2, rw - 4, rh - 4, C.rugEdge, 43, 0.08);
    for (var i = rx + 4; i < rx + rw - 4; i += 6) { F(ctx, i, ry + rh / 2 - 1, 2, 2, C.rugEdge); }
  }

  function tileFloor(ctx, x, y, w, h) {
    for (var ty = 0; ty < h; ty += T) {
      for (var tx = 0; tx < w; tx += T) {
        var odd = ((tx + ty) / T) % 2;
        F(ctx, x + tx, y + ty, T, T, odd ? C.tileB : C.tileA);
        F(ctx, x + tx, y + ty, T, 1, C.grout);
        F(ctx, x + tx, y + ty, 1, T, C.grout);
      }
    }
    PX.speckle(ctx, x, y, w, h, C.grout, 61, 0.03);
  }

  function drawFloors(ctx) {
    F(ctx, 0, 0, PX.W, PX.H, C.line);
    woodFloor(ctx, 16, 16, 288, 176, [C.wood1, C.wood2, C.wood3, C.woodDark], 11);   // office
    carpetFloor(ctx, 16, 208, 128, 96);                                              // bedroom
    woodFloor(ctx, 160, 208, 144, 96, [C.wood3, C.woodDark, C.wallFace, C.wood2], 23); // lounge
    tileFloor(ctx, 304, 16, 160, 288);                                               // corridor
  }

  /* ---------- walls + doors ---------- */
  /* Wall block: top colour, trim edges, darker 6px cap (face) on the lower edge,
     plus a 1px floor shadow beneath it so it reads as volume. */
  function wallBlock(ctx, x, y, w, h) {
    F(ctx, x, y, w, h, C.wallTop);
    PX.speckle(ctx, x, y, w, h, C.wallTrim, x * 7 + y, 0.05);
    F(ctx, x, y, w, 1, C.wallTrim);
    F(ctx, x, y, 1, h, C.wallTrim);
    F(ctx, x + w - 1, y, 1, h, C.wallTrim);
    F(ctx, x, y + h - 6, w, 6, C.wallFace);
    F(ctx, x, y + h - 6, w, 1, C.line);
    if (y + h < PX.H) { F(ctx, x, y + h, w, 1, 'rgba(0,0,0,0.35)'); }
  }

  /* Door gap: darker floor + threshold line. vertical = gap in a vertical wall. */
  function door(ctx, x, y, w, h, vertical) {
    F(ctx, x, y, w, h, C.woodDark);
    PX.speckle(ctx, x, y, w, h, C.wood3, x + y, 0.1);
    if (vertical) {
      F(ctx, x + 7, y, 2, h, C.metalLite);
      F(ctx, x + 9, y, 1, h, C.metalDark);
      F(ctx, x, y - 1, w, 1, C.wallFace);
    } else {
      F(ctx, x, y + 7, w, 2, C.metalLite);
      F(ctx, x, y + 9, w, 1, C.metalDark);
      F(ctx, x - 1, y, 1, h, C.wallFace);
      F(ctx, x + w, y, 1, h, C.wallFace);
    }
  }

  function drawWalls(ctx) {
    /* outer ring: verticals first so the horizontal caps overlap them */
    wallBlock(ctx, 0, 0, T, PX.H);
    wallBlock(ctx, PX.W - T, 0, T, PX.H);
    /* interior partitions */
    wallBlock(ctx, 304, 16, T, 80);      // office | corridor, above door
    wallBlock(ctx, 304, 128, T, 80);     // office | corridor, below door (meets row 12)
    wallBlock(ctx, 144, 208, T, 96);     // bedroom | lounge
    wallBlock(ctx, 16, 192, 48, T);      // office / bedroom, left of door
    wallBlock(ctx, 96, 192, 224, T);     // office / bedroom+lounge, right of door
    wallBlock(ctx, 0, 0, PX.W, T);       // top wall
    wallBlock(ctx, 0, PX.H - T, PX.W, T); // bottom wall
    /* two door gaps */
    door(ctx, 64, 192, 32, T, false);    // office -> bedroom
    door(ctx, 304, 96, T, 32, true);     // office -> corridor
  }

  /* ---------- office ---------- */
  /* Desk front edge (also repainted into the overlay for work desks). */
  function deskFront(ctx, x, y) {
    F(ctx, x, y + 22, L.deskW, 3, C.deskEdge);
    F(ctx, x, y + 25, L.deskW, 1, C.deskDark);
  }

  /* 48x26 desk with monitor on the top edge, keyboard, mouse, optional mug. */
  function desk(ctx, x, y, mug) {
    PX.shadow(ctx, x + 1, y + 2, L.deskW + 1, 30, 0.35);
    edge(ctx, x, y, L.deskW, 26);
    F(ctx, x + 2, y + 25, 3, 5, C.deskDark);
    F(ctx, x + L.deskW - 5, y + 25, 3, 5, C.deskDark);
    F(ctx, x, y, L.deskW, 22, C.deskTop);
    F(ctx, x, y, L.deskW, 1, C.wood1);
    PX.speckle(ctx, x, y + 1, L.deskW, 21, C.deskEdge, x * 3 + y, 0.04);
    deskFront(ctx, x, y);
    /* monitor: stand + frame + dark screen (glow is the app's job) */
    F(ctx, x + 21, y + 8, 6, 3, C.metal);
    F(ctx, x + 14, y - 3, 20, 12, C.metalDark);
    F(ctx, x + 14, y - 3, 20, 1, C.metalLite);
    F(ctx, x + 15, y - 1, 18, 8, C.screenOff);
    F(ctx, x + 15, y + 9, 18, 1, 'rgba(0,0,0,0.3)');
    /* keyboard with key speckle, mouse */
    F(ctx, x + 15, y + 12, 18, 5, C.metalDark);
    PX.speckle(ctx, x + 16, y + 13, 16, 3, C.metalLite, x + 5, 0.35);
    F(ctx, x + 37, y + 13, 3, 4, C.metalLite);
    F(ctx, x + 37, y + 13, 3, 1, C.paper);
    if (mug) {
      F(ctx, x + 5, y + 7, 4, 5, C.paper);
      F(ctx, x + 9, y + 8, 1, 2, C.paper);
      F(ctx, x + 6, y + 8, 2, 1, C.woodDark);
    } else {
      F(ctx, x + 4, y + 6, 7, 9, C.paper);           // loose paper
      F(ctx, x + 5, y + 8, 4, 1, C.muted);
      F(ctx, x + 5, y + 10, 5, 1, C.muted);
    }
  }

  /* Office chair seen from behind; seat + base in bg, back drawn separately. */
  function chairSeat(ctx, cx, fy) {
    PX.shadow(ctx, cx - 6, fy - 11, 13, 12, 0.3);
    edge(ctx, cx - 6, fy - 12, 12, 8);
    F(ctx, cx - 5, fy - 1, 10, 1, C.chairBase);
    F(ctx, cx - 1, fy - 4, 2, 3, C.chairBase);
    F(ctx, cx - 6, fy - 12, 12, 8, C.chairSeat);
    F(ctx, cx - 6, fy - 5, 12, 1, C.chairDark);
  }
  function chairBack(ctx, cx, fy) {
    /* Sits low so a seated agent's torso and accent stripe stay readable. */
    F(ctx, cx - 7, fy - 4, 14, 4, C.chairSeat);
    F(ctx, cx - 7, fy - 4, 14, 1, 'rgba(255,255,255,0.15)');
    F(ctx, cx - 7, fy - 1, 14, 1, C.chairDark);
    F(ctx, cx - 7, fy - 4, 1, 4, C.chairDark);
    F(ctx, cx + 6, fy - 4, 1, 4, C.chairDark);
  }

  function plant(ctx, x, y, big) {
    var w = big ? 14 : 10, h = big ? 20 : 14, pw = big ? 8 : 6;
    var px = x + ((w - pw) >> 1);
    PX.shadow(ctx, px, y + h - 6, pw + 1, 7, 0.35);
    edge(ctx, px, y + h - 6, pw, 6);
    F(ctx, px, y + h - 6, pw, 6, C.plantPot);
    F(ctx, px, y + h - 6, pw, 1, C.wood1);
    F(ctx, px, y + h - 1, pw, 1, C.woodDark);
    F(ctx, x + 2, y + 2, w - 4, h - 9, C.leafDark);
    F(ctx, x, y + 4, w, h - 12, C.leafDark);
    PX.speckle(ctx, x + 1, y + 1, w - 2, h - 8, C.leaf, x * 5 + y, 0.45);
    F(ctx, x + (w >> 1), y, 1, 2, C.leaf);
  }

  function bin(ctx, x, y) {
    PX.shadow(ctx, x, y, 9, 10, 0.35);
    edge(ctx, x, y, 8, 9);
    F(ctx, x, y, 8, 9, C.metalDark);
    F(ctx, x, y, 8, 1, C.metalLite);
    F(ctx, x + 1, y + 1, 6, 2, C.line);
    F(ctx, x + 2, y + 1, 2, 1, C.paper);
  }

  /* Whiteboard fully inside the top wall (y 3..13), clear of the 1px trim. */
  function whiteboard(ctx) {
    F(ctx, 180, 3, 46, 10, C.metalLite);
    F(ctx, 181, 4, 44, 8, C.paper);
    F(ctx, 183, 5, 14, 1, C.titan);
    F(ctx, 183, 8, 10, 1, C.viper);
    F(ctx, 200, 5, 1, 5, C.warn);
    F(ctx, 203, 6, 12, 1, C.muted);
    F(ctx, 203, 9, 18, 1, C.muted);
    F(ctx, 196, 13, 14, 1, C.metal);            // marker tray
    F(ctx, 199, 12, 2, 1, C.titan);             // markers
    F(ctx, 203, 12, 2, 1, C.warn);
  }

  /* Cork notice board with pinned papers, on the top wall. */
  function noticeBoard(ctx, x, y) {
    F(ctx, x, y, 30, 10, C.wood3);
    F(ctx, x + 1, y + 1, 28, 8, C.cork);
    PX.speckle(ctx, x + 1, y + 1, 28, 8, C.cardDark, x + 3, 0.15);
    var notes = [[2, 2, 6, 6, C.paper], [10, 2, 5, 5, C.lamp], [17, 3, 6, 5, C.paper], [24, 2, 4, 6, C.screenOn]];
    notes.forEach(function (n) {
      F(ctx, x + n[0], y + n[1], n[2], n[3], n[4]);
      F(ctx, x + n[0] + 1, y + n[1], 1, 1, C.warn);   // pin
    });
    F(ctx, x + 3, y + 5, 4, 1, C.muted);
    F(ctx, x + 18, y + 6, 4, 1, C.muted);
  }

  function picture(ctx, x, y, a, b) {
    F(ctx, x, y, 12, 9, C.woodDark);
    F(ctx, x + 1, y + 1, 10, 7, a);
    F(ctx, x + 1, y + 5, 10, 3, b);
    F(ctx, x + 7, y + 2, 2, 2, C.lamp);
  }

  /* Static wall clock face (the app may overlay live hands). */
  function wallClock(ctx, x, y) {
    F(ctx, x + 2, y, 6, 1, C.metalLite);
    F(ctx, x + 1, y + 1, 8, 7, C.metalLite);
    F(ctx, x + 2, y + 8, 6, 1, C.metalLite);
    F(ctx, x + 2, y + 1, 6, 7, C.paper);
    F(ctx, x + 4, y + 2, 1, 3, C.line);
    F(ctx, x + 4, y + 4, 3, 1, C.line);
  }

  /* Bookshelf against a wall, w x 12, coloured spines on two shelves. */
  function bookshelf(ctx, x, y, w, seed) {
    var r = PX.rng(seed);
    PX.shadow(ctx, x + 1, y + 1, w + 1, 13, 0.4);
    edge(ctx, x, y, w, 12);
    F(ctx, x, y, w, 12, C.woodDark);
    F(ctx, x, y, w, 2, C.wood2);
    F(ctx, x, y, w, 1, C.wood1);
    for (var row = 0; row < 2; row++) {
      var by = y + 3 + row * 5;
      for (var bx = x + 1; bx < x + w - 2; bx += 2) {
        if (r() < 0.12) { continue; }
        F(ctx, bx, by + (r() < 0.3 ? 1 : 0), 2, 4 - (r() < 0.3 ? 1 : 0), C.book[Math.floor(r() * 5)]);
      }
      F(ctx, x, by + 4, w, 1, C.wood3);
    }
  }

  /* 12x16 metal filing cabinet with three drawers. */
  function filingCabinet(ctx, x, y) {
    PX.shadow(ctx, x + 1, y + 1, 13, 17, 0.4);
    edge(ctx, x, y, 12, 16);
    F(ctx, x, y, 12, 16, C.metal);
    F(ctx, x, y, 12, 3, C.metalLite);
    for (var i = 0; i < 3; i++) {
      F(ctx, x + 1, y + 4 + i * 4, 10, 1, C.metalDark);
      F(ctx, x + 5, y + 6 + i * 4, 2, 1, C.ink);
    }
    F(ctx, x + 2, y + 1, 5, 1, C.paper);            // folder on top
  }

  /* Taped cardboard box. */
  function box(ctx, x, y, w, h) {
    PX.shadow(ctx, x + 1, y + 1, w + 1, h + 1, 0.4);
    edge(ctx, x, y, w, h);
    F(ctx, x, y, w, h, C.cardboard);
    F(ctx, x, y + h - 2, w, 2, C.cardDark);
    F(ctx, x + (w >> 1), y, 1, h - 2, C.cardDark);
    F(ctx, x + (w >> 1) - 1, y, 3, 1, C.paper);     // tape
    PX.speckle(ctx, x, y, w, h - 2, C.cardDark, x + y, 0.06);
  }

  /* Floor lamp seen from above: round shade + warm centre. Returns lamp centre. */
  function floorLamp(ctx, x, y) {
    PX.shadow(ctx, x + 1, y + 1, 11, 11, 0.4);
    var rows = [[3, 4], [1, 8], [0, 10], [0, 10], [0, 10], [0, 10], [1, 8], [3, 4]];
    rows.forEach(function (r, i) { F(ctx, x + r[0], y + 1 + i, r[1], 1, C.lamp); });
    F(ctx, x + 3, y, 4, 1, C.outline);
    F(ctx, x + 1, y + 2, 8, 1, C.paper);
    F(ctx, x + 3, y + 4, 4, 2, C.warm);
    F(ctx, x + 1, y + 8, 8, 1, C.warm);
    return { x: x + 5, y: y + 5 };
  }

  function mug(ctx, x, y, c) {
    F(ctx, x, y, 4, 4, c || C.paper);
    F(ctx, x + 4, y + 1, 1, 2, c || C.paper);
    F(ctx, x + 1, y + 1, 2, 1, C.woodDark);
  }

  /* Small debris: paper scraps + crumbs, deterministic. */
  function scraps(ctx, x, y, w, h, seed, n) {
    var r = PX.rng(seed);
    for (var i = 0; i < n; i++) {
      var px = x + Math.floor(r() * w), py = y + Math.floor(r() * h);
      if (r() < 0.35) { F(ctx, px, py, 3, 2, C.paper); F(ctx, px, py + 2, 3, 1, C.scuff); }
      else { F(ctx, px, py, 1, 1, r() < 0.5 ? C.lamp : C.cardDark); }
    }
  }

  function wallDecor(ctx) {
    whiteboard(ctx);
    noticeBoard(ctx, 234, 3);
    picture(ctx, 92, 3, C.sofa, C.leafDark);
    picture(ctx, 108, 3, C.rug, C.warm);
    wallClock(ctx, 152, 3);
  }

  /* Empty desk: papers on the left, mug on the right corner, pushed-in chair. */
  function spareDesk(ctx, x, y, i) {
    desk(ctx, x, y, false);
    mug(ctx, x + 42, y + 4, i % 2 ? C.paper : C.warm);
    F(ctx, x + 3, y + 16, 8, 4, C.lamp);           // sticky pad
    F(ctx, x + 4, y + 17, 5, 1, C.cardDark);
    chairSeat(ctx, x + 24, y + 42);
    chairBack(ctx, x + 24, y + 42);                // empty chairs: back stays in bg
  }

  function officeFloorWear(ctx) {
    PX.speckle(ctx, 16, 16, 288, 176, C.scuff, 97, 0.005);
    PX.speckle(ctx, 60, 86, 220, 40, C.scuff, 131, 0.01);   // worn aisle between rows
    scraps(ctx, 20, 40, 280, 148, 211, 14);
  }

  function drawOffice(ctx, v) {
    officeFloorWear(ctx);
    wallDecor(ctx);
    bookshelf(ctx, 36, 17, 32, 5);
    filingCabinet(ctx, 72, 17);
    filingCabinet(ctx, 86, 17);
    plant(ctx, 104, 18, false);
    lamps.push(floorLamp(ctx, 182, 20));
    box(ctx, 200, 19, 14, 11);
    box(ctx, 204, 32, 11, 9);
    desk(ctx, L.titanDesk.x, L.titanDesk.y, true);
    desk(ctx, L.viperDesk.x, L.viperDesk.y, true);
    chairSeat(ctx, L.titanChair.x, L.titanChair.y);
    chairSeat(ctx, L.viperChair.x, L.viperChair.y);
    v.desks.forEach(function (d, i) { spareDesk(ctx, d[0], d[1], i); });
    plant(ctx, 20, 18, true);
    plant(ctx, 284, 18, true);
    plant(ctx, 290, 172, false);
    plant(ctx, 18, 60, false);
    plant(ctx, 18, 108, false);
    plant(ctx, 284, 104, false);
    bin(ctx, 102, 70);
  }

  /* ---------- bedroom ---------- */
  /* 32x48 bed, headboard + pillow at the top, blanket with a folded band. */
  function bed(ctx, x, y, blanket, fold) {
    PX.shadow(ctx, x + 1, y + 2, 33, 48, 0.4);
    edge(ctx, x, y, 32, 48);
    F(ctx, x, y, 32, 48, C.woodDark);
    F(ctx, x, y, 32, 5, C.wood3);
    F(ctx, x, y, 32, 1, C.wood1);
    F(ctx, x + 2, y + 5, 28, 41, C.paper);
    F(ctx, x + 2, y + 5, 28, 1, C.muted);
    /* pillow */
    F(ctx, x + 5, y + 7, 22, 8, C.paper);
    F(ctx, x + 5, y + 14, 22, 1, C.muted);
    F(ctx, x + 5, y + 7, 1, 8, C.muted);
    F(ctx, x + 26, y + 7, 1, 8, C.muted);
    /* blanket + folded top band */
    F(ctx, x + 2, y + 18, 28, 28, blanket);
    PX.speckle(ctx, x + 2, y + 22, 28, 24, fold, x + y, 0.06);
    F(ctx, x + 2, y + 18, 28, 4, fold);
    F(ctx, x + 2, y + 22, 28, 1, C.line);
    /* folded throw at the foot */
    F(ctx, x + 4, y + 37, 24, 6, fold);
    F(ctx, x + 4, y + 40, 24, 1, blanket);
    F(ctx, x + 4, y + 43, 24, 1, C.line);
    F(ctx, x + 2, y + 46, 28, 2, C.deskDark);
  }

  /* 14x12 nightstand with a warm lamp; returns the lamp centre for lighting. */
  function nightstand(ctx, x, y) {
    PX.shadow(ctx, x, y, 15, 13, 0.4);
    edge(ctx, x, y, 14, 12);
    F(ctx, x, y, 14, 12, C.deskEdge);
    F(ctx, x, y, 14, 4, C.deskTop);
    F(ctx, x + 1, y + 7, 12, 1, C.deskDark);
    F(ctx, x + 6, y + 9, 2, 1, C.warm);
    F(ctx, x + 5, y + 1, 4, 2, C.metal);         // lamp base
    F(ctx, x + 3, y - 5, 8, 5, C.lamp);          // shade
    F(ctx, x + 3, y - 1, 8, 1, C.warm);
    F(ctx, x + 4, y - 5, 6, 1, C.paper);
    return { x: x + 7, y: y - 2 };
  }

  var lamps = [];

  function drawBedroom(ctx) {
    bed(ctx, L.titanBed.x, L.titanBed.y, C.rug, C.rugEdge);
    bed(ctx, L.viperBed.x, L.viperBed.y, C.leafDark, C.leaf);
    lamps.push(nightstand(ctx, 17, 228));
    lamps.push(nightstand(ctx, 129, 228));
    plant(ctx, 18, 284, false);
    /* small framed picture on the partition cap */
    F(ctx, 28, 197, 12, 7, C.wallTrim);
    F(ctx, 29, 198, 10, 5, C.titan);
    F(ctx, 112, 197, 12, 7, C.wallTrim);
    F(ctx, 113, 198, 10, 5, C.viper);
  }

  /* ---------- lounge + corridor ---------- */
  /* 48x22 sofa facing up (backrest at the bottom). */
  function sofa(ctx, x, y) {
    PX.shadow(ctx, x + 1, y + 1, 49, 23, 0.4);
    edge(ctx, x, y + 2, 48, 20);
    F(ctx, x, y + 4, 48, 18, C.sofaDark);
    F(ctx, x + 4, y + 4, 40, 11, C.sofa);
    F(ctx, x + 4, y + 4, 40, 1, C.metalLite);
    F(ctx, x + 24, y + 5, 1, 10, C.sofaDark);       // cushion seam
    F(ctx, x, y + 2, 5, 18, C.sofa);                // arms
    F(ctx, x + 43, y + 2, 5, 18, C.sofa);
    F(ctx, x, y + 2, 5, 1, C.metalLite);
    F(ctx, x + 43, y + 2, 5, 1, C.metalLite);
    F(ctx, x + 5, y + 15, 38, 5, C.sofa);           // backrest
    F(ctx, x + 5, y + 20, 38, 1, C.line);
    F(ctx, x + 8, y + 6, 8, 6, C.rugEdge);          // throw pillow
  }

  /* Round table approximated by stepped rows, 18x14. */
  function roundTable(ctx, x, y) {
    PX.shadow(ctx, x + 2, y + 2, 16, 14, 0.35);
    F(ctx, x + 5, y - 1, 8, 1, C.outline);
    F(ctx, x + 1, y + 1, 1, 1, C.outline);
    F(ctx, x - 1, y + 3, 1, 4, C.outline);
    var rows = [[5, 8], [2, 14], [1, 16], [0, 18], [0, 18], [0, 18], [0, 18], [1, 16], [2, 14], [5, 8]];
    rows.forEach(function (r, i) { F(ctx, x + r[0], y + i, r[1], 1, C.deskTop); });
    F(ctx, x + 5, y, 8, 1, C.wood1);
    F(ctx, x + 2, y + 10, 14, 1, C.deskEdge);
    F(ctx, x + 5, y + 11, 8, 2, C.deskEdge);
    F(ctx, x + 8, y + 12, 2, 3, C.deskDark);
    F(ctx, x + 5, y + 3, 3, 3, C.paper);            // cup
    F(ctx, x + 11, y + 4, 4, 3, C.paper);           // note
  }

  function stool(ctx, x, y) {
    PX.shadow(ctx, x, y, 9, 9, 0.35);
    edge(ctx, x, y + 1, 8, 4);
    F(ctx, x + 1, y, 6, 1, C.chairSeat);
    F(ctx, x, y + 1, 8, 4, C.chairSeat);
    F(ctx, x + 1, y + 5, 6, 1, C.chairDark);
    F(ctx, x + 3, y + 6, 2, 3, C.chairBase);
  }

  function coffeeMachine(ctx, x, y) {
    PX.shadow(ctx, x, y, 13, 15, 0.4);
    edge(ctx, x, y, 12, 14);
    F(ctx, x, y, 12, 14, C.metalDark);
    F(ctx, x, y, 12, 1, C.metalLite);
    F(ctx, x + 2, y + 2, 4, 2, C.warm);
    F(ctx, x + 8, y + 2, 2, 2, C.warn);
    F(ctx, x + 3, y + 7, 6, 5, C.line);
    F(ctx, x + 5, y + 9, 3, 3, C.paper);
  }

  function waterCooler(ctx, x, y) {
    PX.shadow(ctx, x, y, 11, 21, 0.4);
    edge(ctx, x, y + 7, 10, 13);
    F(ctx, x + 2, y, 6, 7, C.screenOn);
    F(ctx, x + 3, y + 1, 2, 4, C.paper);
    F(ctx, x, y + 7, 10, 13, C.metalLite);
    F(ctx, x, y + 7, 10, 1, C.paper);
    F(ctx, x + 2, y + 11, 2, 2, C.titan);
    F(ctx, x + 6, y + 11, 2, 2, C.warn);
    F(ctx, x, y + 19, 10, 1, C.metal);
  }

  /* Square side/coffee table, w x h, with an optional item on top. */
  function sideTable(ctx, x, y, w, h) {
    PX.shadow(ctx, x + 1, y + 1, w + 1, h + 2, 0.35);
    edge(ctx, x, y, w, h);
    F(ctx, x, y, w, h, C.deskTop);
    F(ctx, x, y, w, 1, C.wood1);
    F(ctx, x, y + h - 2, w, 2, C.deskEdge);
    F(ctx, x + 1, y + h, 2, 1, C.deskDark);
    F(ctx, x + w - 3, y + h, 2, 1, C.deskDark);
  }

  /* Counter beside the coffee machine with a row of cups. */
  function cupCounter(ctx, x, y) {
    sideTable(ctx, x, y, 22, 10);
    mug(ctx, x + 2, y + 2, C.paper);
    mug(ctx, x + 8, y + 2, C.warm);
    mug(ctx, x + 14, y + 3, C.paper);
    F(ctx, x + 19, y + 2, 2, 5, C.metalLite);       // stacked paper cups
  }

  function rug(ctx, x, y, w, h, seed) {
    F(ctx, x, y, w, h, C.rugEdge);
    F(ctx, x + 2, y + 2, w - 4, h - 4, C.rug);
    PX.speckle(ctx, x + 2, y + 2, w - 4, h - 4, C.rugEdge, seed, 0.1);
  }

  function drawLounge(ctx) {
    PX.speckle(ctx, 160, 208, 144, 96, C.scuff, 151, 0.015);
    scraps(ctx, 164, 224, 132, 72, 307, 10);
    rug(ctx, 196, 238, 28, 16, 77);                 // small lounge rug
    bookshelf(ctx, 182, 209, 32, 9);
    sofa(ctx, 184, 272);
    sofa(ctx, 236, 272);
    sideTable(ctx, 166, 268, 12, 10);
    mug(ctx, 169, 270, C.warm);
    roundTable(ctx, 240, 240);
    stool(ctx, 228, 244);
    stool(ctx, 262, 244);
    cupCounter(ctx, 246, 210);
    coffeeMachine(ctx, 270, 209);
    waterCooler(ctx, 166, 210);
    plant(ctx, 288, 282, true);
    plant(ctx, 164, 286, false);
  }

  function locker(ctx, x, y) {
    PX.shadow(ctx, x, y, 11, 31, 0.4);
    edge(ctx, x, y, 10, 30);
    F(ctx, x, y, 10, 30, C.metal);
    F(ctx, x, y, 10, 1, C.metalLite);
    F(ctx, x, y, 1, 30, C.metalLite);
    for (var i = 0; i < 3; i++) { F(ctx, x + 2, y + 3 + i * 2, 6, 1, C.metalDark); }
    F(ctx, x + 7, y + 14, 1, 4, C.ink);
    F(ctx, x, y + 29, 10, 1, C.metalDark);
  }

  function vending(ctx, x, y) {
    PX.shadow(ctx, x, y, 25, 33, 0.45);
    edge(ctx, x, y, 24, 32);
    F(ctx, x, y, 24, 32, C.chairDark);
    F(ctx, x, y, 24, 1, C.chairSeat);
    F(ctx, x + 2, y + 3, 14, 22, C.screenOff);
    for (var r = 0; r < 4; r++) {
      F(ctx, x + 2, y + 8 + r * 5, 14, 1, C.metalDark);
      PX.speckle(ctx, x + 3, y + 5 + r * 5, 12, 3, [C.lamp, C.leaf, C.titan, C.warn][r], x + r, 0.4);
    }
    F(ctx, x + 18, y + 4, 4, 6, C.metalLite);       // keypad
    F(ctx, x + 18, y + 12, 4, 2, C.screenOn);
    F(ctx, x + 3, y + 27, 12, 3, C.line);           // pickup slot
  }

  function sideChair(ctx, x, y) {
    PX.shadow(ctx, x, y, 11, 11, 0.35);
    edge(ctx, x, y, 10, 10);
    F(ctx, x, y, 10, 10, C.chairSeat);
    F(ctx, x + 7, y, 3, 10, C.chairDark);           // back against the right wall
    F(ctx, x, y + 9, 7, 1, C.chairDark);
  }

  /* Break corner: rug, small table, four stools around it. */
  function breakCorner(ctx, x, y) {
    rug(ctx, x, y, 64, 46, 171);
    sideTable(ctx, x + 24, y + 17, 16, 11);
    mug(ctx, x + 27, y + 19, C.paper);
    F(ctx, x + 33, y + 20, 4, 3, C.paper);          // note
    stool(ctx, x + 28, y + 5);                      // top
    stool(ctx, x + 28, y + 32);                     // bottom
    stool(ctx, x + 13, y + 18);                     // left
    stool(ctx, x + 43, y + 18);                     // right
  }

  function drawCorridor(ctx) {
    PX.speckle(ctx, 304, 16, 160, 288, C.scuff, 181, 0.01);
    scraps(ctx, 324, 60, 120, 230, 401, 8);
    breakCorner(ctx, 346, 222);
    plant(ctx, 326, 18, true);
    for (var i = 0; i < 5; i++) { locker(ctx, 352 + i * 11, 18); }
    plant(ctx, 446, 56, false);
    plant(ctx, 326, 282, false);
    bin(ctx, 326, 140);
    vending(ctx, 416, 18);
    sideChair(ctx, 450, 96);
    sideChair(ctx, 450, 110);
    sideChair(ctx, 450, 124);
    plant(ctx, 450, 150, false);
    bin(ctx, 452, 196);
    plant(ctx, 448, 280, true);
    plant(ctx, 322, 182, false);
  }

  /* ---------- lighting ---------- */
  /* Stepped (non-gradient) warm pool: three concentric integer rects. */
  function lampPool(ctx, cx, cy, k) {
    var rings = [[22, 0.05], [14, 0.06], [7, 0.08]];
    rings.forEach(function (r) {
      var a = Math.min(0.3, r[1] * k).toFixed(3);
      F(ctx, cx - r[0], cy - r[0], r[0] * 2, r[0] * 2, 'rgba(255,184,113,' + a + ')');
    });
  }

  function drawLighting(ctx, v) {
    F(ctx, 0, 0, PX.W, PX.H, 'rgba(8,8,20,' + v.tint + ')');
    lamps.forEach(function (p) { lampPool(ctx, p.x, p.y + 4, v.lamp); });
    lampPool(ctx, 276, 216, v.lamp * 0.6);           // coffee machine indicator
    if (v.tint > 0.2) {                              // night: vending machine spill
      F(ctx, 410, 50, 36, 14, 'rgba(127,211,232,0.06)');
    }
  }

  /* ---------- overlay ---------- */
  function drawOverlay(ctx) {
    deskFront(ctx, L.titanDesk.x, L.titanDesk.y);
    deskFront(ctx, L.viperDesk.x, L.viperDesk.y);
    chairBack(ctx, L.titanChair.x, L.titanChair.y);
    chairBack(ctx, L.viperChair.x, L.viperChair.y);
  }

  function pt(x, y) { return { x: x, y: y }; }

  function layoutData() {
    var tb = L.titanBed, vb = L.viperBed;
    var anchors = {
      titan: { desk: pt(L.titanChair.x, L.titanChair.y), bed: pt(tb.x + 16, tb.y + 11) },
      viper: { desk: pt(L.viperChair.x, L.viperChair.y), bed: pt(vb.x + 16, vb.y + 11) }
    };
    var tags = {
      titan: { x: L.titanChair.x, y: L.titanDesk.y - 12,
               desk: pt(L.titanChair.x, L.titanDesk.y - 12), bed: pt(tb.x + 16, tb.y - 6) },
      viper: { x: L.viperChair.x, y: L.viperDesk.y - 12,
               desk: pt(L.viperChair.x, L.viperDesk.y - 12), bed: pt(vb.x + 16, vb.y - 6) }
    };
    var bounds = {
      deskTitan: [L.titanDesk.x - 4, L.titanDesk.y - 8, L.deskW + 8, L.titanChair.y - L.titanDesk.y + 10],
      deskViper: [L.viperDesk.x - 4, L.viperDesk.y - 8, L.deskW + 8, L.viperChair.y - L.viperDesk.y + 10],
      bedTitan: [tb.x - 4, tb.y - 4, 40, 56],
      bedViper: [vb.x - 4, vb.y - 4, 40, 56]
    };
    return { anchors: anchors, tags: tags, bounds: bounds };
  }

  /* Seat points for the empty desks: same chair-foot convention as the real anchors
     (desk top-left + (deskW/2, 42)). */
  function spareData(v) {
    var spares = v.desks.map(function (d, i) {
      return { id: 'spare' + (i + 1), x: d[0] + (L.deskW >> 1), y: d[1] + 42 };
    });
    var desks = [
      { id: 'titan', x: L.titanDesk.x, y: L.titanDesk.y, w: L.deskW, h: 26 },
      { id: 'viper', x: L.viperDesk.x, y: L.viperDesk.y, w: L.deskW, h: 26 }
    ].concat(v.desks.map(function (d, i) {
      return { id: 'spare' + (i + 1), x: d[0], y: d[1], w: L.deskW, h: 26 };
    }));
    return { spares: spares, desks: desks };
  }

  function build(variant) {
    var key = VARIANTS[variant] ? variant : 'kantor';
    var v = VARIANTS[key];
    var bg = PX.canvas(PX.W, PX.H);
    var ov = PX.canvas(PX.W, PX.H);
    lamps.length = 0;
    drawFloors(bg.ctx);
    drawWalls(bg.ctx);
    drawOffice(bg.ctx, v);
    drawBedroom(bg.ctx);
    drawLounge(bg.ctx);
    drawCorridor(bg.ctx);
    drawLighting(bg.ctx, v);
    drawOverlay(ov.ctx);
    var d = layoutData();
    var s = spareData(v);
    return { bg: bg.el, overlay: ov.el, anchors: d.anchors, tags: d.tags, bounds: d.bounds,
             spares: s.spares, desks: s.desks };
  }

  window.World = { build: build, VARIANTS: Object.keys(VARIANTS) };
}());
