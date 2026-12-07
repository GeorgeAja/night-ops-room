/* NIGHT OPS ROOM — room composition. Exposes window.Scene only.
   Depends on window.ISO (iso.js) at call time. */
(function () {
  'use strict';

  var P = {
    floor: '#191922', floorSeam: '#14141C', wallBack: '#1B1B26', wallLeft: '#16161F',
    wallCap: '#2A2A38', base: '#101016', sky1: '#05060F', sky2: '#1A1E3D', sky3: '#2E2A4A',
    frame: '#2C2C3A', sill: '#3A3A4A', star: '#E8E8FF', clockRim: '#3A3A48', clockFace: '#23232E',
    clockHand: '#B9B9C6', wood: '#4A3A30', woodDark: '#3A2D25', metal: '#3C3C4A', metalDark: '#26262F',
    screenOff: '#0E0E14', screenOn: '#9FB4FF', fabric: '#2A2A36', sheet: '#C9C6D6', pillow: '#E4E1EE',
    lamp: '#FFB871', rug: '#24203A', rugEdge: '#332D50', leaf: '#3F7A4A', leafDark: '#2C5A36',
    pot: '#7A4F3A', book: ['#8B7BFF', '#A8E85C', '#FFB871', '#FF6B6B', '#6CC3E8', '#ECECF2']
  };
  var SIDES = { titan: 0, viper: 230 };          // x offset of the mirrored zone
  var ACCENT = { titan: '#8B7BFF', viper: '#A8E85C' };

  function iso(x, y, z) { return window.ISO.iso(x, y, z); }
  function el(t, a, c) { return window.ISO.el(t, a, c); }
  function face(a, b, c, d, fill, attrs) { return window.ISO.quad3(a, b, c, d, fill, attrs); }
  function shade(hex, amt) { return window.ISO.shade(hex, amt); }
  function box(x, y, z, w, d, h, col) { return window.ISO.cuboid(x, y, z, w, d, h, col); }

  /** Depth-sorted object group; depth = world x + y of the object's footprint centre. */
  function addGroup(ctx, depth, cls, kids) {
    var g = el('g', { 'class': cls || null, 'data-depth': Math.round(depth) }, kids);
    ctx.groups.push(g);
    return g;
  }
  function sortGroups(ctx) {
    ctx.groups.sort(function (a, b) { return a.getAttribute('data-depth') - b.getAttribute('data-depth'); })
      .forEach(function (g) { ctx.objects.appendChild(g); });
  }
  /** SVG matrix mapping wall-local 2D (u right, v down) onto a wall plane at origin o. */
  function wallMatrix(plane, o) {
    var S = window.ISO.S, p = iso(o[0], o[1], o[2]);
    var a = 0.866 * S, b = plane === 'back' ? 0.5 * S : -0.5 * S;
    return 'matrix(' + [a, b, 0, S, p[0], p[1]].map(function (n) { return n.toFixed(3); }).join(',') + ')';
  }

  function buildDefs(ctx) {
    var sky = el('linearGradient', { id: 'nightSky', x1: 0, y1: 0, x2: 0, y2: 1 }, [
      el('stop', { offset: '0', 'stop-color': P.sky1 }), el('stop', { offset: '.7', 'stop-color': P.sky2 }),
      el('stop', { offset: '1', 'stop-color': P.sky3 })]);
    var lamp = el('radialGradient', { id: 'lampGlow' }, [
      el('stop', { offset: '0', 'stop-color': P.lamp, 'stop-opacity': '.45' }),
      el('stop', { offset: '1', 'stop-color': P.lamp, 'stop-opacity': '0' })]);
    var glow = el('radialGradient', { id: 'screenGlow' }, [
      el('stop', { offset: '0', 'stop-color': P.screenOn, 'stop-opacity': '.35' }),
      el('stop', { offset: '1', 'stop-color': P.screenOn, 'stop-opacity': '0' })]);
    ctx.defs.appendChild(sky); ctx.defs.appendChild(lamp); ctx.defs.appendChild(glow);
  }

  function buildFloor(ctx) {
    ctx.bg.appendChild(face([0, 0, 0], [520, 0, 0], [520, 340, 0], [0, 340, 0], P.floor, { 'class': 'floor' }));
    for (var x = 40; x < 520; x += 40) {
      ctx.bg.appendChild(face([x, 0, 0], [x + 1.2, 0, 0], [x + 1.2, 340, 0], [x, 340, 0], P.floorSeam));
    }
  }

  function buildWalls(ctx) {
    var back = box(-10, -10, 0, 530, 10, 170, { left: P.wallBack, top: P.wallCap, right: P.wallCap });
    var left = box(-10, 0, 0, 10, 340, 170, { left: P.wallCap, top: P.wallCap, right: P.wallLeft });
    back.concat(left).forEach(function (f) { ctx.bg.appendChild(f); });
    ctx.bg.appendChild(face([0, 0, 0], [520, 0, 0], [520, 0, 7], [0, 0, 7], P.base));
    ctx.bg.appendChild(face([0, 0, 0], [0, 340, 0], [0, 340, 7], [0, 0, 7], shade(P.base, -0.2)));
  }

  function buildWindow(ctx) {
    var x0 = 175, x1 = 345, z0 = 60, z1 = 135, W = x1 - x0, H = z1 - z0;
    ctx.bg.appendChild(face([x0 - 5, 0, z0 - 5], [x1 + 5, 0, z0 - 5], [x1 + 5, 0, z1 + 5], [x0 - 5, 0, z1 + 5], P.frame));
    var sky = face([x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1], 'url(#nightSky)', { 'class': 'window-sky' });
    ctx.bg.appendChild(sky);
    var local = el('g', { transform: wallMatrix('back', [x0, 0, z1]) });
    ctx.defs.appendChild(el('clipPath', { id: 'windowClip' }, el('rect', { x: 0, y: 0, width: W, height: H })));
    var stars = [[14, 10], [38, 22], [61, 7], [92, 16], [120, 9], [148, 25], [27, 40], [104, 34], [158, 48], [73, 30]];
    stars.forEach(function (s, i) {
      local.appendChild(el('circle', { cx: s[0], cy: s[1], r: i % 3 ? 0.7 : 1.1, fill: P.star, 'class': 'star' }));
    });
    local.appendChild(el('circle', { cx: 136, cy: 18, r: 7, fill: '#F3EFD8', opacity: '.9' }));
    local.appendChild(el('circle', { cx: 139, cy: 16, r: 6, fill: P.sky1 }));
    var rain = el('g', { id: 'rain', 'class': 'rain', 'clip-path': 'url(#windowClip)', 'aria-hidden': 'true' });
    for (var i = 0; i < 40; i++) {
      var rx = (i * 37) % (W + 20) - 10, ry = (i * 23) % H;
      rain.appendChild(el('line', { x1: rx, y1: ry - 8, x2: rx - 3, y2: ry, 'class': 'drop',
        style: 'animation-delay:-' + ((i * 0.137) % 1).toFixed(2) + 's' }));
    }
    local.appendChild(rain);
    local.appendChild(el('rect', { x: W / 2 - 1.5, y: 0, width: 3, height: H, fill: P.frame }));
    ctx.bg.appendChild(local);
    box(x0 - 8, 0, z0 - 9, W + 16, 9, 4, P.sill).forEach(function (f) { ctx.bg.appendChild(f); });
    return { sky: sky, rain: rain };
  }

  /** Wall clock on x = 0. Hands rotate around local (0,0): set transform="rotate(deg)". */
  function buildClock(ctx) {
    var g = el('g', { 'class': 'wall-clock', transform: wallMatrix('left', [0, 115, 125]) });
    g.appendChild(el('circle', { r: 21, fill: P.clockRim }));
    g.appendChild(el('circle', { r: 18, fill: P.clockFace }));
    for (var i = 0; i < 12; i++) {
      g.appendChild(el('rect', { x: -0.6, y: -17, width: 1.2, height: i % 3 ? 2 : 3.5, fill: P.clockHand,
        transform: 'rotate(' + i * 30 + ')' }));
    }
    var hour = el('rect', { x: -1.3, y: -10, width: 2.6, height: 11, rx: 1, fill: P.clockHand, 'class': 'clock-hour' });
    var minute = el('rect', { x: -0.8, y: -15, width: 1.6, height: 16, rx: 0.8, fill: P.clockHand, 'class': 'clock-minute' });
    g.appendChild(hour); g.appendChild(minute);
    g.appendChild(el('circle', { r: 1.8, fill: '#FF6B6B' }));
    ctx.bg.appendChild(g);
    return { hour: hour, minute: minute };
  }

  function pushAll(g, faces) { faces.forEach(function (f) { g.appendChild(f); }); }

  /** Desk: slab top at z 42..46, four legs, drawer pedestal, keyboard, mouse, mug. */
  function buildDesk(ctx, side) {
    var dx = SIDES[side], x0 = 70 + dx, g = addGroup(ctx, 245 + dx, 'desk desk-' + side);
    [[x0 + 4, 59], [x0 + 162, 59], [x0 + 4, 117]].forEach(function (p) {
      pushAll(g, box(p[0], p[1], 0, 4, 4, 42, P.woodDark));
    });
    var pedX = side === 'titan' ? x0 + 128 : x0 + 2;
    pushAll(g, box(pedX, 58, 0, 40, 64, 42, P.woodDark));
    [8, 22].forEach(function (z) {
      g.appendChild(face([pedX + 4, 122.1, z], [pedX + 36, 122.1, z], [pedX + 36, 122.1, z + 10],
        [pedX + 4, 122.1, z + 10], shade(P.woodDark, 0.18)));
    });
    pushAll(g, box(x0, 55, 42, 170, 70, 4, P.wood));
    pushAll(g, box(x0 + 55, 96, 46, 52, 15, 1.5, P.metalDark));
    pushAll(g, box(x0 + 118, 100, 46, 8, 11, 1.5, P.metal));
    var mugX = side === 'titan' ? x0 + 18 : x0 + 146;
    pushAll(g, box(mugX, 92, 46, 8, 8, 9, shade(ACCENT[side], -0.25)));
    return g;
  }

  /** Monitor on a stand; screen on the +y face. Glow group toggled by CSS when the agent sits. */
  function buildMonitor(ctx, side) {
    var dx = SIDES[side], x0 = 115 + dx, g = addGroup(ctx, 246 + dx, 'monitor monitor-' + side);
    pushAll(g, box(x0 + 25, 60, 46, 30, 16, 1.5, P.metal));
    pushAll(g, box(x0 + 37, 63, 47.5, 6, 4, 14, P.metalDark));
    pushAll(g, box(x0, 66, 58, 80, 4, 46, { left: P.metalDark, top: P.metal, right: P.metal }));
    var y = 70.15;
    g.appendChild(face([x0 + 3, y, 61], [x0 + 77, y, 61], [x0 + 77, y, 101], [x0 + 3, y, 101], P.screenOff,
      { 'class': 'screen-off' }));
    var glow = el('g', { 'class': 'monitor-glow', 'data-agent': side });
    var c = iso(x0 + 40, 95, 46);
    glow.appendChild(el('ellipse', { cx: c[0], cy: c[1], rx: 95, ry: 48, fill: 'url(#screenGlow)' }));
    glow.appendChild(face([x0 + 3, y, 61], [x0 + 77, y, 61], [x0 + 77, y, 101], [x0 + 3, y, 101], '#1B2140'));
    [[6, 50, 0], [6, 34, 1], [12, 44, 0], [12, 26, 2], [6, 58, 0], [12, 38, 1], [6, 20, 2]].forEach(function (r, i) {
      var z = 96 - i * 5, a = x0 + 3 + r[0], col = [ACCENT[side], '#ECECF2', P.lamp][r[2]];
      glow.appendChild(face([a, y + 0.05, z], [a + r[1], y + 0.05, z], [a + r[1], y + 0.05, z + 2],
        [a, y + 0.05, z + 2], col, { 'class': 'code-line', opacity: '.85' }));
    });
    g.appendChild(glow);
    ctx.glow[side] = glow;
    return g;
  }

  /** Office chair at (150 + dx, 165): seat top z 26. Backrest is a separate, nearer group
      so a seated figure (depth ~320) paints between seat and backrest. */
  function buildChair(ctx, side) {
    var cx = 150 + SIDES[side], cy = 148;
    var seat = addGroup(ctx, cx + cy, 'chair chair-' + side);
    pushAll(seat, box(cx - 16, cy - 3, 0, 32, 6, 3, P.metalDark));
    pushAll(seat, box(cx - 3, cy - 16, 0, 6, 32, 3, P.metalDark));
    pushAll(seat, box(cx - 2.5, cy - 2.5, 3, 5, 5, 18, P.metal));
    pushAll(seat, box(cx - 18, cy - 16, 21, 36, 32, 5, P.fabric));
    var back = addGroup(ctx, cx + cy + 24, 'chair-back chair-back-' + side);
    pushAll(back, box(cx - 2, cy + 16, 22, 4, 4, 12, P.metal));
    pushAll(back, box(cx - 17, cy + 17, 32, 34, 5, 22, shade(P.fabric, -0.1)));
    pushAll(back, box(cx - 17, cy + 17, 54, 34, 5, 2, ACCENT[side]));
    return seat;
  }

  var BED_X = { titan: 45, viper: 320 };

  /** Bed x0..x0+160, y 225..320, mattress top z 22. Headboard on the y = 320 (front) side is
      its own nearer group so a sleeping figure (depth ~ x0+80+300) paints under it. */
  function buildBed(ctx, side) {
    var x0 = BED_X[side], blanket = shade(ACCENT[side], -0.62);
    var g = addGroup(ctx, x0 + 80 + 272, 'bed bed-' + side);
    pushAll(g, box(x0, 225, 0, 160, 89, 14, P.woodDark));
    pushAll(g, box(x0 + 3, 227, 14, 154, 86, 8, P.sheet));
    pushAll(g, box(x0 + 52, 294, 22, 56, 16, 6, P.pillow));
    pushAll(g, box(x0 + 1, 226, 21, 158, 64, 5, blanket));
    pushAll(g, box(x0 + 1, 282, 21.5, 158, 9, 5.5, shade(P.sheet, -0.05)));
    for (var i = 1; i < 4; i++) {
      var sx = x0 + i * 40;
      g.appendChild(face([sx, 226, 26.05], [sx + 1.5, 226, 26.05], [sx + 1.5, 282, 26.05], [sx, 282, 26.05],
        shade(blanket, 0.12)));
    }
    var head = addGroup(ctx, x0 + 80 + 317 + 10, 'bed-head bed-head-' + side);
    pushAll(head, box(x0, 314, 0, 160, 6, 30, P.wood));
    pushAll(head, box(x0, 314, 30, 160, 6, 2, shade(P.wood, 0.15)));
    return g;
  }

  /** Nightstand beside the bed head, with a warm lamp on top. */
  function buildNightstand(ctx, side) {
    var x0 = side === 'titan' ? 215 : 278, y0 = 280, w = 32, d = 32, h = 30;
    var g = addGroup(ctx, x0 + w / 2 + y0 + d / 2, 'nightstand nightstand-' + side);
    pushAll(g, box(x0, y0, 0, w, d, h, P.wood));
    [6, 17].forEach(function (z) {
      g.appendChild(face([x0 + 4, y0 + d + 0.1, z], [x0 + w - 4, y0 + d + 0.1, z],
        [x0 + w - 4, y0 + d + 0.1, z + 8], [x0 + 4, y0 + d + 0.1, z + 8], shade(P.wood, 0.1)));
      g.appendChild(face([x0 + w / 2 - 2, y0 + d + 0.2, z + 3.5], [x0 + w / 2 + 2, y0 + d + 0.2, z + 3.5],
        [x0 + w / 2 + 2, y0 + d + 0.2, z + 4.5], [x0 + w / 2 - 2, y0 + d + 0.2, z + 4.5], P.metal));
    });
    buildLamp(g, x0 + w / 2, y0 + d / 2, h);
    return g;
  }

  /** Warm table lamp centred at (cx, cy) standing on surface z. */
  function buildLamp(g, cx, cy, z) {
    var c = iso(cx, cy, z + 22);
    g.appendChild(el('ellipse', { cx: c[0], cy: c[1] + 6, rx: 70, ry: 44, fill: 'url(#lampGlow)',
      'class': 'lamp-glow' }));
    pushAll(g, box(cx - 6, cy - 6, z, 12, 12, 2, P.metalDark));
    pushAll(g, box(cx - 1, cy - 1, z + 2, 2, 2, 14, P.metal));
    pushAll(g, box(cx - 8, cy - 8, z + 15, 16, 16, 12,
      { top: '#FFE2B8', left: shade(P.lamp, -0.08), right: P.lamp }));
    return g;
  }

  /** Flat rugs under each work zone (floor layer, always beneath objects). */
  function buildRug(ctx) {
    Object.keys(SIDES).forEach(function (side) {
      var x0 = 80 + SIDES[side], x1 = x0 + 150, y0 = 132, y1 = 212;
      ctx.bg.appendChild(face([x0, y0, 0.2], [x1, y0, 0.2], [x1, y1, 0.2], [x0, y1, 0.2], P.rugEdge, { 'class': 'rug' }));
      ctx.bg.appendChild(face([x0 + 6, y0 + 6, 0.3], [x1 - 6, y0 + 6, 0.3], [x1 - 6, y1 - 6, 0.3],
        [x0 + 6, y1 - 6, 0.3], P.rug));
      ctx.bg.appendChild(face([x0 + 14, y0 + 14, 0.4], [x1 - 14, y0 + 14, 0.4], [x1 - 14, y0 + 16, 0.4],
        [x0 + 14, y0 + 16, 0.4], shade(ACCENT[side], -0.55)));
    });
  }

  /** Wall shelf on the back wall right of the window, two planks with books. */
  function buildShelf(ctx) {
    var x0 = 362, w = 112;
    [86, 116].forEach(function (z, row) {
      pushAll(ctx.bg, box(x0, 0, z, w, 16, 3, P.wood));
      [6, w - 10].forEach(function (bx) { pushAll(ctx.bg, box(x0 + bx, 0, z - 8, 4, 12, 8, P.woodDark)); });
      var bx = x0 + 4 + row * 10, k = 0;
      while (bx < x0 + w - 26 + row * 6) {
        var bw = 4 + (k % 3), bh = 12 + ((k * 7) % 9);
        pushAll(ctx.bg, box(bx, 2, z + 3, bw, 12, bh, P.book[(k + row * 2) % P.book.length]));
        bx += bw + 1; k++;
      }
    });
    pushAll(ctx.bg, box(x0 + w - 18, 3, 119, 12, 10, 7, P.pot));
  }

  /** Potted plant at (495, 300). */
  function buildPlant(ctx) {
    var cx = 495, cy = 300, g = addGroup(ctx, cx + cy, 'plant');
    pushAll(g, box(cx - 11, cy - 11, 0, 22, 22, 20, P.pot));
    g.appendChild(face([cx - 9, cy - 9, 20.1], [cx + 9, cy - 9, 20.1], [cx + 9, cy + 9, 20.1],
      [cx - 9, cy + 9, 20.1], '#2A1D16'));
    var leaves = [[-14, -4, 52], [12, -8, 58], [-4, 14, 48], [8, 10, 64], [-10, -14, 60], [0, 0, 72], [16, 4, 46]];
    leaves.forEach(function (l, i) {
      var col = i % 2 ? P.leaf : P.leafDark;
      g.appendChild(face([cx, cy, 18], [cx + l[0] * 0.6 + 4, cy + l[1] * 0.6, l[2] * 0.6],
        [cx + l[0], cy + l[1], l[2]], [cx + l[0] * 0.6 - 4, cy + l[1] * 0.6, l[2] * 0.7], col));
    });
    return g;
  }

  /** Screen-space anchors (SVG units) + depth hints for agents.js / app.js. */
  function computeAnchors() {
    var out = {};
    Object.keys(SIDES).forEach(function (side) {
      var dx = SIDES[side], bx = BED_X[side] + 80;
      var d = iso(150 + dx, 148, 0), b = iso(bx, 300, -8);
      out[side] = {
        desk: { x: Math.round(d[0]), y: Math.round(d[1]), depth: 150 + dx + 158 },
        bed: { x: Math.round(b[0]), y: Math.round(b[1]), depth: bx + 300 + 20 }
      };
    });
    return out;
  }

  function build(svgRoot) {
    while (svgRoot.firstChild) { svgRoot.removeChild(svgRoot.firstChild); }
    svgRoot.setAttribute('viewBox', '0 0 1340 830');
    var ctx = { svg: svgRoot, defs: el('defs'), bg: el('g', { 'class': 'scene-bg' }),
      objects: el('g', { 'class': 'scene-objects' }), groups: [], glow: {} };
    svgRoot.appendChild(ctx.defs); svgRoot.appendChild(ctx.bg); svgRoot.appendChild(ctx.objects);
    buildDefs(ctx); buildFloor(ctx); buildWalls(ctx);
    var win = buildWindow(ctx), clock = buildClock(ctx);
    buildRug(ctx); buildShelf(ctx); buildPlant(ctx);
    Object.keys(SIDES).forEach(function (side) {
      buildDesk(ctx, side); buildMonitor(ctx, side); buildChair(ctx, side);
      buildBed(ctx, side); buildNightstand(ctx, side);
    });
    sortGroups(ctx);
    return { anchors: computeAnchors(),
      nodes: { rain: win.rain, clockHour: clock.hour, clockMinute: clock.minute,
        glowTitan: ctx.glow.titan, glowViper: ctx.glow.viper, windowSky: win.sky, objects: ctx.objects } };
  }

  window.Scene = { build: build };
}());
