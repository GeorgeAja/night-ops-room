/* NIGHT OPS ROOM — app-pixel.js
 * Canvas driver for the top-down pixel room: integer-scaled stage, render loop, agent poses and
 * walks, hit testing, DOM zone tags, control bar (Tambah Agent / Layout / Settings), detail
 * drawer and connection pill. Panel / status / focus-trap logic is ported from assets/app.js.
 * Requires PX, World, Sprites, Presence. Exposes only window.App.
 */
(function () {
  'use strict';

  var W = 480, H = 320;
  var WALK_MS = 1200, FRAME_MS = 150, POLL_MS = 15000, FETCH_MS = 4000, LOG_MAX = 8;
  var LAYOUTS = ['kantor', 'terbuka', 'malam'];
  var SETTINGS_KEY = 'nightops.settings', AGENTS_KEY = 'nightops.agents';
  var BASE_IDS = ['titan', 'viper'];
  var COLORS = ['#8B7BFF', '#A8E85C', '#7FD3E8', '#FFB871', '#FF6B6B'];
  var MODE_WORD = { online: 'bekerja', offline: 'tidur', unknown: 'tidak diketahui' };
  var MODE_TITLE = { online: 'Bekerja', offline: 'Tidur', unknown: 'Tidak diketahui' };

  var LOOK = {
    titan: { accent: '#8B7BFF', name: 'Titan' },
    viper: { accent: '#A8E85C', name: 'Viper' }
  };
  var ids = BASE_IDS.slice();   // roster / render order
  var extras = {};              // id -> { id, name, port, accent, override, slot }
  var extraApi = {};            // id -> { mode, data } from /api/presence?extra=
  var extraSig = {};            // id -> last emitted signature
  var settings = { labels: true, clock: true, light: true, anim: true, layout: 'kantor' };

  var world = null;             // World.build() result
  var ctx = null;               // 2d context of #stage
  var scale = 1;                // current integer CSS scale
  var figs = {};                // id -> { pos:'desk'|'bed', mode, timer, walk, sprites }
  var latest = {};              // id -> last state handed to onAgent
  var tagEls = {};              // id -> { el, dot, key }
  var openId = null, opener = null, lastPt = null;
  var clockFmt = null, nowParts = { hour: 0, minute: 0, second: 0 };
  var extraTimer = null, extraInFlight = false, minHeightSet = false;

  function $(id) { return document.getElementById(id); }
  function setText(id, text) { var n = $(id); if (n) { n.textContent = text; } }
  function now() { return window.performance && performance.now ? performance.now() : Date.now(); }

  /* ---------- storage (guarded: file:// or privacy modes may throw) ---------- */

  function load(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }
  function save(key, value) {
    try {
      if (value === null) { window.localStorage.removeItem(key); }
      else { window.localStorage.setItem(key, value); }
    } catch (e) { /* storage unavailable: in-memory only */ }
  }
  function readJson(key, fallback) {
    try { var v = JSON.parse(load(key) || 'null'); return v === null ? fallback : v; }
    catch (e) { return fallback; }
  }

  function loadSettings() {
    var s = readJson(SETTINGS_KEY, null);
    if (!s || typeof s !== 'object') { return; }
    ['labels', 'clock', 'light', 'anim'].forEach(function (k) {
      if (typeof s[k] === 'boolean') { settings[k] = s[k]; }
    });
    if (LAYOUTS.indexOf(s.layout) >= 0) { settings.layout = s.layout; }
  }
  function saveSettings() { save(SETTINGS_KEY, JSON.stringify(settings)); }

  function reducedMotion() {
    var mq = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    return !!(mq && mq.matches);
  }
  function animOn() { return settings.anim && !reducedMotion(); }

  /* ---------- world + anchors ---------- */

  /** Spare desks from World.build().spares: {x,y} | [x,y] | {desk:{x,y}, bed?, tag?}. */
  function normSpare(s) {
    var d = s && (s.desk || s), p = Array.isArray(d) ? { x: d[0], y: d[1] } : d;
    if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') { return null; }
    var b = s.bed && typeof s.bed.x === 'number' ? { x: Math.round(s.bed.x), y: Math.round(s.bed.y) } : null;
    var t = s.tag && typeof s.tag.x === 'number' ? { x: Math.round(s.tag.x), y: Math.round(s.tag.y) } : null;
    return { desk: { x: Math.round(p.x), y: Math.round(p.y) }, bed: b, tag: t };
  }
  function spareList() {
    var raw = world && Array.isArray(world.spares) ? world.spares : [];
    return raw.map(normSpare).filter(Boolean);
  }
  function extraIds() { return ids.filter(function (id) { return !!extras[id]; }); }
  /** Only user-added agents are polled through ?extra=; adopted ones come from Presence. */
  function liveExtras() { return extraIds().filter(function (id) { return !extras[id].adopted; }); }

  /** Extras take spare desks in insertion order; keep the old slot if a layout has fewer. */
  function assignSlots() {
    var spares = spareList(), used = 0;
    extraIds().forEach(function (id) {
      var e = extras[id];
      if (spares[used]) { e.slot = spares[used]; used++; }
    });
  }

  function buildWorld() {
    world = window.World.build(settings.layout);
    assignSlots();
  }

  function anchorOf(id, pos) {
    var a = world && world.anchors && world.anchors[id];
    if (a) { return pos === 'bed' ? a.bed : a.desk; }
    var s = extras[id] && extras[id].slot;
    if (!s) { return null; }
    return pos === 'bed' ? (s.bed || s.desk) : s.desk;   // no bed: dozes at the desk
  }

  function tagPoint(id, pos) {
    var t = world && world.tags && world.tags[id];
    if (t) { return t[pos] && typeof t[pos].x === 'number' ? t[pos] : t; }
    var s = extras[id] && extras[id].slot, p = anchorOf(id, pos);
    if (!s || !p) { return null; }
    if (pos === 'desk' && s.tag) { return s.tag; }
    return { x: p.x, y: p.y - (pos === 'bed' && s.bed ? 17 : 54) };
  }

  /* ---------- integer-scale fit ---------- */

  /** Available box; if the wrap collapsed (canvas is absolute) fall back to the viewport. */
  function wrapSize(wrap) {
    if (minHeightSet) { wrap.style.minHeight = ''; minHeightSet = false; }
    var h = wrap.clientHeight;
    if (h < H) {
      var strip = document.querySelector('.strip');
      h = Math.max(H, Math.floor(window.innerHeight - wrap.getBoundingClientRect().top -
        (strip ? strip.offsetHeight : 0)));
      wrap.style.minHeight = h + 'px';
      minHeightSet = true;
    }
    return { w: wrap.clientWidth, h: h };
  }

  function fitCanvas() {
    var cv = $('stage'), wrap = cv && cv.parentNode;
    if (!cv || !wrap) { return; }
    if (window.getComputedStyle(wrap).position === 'static') { wrap.style.position = 'relative'; }
    cv.style.position = 'absolute';
    var box = wrapSize(wrap);
    var raw = Math.min(box.w / W, box.h / H);
    // Integer scale keeps pixels crisp on desktop; below 1 we allow a fraction so the
    // room never overflows a phone viewport.
    scale = raw >= 1 ? Math.floor(raw) : Math.max(0.4, raw);
    var w = W * scale, h = H * scale;
    cv.style.width = w + 'px';
    cv.style.height = h + 'px';
    cv.style.left = Math.max(0, Math.floor((box.w - w) / 2)) + 'px';
    cv.style.top = Math.max(0, Math.floor((box.h - h) / 2)) + 'px';
    cv.style.transform = 'none';   // stylesheet centres with translate(-50%,-50%); we place exact px
    cv.style.imageRendering = 'pixelated';
    cv.setAttribute('data-scale', String(scale));
    placeTags(true);
  }

  /* ---------- DOM zone tags ---------- */

  function tagBox() {
    var box = $('zoneTags');
    if (box && window.getComputedStyle(box).position === 'static') {
      box.style.position = 'absolute';
      box.style.left = '0'; box.style.top = '0';
      box.style.width = '100%'; box.style.height = '100%';
      box.style.pointerEvents = 'none';
    }
    return box;
  }

  function ensureTag(id) {
    if (tagEls[id]) { return tagEls[id]; }
    var box = $('zoneTags');
    if (!box || !LOOK[id]) { return null; }
    var el = document.createElement('span'), dot = document.createElement('i');
    var name = document.createElement('span');
    el.className = 'zone-tag';
    el.setAttribute('data-agent', id);
    el.style.position = 'absolute';
    el.style.transform = 'translate(-50%, -100%)';
    el.style.whiteSpace = 'nowrap';
    el.style.pointerEvents = 'none';
    el.style.setProperty('--accent', LOOK[id].accent);
    dot.className = 'dot unknown';
    name.className = 'zone-tag-name';
    name.textContent = LOOK[id].name;
    el.appendChild(dot);
    el.appendChild(name);
    box.appendChild(el);
    tagEls[id] = { el: el, dot: dot, key: '' };
    return tagEls[id];
  }

  function renderTag(id, mode) {
    var t = ensureTag(id);
    if (!t) { return; }
    t.dot.className = 'dot ' + mode;   // same class as the roster dots, so colours match
    t.el.setAttribute('data-mode', mode);
  }

  function lerp(a, b, k) { return { x: Math.round(a.x + (b.x - a.x) * k), y: Math.round(a.y + (b.y - a.y) * k) }; }

  function currentTagPoint(id) {
    var f = figs[id];
    if (!f) { return null; }
    if (f.walk && f.walk.fromTag && f.walk.toTag) {
      return lerp(f.walk.fromTag, f.walk.toTag, Math.min(1, (now() - f.walk.start) / WALK_MS));
    }
    return tagPoint(id, f.pos);
  }

  /** Position tags in CSS px: canvas offset inside the tag layer + logical point * scale. */
  function placeTags(force) {
    var box = tagBox(), cv = $('stage');
    if (!box || !cv) { return; }
    box.hidden = !settings.labels;
    box.style.display = settings.labels ? '' : 'none';
    if (!settings.labels) { return; }
    var br = box.getBoundingClientRect(), cr = cv.getBoundingClientRect();
    var ox = cr.left - br.left, oy = cr.top - br.top;
    ids.forEach(function (id) {
      var t = ensureTag(id), p = currentTagPoint(id);
      if (!t) { return; }
      t.el.hidden = !p;
      if (!p) { return; }
      var x = Math.round(ox + p.x * scale), y = Math.round(oy + p.y * scale), key = x + ',' + y;
      if (!force && key === t.key) { return; }
      t.key = key;
      t.el.style.left = x + 'px';
      t.el.style.top = y + 'px';
    });
  }

  /* ---------- rendering ---------- */

  var CLOCK = { x: 150, y: 3 };   // 10x10 wall clock on the office top wall, left of the whiteboard
  var CLOCK_ROWS = [[3, 4], [1, 8], [1, 8], [0, 10], [0, 10], [0, 10], [0, 10], [1, 8], [1, 8], [3, 4]];

  function rect(x, y, w, h, color) { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); }
  function blit(img, x, y) { ctx.drawImage(img, Math.round(x), Math.round(y)); }

  /** Current feet point of an agent (lerped while walking); null when it has no place. */
  function agentPoint(id, t) {
    var f = figs[id];
    if (!f) { return null; }
    if (f.walk) {
      var dt = Math.max(0, t - f.walk.start), p = lerp(f.walk.from, f.walk.to, Math.min(1, dt / WALK_MS));
      return { x: p.x, y: p.y, walking: true, t: dt };
    }
    var a = anchorOf(id, f.pos);
    return a ? { x: a.x, y: a.y, walking: false, t: 0 } : null;
  }

  /** Monitor screen sits 43px above the chair anchor (desk y + 9 vs chair y + 52 in World). */
  function drawScreens() {
    ids.forEach(function (id) {
      var f = figs[id], a = anchorOf(id, 'desk');
      if (!f || !a || f.walk || f.pos !== 'desk' || f.mode !== 'online') { return; }
      var sx = a.x - 9, sy = a.y - 43;
      if (settings.light) {
        var g = ctx.createRadialGradient(a.x, sy + 8, 2, a.x, sy + 8, 30);
        g.addColorStop(0, 'rgba(127,211,232,.25)');
        g.addColorStop(1, 'rgba(127,211,232,0)');
        rect(a.x - 30, sy - 22, 60, 60, g);
      }
      rect(sx, sy, 18, 8, '#7FD3E8');
      rect(sx + 2, sy + 2, 9, 1, '#E8E4D8');
      rect(sx + 2, sy + 4, 12, 1, '#1B2230');
    });
  }

  /** Stepped warm pools at the nightstands (outer side of each bed), no gradients. */
  function drawLampPools() {
    BASE_IDS.forEach(function (id, i) {
      var b = anchorOf(id, 'bed');
      if (!b) { return; }
      var cx = b.x + (i === 0 ? -24 : 24), cy = b.y - 5;
      var k = figs[id] && figs[id].pos === 'bed' && !figs[id].walk ? 1.4 : 1;
      [[18, 0.035], [11, 0.045], [5, 0.06]].forEach(function (r) {
        rect(cx - r[0], cy - r[0], r[0] * 2, r[0] * 2, 'rgba(255,217,160,' + (r[1] * k).toFixed(3) + ')');
      });
    });
  }

  function clockHand(cx, cy, deg, len, color) {
    var r = deg * Math.PI / 180;
    for (var i = 0; i <= len; i++) {
      rect(cx + Math.round(Math.sin(r) * i), cy - Math.round(Math.cos(r) * i), 1, 1, color);
    }
  }

  function drawClock() {
    var x = CLOCK.x, y = CLOCK.y, p = nowParts;
    CLOCK_ROWS.forEach(function (r, i) { rect(x + r[0], y + i, r[1], 1, '#4A3B58'); });
    for (var i = 1; i < 9; i++) { rect(x + CLOCK_ROWS[i][0] + 1, y + i, CLOCK_ROWS[i][1] - 2, 1, '#E8E4D8'); }
    rect(x + 5, y + 1, 1, 1, '#8E8E9E');
    clockHand(x + 5, y + 5, (p.minute + p.second / 60) * 6, 3, '#A2453F');
    clockHand(x + 5, y + 5, ((p.hour % 12) + p.minute / 60) * 30, 2, '#15151C');
  }

  function drawZzz(x, y, t) {
    var k = animOn() ? (t % 2400) / 2400 : 0;
    ctx.globalAlpha = 1 - k * 0.8;
    blit(window.Sprites.zzz, x, y - Math.floor(k * 6));
    ctx.globalAlpha = 1;
  }

  function drawAgent(id, p, t) {
    var f = figs[id], spr = f.sprites;
    if (p.walking) {
      var fr = animOn() ? Math.floor(p.t / FRAME_MS) % 2 : 0;
      blit(spr.walk[fr], p.x - 5, p.y - 16 - fr);   // frame B lifted 1px = the bob
      return;
    }
    var inBed = f.pos === 'bed' && !!(world.anchors[id] || (extras[id] && extras[id].slot.bed));
    if (inBed) {
      blit(spr.sleep, p.x - 11, p.y - 6);
      drawZzz(p.x + 13, p.y - 17, t);   // right of the bed name tag
      return;
    }
    blit(spr.sit, p.x - 5, p.y - 14);
    if (f.pos === 'bed') { drawZzz(p.x + 3, p.y - 26, t); }   // extra agent without a bed
  }

  function render(t) {
    if (!ctx || !world) { return; }
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(world.bg, 0, 0);
    if (settings.light) { drawLampPools(); }
    drawScreens();
    if (settings.clock) { drawClock(); }
    ids.map(function (id) { return { id: id, p: agentPoint(id, t) }; })
      .filter(function (e) { return !!e.p; })
      .sort(function (a, b) { return a.p.y - b.p.y; })
      .forEach(function (e) { drawAgent(e.id, e.p, t); });
    ctx.drawImage(world.overlay, 0, 0);
  }

  function loop(t) {
    window.requestAnimationFrame(loop);
    render(typeof t === 'number' ? t : now());
    if (ids.some(function (id) { return figs[id] && figs[id].walk; })) { placeTags(false); }
  }

  /* ---------- transitions ---------- */

  function newFig(id) {
    return { pos: 'desk', mode: null, timer: null, walk: null,
      sprites: window.Sprites.build(id, { accent: LOOK[id].accent }) };
  }

  function finishMove(id, target) {
    var f = figs[id];
    if (!f) { return; }
    if (f.timer) { clearTimeout(f.timer); }
    f.timer = null;
    f.walk = null;
    f.pos = target;
    placeTags(true);
  }

  /** Walk to the pose for `mode` in WALK_MS; a newer call cancels the pending walk. */
  function moveTo(id, mode, instant) {
    var f = figs[id];
    if (!f) { return; }
    var target = mode === 'offline' ? 'bed' : 'desk';
    if (f.walk && f.walk.target === target && !instant && animOn()) { return; }   // already heading there
    var t = now(), from = agentPoint(id, t), fromTag = currentTagPoint(id);
    if (f.timer) { clearTimeout(f.timer); f.timer = null; }
    if (instant || !animOn() || (target === f.pos && !f.walk)) { finishMove(id, target); return; }
    var to = anchorOf(id, target);
    if (!from || !to || (from.x === to.x && from.y === to.y)) { finishMove(id, target); return; }
    f.walk = { from: { x: from.x, y: from.y }, to: to, start: t, target: target,
      fromTag: fromTag, toTag: tagPoint(id, target) };
    f.timer = setTimeout(function () { finishMove(id, target); }, WALK_MS);
  }

  /** Animasi switched off mid-walk: land every walker on its target now. */
  function settleAll() {
    ids.forEach(function (id) { var f = figs[id]; if (f && f.walk) { finishMove(id, f.walk.target); } });
  }

  /* ---------- hit testing ---------- */

  function toLogical(e) {
    var cv = $('stage'), r = cv.getBoundingClientRect();
    if (!r.width || !r.height) { return null; }
    return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
  }

  /** Nearest agent; strict = within 14px horizontally and 0..22px above the anchor. */
  function nearestAgent(pt, strict) {
    var t = now(), best = null, bestD = Infinity;
    ids.forEach(function (id) {
      var p = agentPoint(id, t);
      if (!p) { return; }
      var dx = Math.abs(pt.x - p.x), dy = p.y - pt.y;
      if (strict && (dx > 14 || dy < 0 || dy > 22)) { return; }
      var d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = id; }
    });
    return best;
  }

  /** World bounds keys look like deskTitan / bedViper -> agent id. */
  function boundsAgent(key) {
    var m = /^(?:desk|bed)(.+)$/.exec(key), id = (m ? m[1] : key).toLowerCase();
    return LOOK[id] ? id : null;
  }

  function hitBounds(pt) {
    var b = (world && world.bounds) || {}, found = null;
    Object.keys(b).some(function (k) {
      var r = b[k];
      if (!Array.isArray(r) || r.length < 4) { return false; }
      if (pt.x >= r[0] && pt.x < r[0] + r[2] && pt.y >= r[1] && pt.y < r[1] + r[3]) { found = boundsAgent(k); }
      return !!found;
    });
    return found;
  }

  function hitTest(pt) { return pt ? (nearestAgent(pt, true) || hitBounds(pt)) : null; }

  function onCanvasClick(e) {
    var pt = toLogical(e), id = hitTest(pt);
    if (pt) { lastPt = pt; }
    if (id) { openPanel(id, $('stage')); }
  }

  function onCanvasMove(e) {
    var cv = $('stage'), id = hitTest(toLogical(e));
    cv.style.cursor = id ? 'pointer' : '';
  }

  /** Enter / Space on the focused canvas: agent under (or nearest to) the last pointer. */
  function onCanvasKey(e) {
    if (e.key !== 'Enter' && e.key !== ' ') { return; }
    e.preventDefault();
    var id = (lastPt && (hitTest(lastPt) || nearestAgent(lastPt, false))) || ids[0];
    if (id) { openPanel(id, $('stage')); }
  }

  /* ---------- nameplates + status text (ported from app.js) ---------- */

  function agoText(ts) {
    if (typeof ts !== 'number') { return null; }
    var s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (s < 60) { return 'baru saja'; }
    if (s < 3600) { return Math.floor(s / 60) + ' mnt lalu'; }
    if (s < 86400) { return Math.floor(s / 3600) + ' jam lalu'; }
    return Math.floor(s / 86400) + ' hari lalu';
  }

  function statusLine(s) {
    var d = s.data || {}, text;
    if (s.mode === 'online') {
      text = typeof d.latencyMs === 'number' ? 'Di meja · ' + d.latencyMs + ' ms' : 'Di meja';
    } else if (s.mode === 'offline') {
      var ago = agoText(d.lastSeenTs);
      text = ago ? 'Tidur · terakhir aktif ' + ago : 'Tidur';
    } else {
      text = 'Tidak diketahui';
    }
    return s.override !== 'auto' ? text + ' · manual' : text;
  }

  function renderPlate(id, s) {
    setText('state-' + id, statusLine(s));
    var np = $('np-' + id);
    if (!np) { return; }
    var dot = np.querySelector('.dot');
    if (dot) { dot.className = 'dot ' + s.mode; }
    np.setAttribute('data-mode', s.mode);
    np.classList.toggle('manual', s.override !== 'auto');
    np.setAttribute('aria-label', LOOK[id].name + ', ' + MODE_WORD[s.mode] +
      (s.override !== 'auto' ? ' (manual)' : '') + '. Buka detail');
    np.setAttribute('aria-haspopup', 'dialog');
  }

  function announce(text) {
    var live = $('live');
    if (!live) { return; }
    live.textContent = '';
    setTimeout(function () { live.textContent = text; }, 30);
  }

  /* ---------- connection pill ---------- */

  var CONN = {
    live: ['A2A LIVE', 'Terhubung ke endpoint A2A lokal · diperiksa tiap 15 detik.'],
    offline: ['A2A OFFLINE', 'Server aktif, tetapi tidak ada agent A2A yang merespons.'],
    'static': ['MODE STATIS', 'Mode statis — jalankan python server.py untuk deteksi nyata.']
  };

  function allStates() {
    var out = window.Presence ? window.Presence.states() : {};
    liveExtras().forEach(function (id) { out[id] = extraState(id); });
    return out;
  }

  function renderConnection() {
    var kind = window.Presence ? window.Presence.connection() : 'static', all = allStates();
    if (kind === 'live') {
      var any = Object.keys(all).some(function (id) { return all[id].apiMode === 'online'; });
      kind = any ? 'live' : 'offline';
    }
    var pill = $('connPill');
    if (pill) { pill.textContent = CONN[kind][0]; pill.setAttribute('data-kind', kind); }
    setText('connNote', CONN[kind][1]);
  }

  /* ---------- clock ---------- */

  function timeParts(date) {
    if (!clockFmt) {
      clockFmt = new Intl.DateTimeFormat('id-ID',
        { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
    }
    var p = { hour: 0, minute: 0, second: 0 };
    clockFmt.formatToParts(date).forEach(function (part) {
      if (part.type in p) { p[part.type] = parseInt(part.value, 10) % (part.type === 'hour' ? 24 : 60); }
    });
    return p;
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /** Once a second: top-bar clock, wall-clock source, and periodic "N mnt lalu" refresh. */
  function tick() {
    var p = timeParts(new Date());
    nowParts = p;
    setText('clock', pad(p.hour) + ':' + pad(p.minute) + ':' + pad(p.second));
    if (p.second % 30 === 0) {
      Object.keys(latest).forEach(function (id) { renderPlate(id, latest[id]); });
    }
  }

  /* ---------- drawer (ported from app.js) ---------- */

  var NOTE = {
    auto: 'Status mengikuti endpoint A2A.',
    online: 'Dipaksa bekerja (MANUAL) — pilih Otomatis untuk kembali ke A2A.',
    offline: 'Dipaksa tidur (MANUAL) — pilih Otomatis untuk kembali ke A2A.'
  };

  function duration(ms) {
    var m = Math.floor(Math.max(0, ms) / 60000), h = Math.floor(m / 60);
    return h ? h + ' jam ' + (m % 60) + ' mnt' : m + ' mnt';
  }

  function stamp(ts) { var p = timeParts(new Date(ts)); return pad(p.hour) + ':' + pad(p.minute) + ':' + pad(p.second); }

  function fillRows(d) {
    setText('rowHttp', d.httpStatus != null ? String(d.httpStatus) : (d.error || '—'));
    setText('rowLatency', typeof d.latencyMs === 'number' ? d.latencyMs + ' ms' : '—');
    setText('rowVersion', d.version || '—');
    setText('rowUptime', typeof d.firstSeenTs === 'number' ? duration(Date.now() - d.firstSeenTs) : '—');
    setText('rowLast', typeof d.lastSeenTs === 'number' ? stamp(d.lastSeenTs) + ' · ' + agoText(d.lastSeenTs) : '—');
    setText('rowEndpoint', d.url || '—');
    var caps = $('panelCaps');
    if (!caps) { return; }
    caps.textContent = '';
    var keys = Object.keys(d.capabilities || {}).filter(function (k) { return d.capabilities[k]; });
    (keys.length ? keys : ['Tidak ada data']).forEach(function (k) {
      var chip = document.createElement('span');
      chip.className = 'chip' + (keys.length ? '' : ' empty');
      chip.textContent = k;
      caps.appendChild(chip);
    });
  }

  function fillLog(id) {
    var ol = $('panelLog');
    if (!ol) { return; }
    ol.textContent = '';
    var list = window.Presence && window.Presence.history ? window.Presence.history(id).slice().reverse() : [];
    if (!list.length) { list = [null]; }
    list.forEach(function (e) {
      var li = document.createElement('li');
      li.textContent = e ? stamp(e.t) + ' · ' + MODE_TITLE[e.mode] : 'Belum ada perubahan.';
      ol.appendChild(li);
    });
  }

  function fillPanel(id) {
    var s = latest[id] || { mode: 'unknown', override: 'auto', data: null };
    var panel = $('panel'), np = $('np-' + id), role = np && np.querySelector('.np-role');
    if (panel) { panel.setAttribute('data-agent', id); panel.setAttribute('data-mode', s.mode); }
    setText('panelName', LOOK[id].name);
    setText('panelRole', role ? role.textContent : '—');
    setText('panelStatus', MODE_TITLE[s.mode] + (s.override !== 'auto' ? ' · MANUAL' : ''));
    fillRows(s.data || {});
    var seg = $('segOverride');
    if (seg) {
      Array.prototype.forEach.call(seg.querySelectorAll('button[data-mode]'), function (b) {
        var on = b.getAttribute('data-mode') === s.override;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    setText('overrideNote', NOTE[s.override] || NOTE.auto);
    var rm = $('panelRemove');
    if (rm) { rm.hidden = !(extras[id] && !extras[id].adopted); }   // config agents are not removable here
    fillLog(id);
  }

  function showPanel(on) {
    var panel = $('panel'), scrim = $('scrim');
    if (panel) {
      panel.classList.toggle('open', on);
      panel.setAttribute('aria-hidden', on ? 'false' : 'true');
      panel.setAttribute('aria-modal', 'true');
      if (on) { panel.removeAttribute('inert'); } else { panel.setAttribute('inert', ''); }
    }
    setShown(scrim, on);
    setTimeout(function () { placeTags(true); }, 240);   // after the 220 ms slide
  }

  function openPanel(id, from) {
    if (!LOOK[id]) { return; }
    toggleSettings(false);
    openId = id;
    opener = from || $('np-' + id);
    fillPanel(id);
    showPanel(true);
    var close = $('panelClose');
    if (close) { close.focus(); }
  }

  /** Focus returns to whatever opened the drawer (nameplate or canvas), else the canvas. */
  function closePanel() {
    if (!openId) { return; }
    openId = null;
    showPanel(false);
    var back = opener && document.body.contains(opener) ? opener : $('stage');
    opener = null;
    if (back) { back.focus(); }
  }

  function focusables(root) {
    if (!root) { return []; }
    return Array.prototype.filter.call(root.querySelectorAll(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
      function (n) { return !n.disabled && !n.hidden && n.offsetParent !== null; });
  }

  /** Keep Tab / Shift+Tab inside `root`. */
  function trapTab(root, e) {
    var list = focusables(root);
    if (!list.length) { e.preventDefault(); return; }
    var first = list[0], last = list[list.length - 1], cur = document.activeElement;
    var outside = !root.contains(cur);
    if (e.shiftKey && (cur === first || outside)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (cur === last || outside)) { e.preventDefault(); first.focus(); }
  }

  /* ---------- presence handlers (ported from app.js) ---------- */

  var ADOPT_ACCENTS = ['#7FD3E8', '#FFB871', '#FF6B6B', '#8B7BFF', '#A8E85C'];

  /** An agent the page did not know about (config.json / ?extra) gets a desk and a plate. */
  function adoptAgent(id, s) {
    if (LOOK[id] || figs[id]) { return; }
    var d = (s && s.data) || {}, port = 0;
    try { port = parseInt(String(d.url || '').replace(/\/$/, '').split(':').pop(), 10) || 0; } catch (e) { port = 0; }
    var accent = (typeof d.accent === 'string' && /^#[0-9a-f]{6}$/i.test(d.accent))
      ? d.accent : ADOPT_ACCENTS[Object.keys(LOOK).length % ADOPT_ACCENTS.length];
    LOOK[id] = { name: d.label || d.name || id, accent: accent };
    extras[id] = { id: id, name: LOOK[id].name, port: port, accent: accent, slot: null,
      override: 'auto', adopted: true };
    figs[id] = newFig(id);
    ids.push(id);
    assignSlots();
    appendPlate({ id: id, name: LOOK[id].name, port: port, accent: accent, role: d.role });
    ensureTag(id);
    placeTags(true);
  }

  function onAgent(id, s) {
    if (!LOOK[id]) { adoptAgent(id, s); }
    if (!LOOK[id]) { return; }
    latest[id] = s;
    var f = figs[id];
    renderPlate(id, s);
    renderTag(id, s.mode);
    if (f && f.mode !== s.mode) {
      var first = f.mode === null;
      f.mode = s.mode;
      moveTo(id, s.mode, first);
      if (!first) { announce(LOOK[id].name + ' sekarang ' + MODE_WORD[s.mode]); }
    }
    if (openId === id) { fillPanel(id); }
    renderConnection();
  }

  function onConnection() { renderConnection(); }

  /* ---------- added agents: state, override, history (mirrors presence.js) ---------- */

  function extraState(id) {
    var e = extras[id], api = extraApi[id] || { mode: 'unknown', data: null };
    return { mode: e.override === 'auto' ? api.mode : e.override, override: e.override,
      apiMode: api.mode, data: api.data };
  }

  function extraSignature(s) {
    var d = s.data || {};
    return [s.mode, s.override, s.apiMode, d.httpStatus, d.latencyMs, d.error, d.version,
      d.url, d.firstSeenTs, d.lastSeenTs, JSON.stringify(d.capabilities || null)].join('|');
  }

  function pushExtraHistory(id, mode) {
    var list = window.Presence && window.Presence.history ? window.Presence.history(id) : [];
    var last = list[list.length - 1];
    if (last && last.mode === mode) { return; }
    list.push({ t: Date.now(), mode: mode });
    save('nightops.log.' + id, JSON.stringify(list.slice(-LOG_MAX)));
  }

  /** Emit to onAgent only when the visible state changed; log real mode changes. */
  function emitExtra(id) {
    if (!extras[id] || extras[id].adopted) { return; }
    var s = extraState(id), sig = extraSignature(s), prev = extraSig[id];
    if (prev === sig) { return; }
    var prevMode = prev ? prev.split('|')[0] : null;
    extraSig[id] = sig;
    if (prevMode !== s.mode && !(prevMode === null && s.mode === 'unknown')) { pushExtraHistory(id, s.mode); }
    onAgent(id, s);
  }

  function setExtraOverride(id, mode) {
    if (!extras[id] || ['auto', 'online', 'offline'].indexOf(mode) < 0) { return; }
    extras[id].override = mode;
    save('nightops.override.' + id, mode === 'auto' ? null : mode);
    emitExtra(id);
  }

  function setOverride(id, mode) {
    // Agents adopted from config.json live in Presence; only user-added ones use the
    // extras override store, otherwise their state never comes back through onAgent.
    if (extras[id] && !extras[id].adopted) { setExtraOverride(id, mode); }
    else if (window.Presence) { window.Presence.setOverride(id, mode); }
  }

  function modeFrom(entry) {
    if (!entry || typeof entry.online !== 'boolean') { return 'unknown'; }
    return entry.online ? 'online' : 'offline';
  }

  function fetchJson(url) {
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var kill = setTimeout(function () { if (ctrl) { ctrl.abort(); } }, FETCH_MS);
    var opts = { credentials: 'omit', cache: 'no-store', headers: { Accept: 'application/json' } };
    if (ctrl) { opts.signal = ctrl.signal; }
    return window.fetch(url, opts).then(function (res) {
      if (!res.ok) { throw new Error('HTTP ' + res.status); }
      return res.json();
    }).then(function (json) { clearTimeout(kill); return json; },
      function (err) { clearTimeout(kill); throw err; });
  }

  /** GET /api/presence?extra=id:port,id:port and merge only the added agents' entries. */
  function pollExtras() {
    var list = liveExtras();
    if (!list.length || extraInFlight) { return; }
    var q = list.map(function (id) { return id + ':' + extras[id].port; }).join(',');
    var done = function () {
      extraInFlight = false;
      extraIds().forEach(emitExtra);
      renderConnection();
    };
    if (typeof window.fetch !== 'function') { done(); return; }
    extraInFlight = true;
    fetchJson('/api/presence?extra=' + q).then(function (json) {
      var agents = (json && typeof json.agents === 'object' && json.agents) || {};
      list.forEach(function (id) {
        if (extras[id]) { extraApi[id] = { mode: modeFrom(agents[id] || null), data: agents[id] || null }; }
      });
    }).catch(function () {
      list.forEach(function (id) { if (extras[id]) { extraApi[id] = { mode: 'unknown', data: null }; } });
    }).then(done);
  }

  function syncExtraTimer() {
    var need = liveExtras().length > 0;
    if (need && !extraTimer) { extraTimer = setInterval(pollExtras, POLL_MS); }
    if (!need && extraTimer) { clearInterval(extraTimer); extraTimer = null; }
  }

  /* ---------- added agents: roster, storage, add / remove ---------- */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text != null) { n.textContent = text; }
    return n;
  }

  function appendPlate(a) {
    var roster = document.querySelector('.roster');
    if (!roster || $('np-' + a.id)) { return; }
    var b = el('button', 'nameplate extra'), st = el('span', 'np-state'), dot = el('i', 'dot unknown');
    b.type = 'button';
    b.id = 'np-' + a.id;
    b.setAttribute('data-agent', a.id);
    b.style.setProperty('--accent', a.accent);
    dot.setAttribute('aria-hidden', 'true');
    var txt = el('span', 'np-text', 'Tidak diketahui');
    txt.id = 'state-' + a.id;
    st.appendChild(dot);
    st.appendChild(txt);
    b.appendChild(el('span', 'np-name', a.name));
    b.appendChild(el('span', 'np-role', a.role ? a.role + ' · port ' + a.port : 'Agent · port ' + a.port));
    b.appendChild(st);
    b.addEventListener('click', function () { openPanel(a.id, b); });
    roster.appendChild(b);
  }

  function validStored(a) {
    return !!a && typeof a.id === 'string' && /^[a-z0-9-]{1,24}$/.test(a.id) && !LOOK[a.id] &&
      typeof a.name === 'string' && a.name.length > 0 && a.name.length <= 18 &&
      a.port === Math.floor(a.port) && a.port >= 1 && a.port <= 65535 &&
      typeof a.accent === 'string' && /^#[0-9a-f]{6}$/i.test(a.accent);
  }

  function writeExtras() {
    save(AGENTS_KEY, JSON.stringify(liveExtras().map(function (id) {
      var e = extras[id];
      return { id: e.id, name: e.name, port: e.port, accent: e.accent };
    })));
  }

  function addExtra(a) {
    if (!validStored(a)) { return; }
    var ov = load('nightops.override.' + a.id);
    LOOK[a.id] = { name: a.name, accent: a.accent };
    extras[a.id] = { id: a.id, name: a.name, port: a.port, accent: a.accent, slot: null,
      override: ov === 'online' || ov === 'offline' ? ov : 'auto' };
    extraApi[a.id] = { mode: 'unknown', data: null };
    ids.push(a.id);
    figs[a.id] = newFig(a.id);
    assignSlots();
    appendPlate(a);
    ensureTag(a.id);
    emitExtra(a.id);
    placeTags(true);
  }

  function removeExtra(id) {
    if (!extras[id]) { return; }
    var name = LOOK[id].name, f = figs[id];
    if (f && f.timer) { clearTimeout(f.timer); }
    if (openId === id) { closePanel(); }
    [ $('np-' + id), tagEls[id] && tagEls[id].el ].forEach(function (n) { if (n && n.parentNode) { n.parentNode.removeChild(n); } });
    ids.splice(ids.indexOf(id), 1);
    [figs, extras, extraApi, extraSig, latest, tagEls, LOOK].forEach(function (m) { delete m[id]; });
    save('nightops.override.' + id, null);
    save('nightops.log.' + id, null);
    writeExtras();
    assignSlots();
    syncExtraTimer();
    renderConnection();
    announce(name + ' dihapus dari ruangan');
  }

  /* ---------- Tambah Agent modal ---------- */

  function slug(name) {
    return name.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
  }

  /** -> { agent } or { error, field }. */
  function validateAdd() {
    var name = (($('addName') || {}).value || '').trim().replace(/\s+/g, ' ');
    var portRaw = String((($('addPort') || {}).value || '')).trim(), port = Number(portRaw);
    var accent = String((($('addColor') || {}).value || '')).toUpperCase(), id = slug(name);
    if (!name) { return { error: 'Nama wajib diisi.', field: 'addName' }; }
    if (name.length > 18) { return { error: 'Nama maksimal 18 karakter.', field: 'addName' }; }
    if (!id) { return { error: 'Nama harus mengandung huruf atau angka.', field: 'addName' }; }
    if (LOOK[id]) { return { error: 'Nama agent sudah dipakai.', field: 'addName' }; }
    if (!/^\d{1,5}$/.test(portRaw) || port < 1 || port > 65535) {
      return { error: 'Port harus angka 1–65535.', field: 'addPort' };
    }
    if (extraIds().some(function (x) { return extras[x].port === port; })) {
      return { error: 'Port sudah dipakai agent lain.', field: 'addPort' };
    }
    if (COLORS.indexOf(accent) < 0) { accent = COLORS[0]; }
    if (spareList().length <= extraIds().length) { return { error: 'Tidak ada meja kosong', field: 'addName' }; }
    return { agent: { id: id, name: name, port: port, accent: accent } };
  }

  /** `hidden` alone loses to stylesheet display rules (.modal is display:grid). */
  function setShown(n, show) {
    if (!n) { return; }
    n.hidden = !show;
    n.style.display = show ? '' : 'none';
  }

  function modalOpen() { var m = $('addModal'); return !!m && !m.hidden; }

  function openModal() {
    var m = $('addModal'), form = $('addForm');
    if (!m) { return; }
    toggleSettings(false);
    if (form) { form.reset(); }
    setText('addErr', spareList().length <= extraIds().length ? 'Tidak ada meja kosong' : '');
    setShown(m, true);
    var first = $('addName');
    if (first) { first.focus(); }
  }

  function closeModal() {
    var m = $('addModal');
    if (!m || m.hidden) { return; }
    setShown(m, false);
    var b = $('btnAdd');
    if (b) { b.focus(); }
  }

  function onAddSubmit(e) {
    e.preventDefault();
    var r = validateAdd();
    if (r.error) {
      setText('addErr', r.error);
      var f = $(r.field);
      if (f) { f.focus(); }
      return;
    }
    addExtra(r.agent);
    writeExtras();
    closeModal();
    syncExtraTimer();
    pollExtras();
    announce(r.agent.name + ' ditambahkan ke ruangan');
  }

  /* ---------- settings + layout ---------- */

  var OPTS = { optLabels: 'labels', optClock: 'clock', optLight: 'light', optAnim: 'anim' };

  function applySettings() {
    Object.keys(OPTS).forEach(function (id) { var c = $(id); if (c) { c.checked = settings[OPTS[id]]; } });
    var mb = $('btnMotion');
    if (mb) { mb.setAttribute('aria-pressed', settings.anim ? 'true' : 'false'); }
    document.body.classList.toggle('motion-off', !settings.anim);
    var lb = $('btnLayout');
    if (lb) {
      lb.textContent = 'Layout · ' + settings.layout;
      lb.setAttribute('aria-label', 'Ganti layout, sekarang ' + settings.layout);
    }
    if (!animOn()) { settleAll(); }
    placeTags(true);
  }

  function setSetting(key, value) {
    settings[key] = value;
    saveSettings();
    applySettings();
  }

  function toggleSettings(open) {
    var pop = $('settings'), btn = $('btnSettings');
    if (!pop) { return; }
    var show = typeof open === 'boolean' ? open : pop.hidden;
    setShown(pop, show);
    if (btn) { btn.setAttribute('aria-expanded', show ? 'true' : 'false'); }
  }

  /** Rebuild World with the next variant; figs keep pos/mode/walk, so state survives. */
  function cycleLayout() {
    var i = LAYOUTS.indexOf(settings.layout);
    settings.layout = LAYOUTS[(i + 1) % LAYOUTS.length];
    saveSettings();
    buildWorld();
    applySettings();
    announce('Layout ruangan: ' + settings.layout);
  }

  /* ---------- keyboard + wiring ---------- */

  function onKey(e) {
    if (modalOpen()) {
      if (e.key === 'Escape') { e.preventDefault(); closeModal(); }
      else if (e.key === 'Tab') { trapTab($('addForm') || $('addModal'), e); }
      return;
    }
    if (openId) {
      if (e.key === 'Escape') { e.preventDefault(); closePanel(); }
      else if (e.key === 'Tab') { trapTab($('panel'), e); }
      return;
    }
    var pop = $('settings');
    if (e.key === 'Escape' && pop && !pop.hidden) {
      toggleSettings(false);
      var b = $('btnSettings');
      if (b) { b.focus(); }
    }
  }

  function onDocClick(e) {
    var pop = $('settings'), btn = $('btnSettings');
    if (!pop || pop.hidden) { return; }
    if (!pop.contains(e.target) && !(btn && btn.contains(e.target))) { toggleSettings(false); }
  }

  function on(id, type, fn) { var n = $(id); if (n) { n.addEventListener(type, fn); } }

  function bindPanel() {
    BASE_IDS.forEach(function (id) { on('np-' + id, 'click', function () { openPanel(id, $('np-' + id)); }); });
    on('panelClose', 'click', closePanel);
    on('scrim', 'click', closePanel);
    on('panelRemove', 'click', function () { if (openId && extras[openId]) { removeExtra(openId); } });
    on('segOverride', 'click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('button[data-mode]') : null;
      if (b && openId) { setOverride(openId, b.getAttribute('data-mode')); }
    });
  }

  function bindControls() {
    on('stage', 'click', onCanvasClick);
    on('stage', 'mousemove', onCanvasMove);
    on('stage', 'keydown', onCanvasKey);
    on('btnMotion', 'click', function () { setSetting('anim', !settings.anim); });
    on('btnAdd', 'click', openModal);
    on('btnLayout', 'click', cycleLayout);
    on('btnSettings', 'click', function () { toggleSettings(); });
    Object.keys(OPTS).forEach(function (id) {
      on(id, 'change', function (e) { setSetting(OPTS[id], !!e.target.checked); });
    });
    on('addForm', 'submit', onAddSubmit);
    on('addCancel', 'click', closeModal);
    on('addModal', 'click', function (e) { if (e.target === $('addModal')) { closeModal(); } });
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', onDocClick);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') { pollExtras(); }
    });
    var raf = 0;
    window.addEventListener('resize', function () {
      if (raf) { return; }
      raf = window.requestAnimationFrame(function () { raf = 0; fitCanvas(); });
    });
  }

  function boot() {
    var cv = $('stage');
    if (!cv || !cv.getContext || !window.PX || !window.World || !window.Sprites) { return; }
    cv.width = W;
    cv.height = H;
    ctx = cv.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    loadSettings();
    buildWorld();
    BASE_IDS.forEach(function (id) { figs[id] = newFig(id); ensureTag(id); });
    var stored = readJson(AGENTS_KEY, []);
    (Array.isArray(stored) ? stored : []).forEach(addExtra);
    applySettings();
    showPanel(false);
    setShown($('addModal'), false);
    toggleSettings(false);
    bindPanel();
    bindControls();
    tick();
    setInterval(tick, 1000);
    fitCanvas();
    if (window.Presence) { window.Presence.init({ onAgent: onAgent, onConnection: onConnection }); }
    syncExtraTimer();
    pollExtras();
    window.requestAnimationFrame(loop);
  }

  window.App = {
    open: function (id) { openPanel(id); },
    close: closePanel,
    refresh: function () { pollExtras(); return window.Presence ? window.Presence.refresh() : null; },
    scale: function () { return scale; }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
}());
