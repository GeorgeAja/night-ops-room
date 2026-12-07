/* NIGHT OPS ROOM — app.js
 * Wiring: scene + agent figures, nameplates, status text, transitions, clock, toggles,
 * detail drawer and connection pill. Exposes only window.App.
 */
(function () {
  'use strict';

  var VB_W = 1340, VB_H = 830;
  var WALK_MS = 1200, CALM_MS = 150;
  var IDS = ['titan', 'viper'];
  var LOOK = {
    titan: { accent: '#8B7BFF', clothing: '#2B2540', name: 'Titan' },
    viper: { accent: '#A8E85C', clothing: '#232C1A', name: 'Viper' }
  };
  var MODE_WORD = { online: 'bekerja', offline: 'tidur', unknown: 'tidak diketahui' };
  var MODE_TITLE = { online: 'Bekerja', offline: 'Tidur', unknown: 'Tidak diketahui' };

  var out = null;        // Scene.build result
  var figs = {};         // id -> { g, pos:'desk'|'sleep', timer, mode, announced }
  var latest = {};       // id -> last state from Presence
  var openId = null;     // agent shown in the drawer
  var clockFmt = null;

  function $(id) { return document.getElementById(id); }
  function setText(id, text) { var n = $(id); if (n) { n.textContent = text; } }

  function reducedMotion() {
    var mq = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    return !!(mq && mq.matches) || document.body.classList.contains('motion-off');
  }

  /* ---------- scene + figures ---------- */

  function anchorOf(id, pos) {
    var a = out && out.anchors && out.anchors[id];
    return (a && a[pos === 'sleep' ? 'bed' : 'desk']) || { x: 0, y: 0, depth: 0 };
  }

  /** Insert g into the depth-sorted object list before the first deeper child. */
  function insertByDepth(g, depth) {
    var list = out && out.nodes && out.nodes.objects;
    if (!list) { return; }
    g.setAttribute('data-depth', String(Math.round(depth)));
    if (g.parentNode === list) { list.removeChild(g); }
    var kids = list.children, before = null;
    for (var i = 0; i < kids.length; i++) {
      var d = parseFloat(kids[i].getAttribute('data-depth'));
      if (!isNaN(d) && d > depth) { before = kids[i]; break; }
    }
    list.insertBefore(g, before);
  }

  function placeAt(id, pos) {
    var f = figs[id], a = anchorOf(id, pos);
    if (!f) { return; }
    f.g.setAttribute('transform', 'translate(' + a.x + ' ' + a.y + ')');
    insertByDepth(f.g, a.depth || 0);
    f.pos = pos;
  }

  function buildFigure(id) {
    var g = window.Agents.build(id, { accent: LOOK[id].accent, clothing: LOOK[id].clothing });
    g.setAttribute('aria-hidden', 'true');   // keyboard/AT entry point is the HTML nameplate
    g.style.cursor = 'pointer';
    g.addEventListener('click', function () { openPanel(id); });
    figs[id] = { g: g, pos: 'desk', timer: null, mode: null, announced: false };
    placeAt(id, 'desk');
  }

  function buildScene() {
    var svg = $('stage');
    if (!svg || !window.Scene || !window.Agents) { return false; }
    out = window.Scene.build(svg);
    IDS.forEach(buildFigure);
    return true;
  }

  function setGlow(id, on) {
    var n = out && out.nodes && out.nodes[id === 'titan' ? 'glowTitan' : 'glowViper'];
    if (!n) { return; }
    n.classList.toggle('on', on);
    n.style.display = on ? '' : 'none';
  }

  /* ---------- transitions ---------- */

  function finishMove(id, target, mode) {
    var f = figs[id];
    f.timer = null;
    placeAt(id, target);
    window.Agents.setPose(f.g, target);
    setGlow(id, target === 'desk' && mode === 'online');
  }

  /** Move a figure to the pose for `mode`; newer calls cancel a pending walk. */
  function moveTo(id, mode, instant) {
    var f = figs[id];
    if (!f) { return; }
    var target = mode === 'offline' ? 'sleep' : 'desk';
    if (f.timer) { clearTimeout(f.timer); f.timer = null; }
    setGlow(id, false);
    if (instant || target === f.pos) { finishMove(id, target, mode); return; }
    var from = anchorOf(id, f.pos), to = anchorOf(id, target);
    insertByDepth(f.g, Math.max(from.depth || 0, to.depth || 0));
    window.Agents.setWalk(f.g, from, to);
    window.Agents.setPose(f.g, 'walk');
    f.timer = setTimeout(function () { finishMove(id, target, mode); },
      reducedMotion() ? CALM_MS : WALK_MS);
  }

  /* ---------- nameplates ---------- */

  /** Narrow screens crop the empty margins so the room still fills the frame. */
  function fitViewBox() {
    var svg = $('stage');
    if (!svg || !out) { return; }
    var narrow = window.innerWidth < 721;
    svg.setAttribute('viewBox', narrow ? '140 0 1050 830' : '0 0 1340 830');
  }

  function positionPlates() {
    // Nameplates live in the footer roster; clear any stale inline offsets so CSS owns layout.
    IDS.forEach(function (id) {
      var np = $('np-' + id);
      if (np) { np.style.left = ''; np.style.top = ''; }
    });
  }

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

  function renderConnection() {
    var kind = window.Presence.connection(), all = window.Presence.states();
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

  function tick() {
    var p = timeParts(new Date());
    setText('clock', pad(p.hour) + ':' + pad(p.minute) + ':' + pad(p.second));
    if (p.second % 30 === 0) {   // keep "terakhir aktif N mnt lalu" fresh between polls
      Object.keys(latest).forEach(function (id) { renderPlate(id, latest[id]); });
    }
    var n = out && out.nodes;
    if (!n) { return; }
    // Hands are drawn pointing up from the clock centre, which is local (0,0) of the clock group.
    if (n.clockHour) { n.clockHour.setAttribute('transform', 'rotate(' + ((p.hour % 12) * 30 + p.minute * 0.5) + ')'); }
    if (n.clockMinute) { n.clockMinute.setAttribute('transform', 'rotate(' + (p.minute * 6 + p.second * 0.1) + ')'); }
  }

  /* ---------- toggles ---------- */

  function setRain(on) {
    var n = out && out.nodes, btn = $('btnRain');
    if (n && n.rain) {
      if (on) { n.rain.removeAttribute('hidden'); } else { n.rain.setAttribute('hidden', ''); }
      n.rain.style.display = on ? '' : 'none';
    }
    if (n && n.windowSky) { n.windowSky.style.opacity = on ? '0.55' : ''; }
    if (btn) { btn.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  }

  function setMotion(on) {
    document.body.classList.toggle('motion-off', !on);
    var btn = $('btnMotion');
    if (btn) { btn.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  }

  function pressed(id) { var b = $(id); return !!b && b.getAttribute('aria-pressed') === 'true'; }

  /* ---------- drawer ---------- */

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
    var list = window.Presence.history ? window.Presence.history(id).slice().reverse() : [];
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
    if (scrim) { scrim.hidden = !on; }
    fitViewBox();
    positionPlates();
    setTimeout(positionPlates, 240);   // after the 220 ms slide
  }

  function openPanel(id) {
    if (!LOOK[id]) { return; }
    openId = id;
    fillPanel(id);
    showPanel(true);
    var close = $('panelClose');
    if (close) { close.focus(); }
  }

  function closePanel() {
    if (!openId) { return; }
    var id = openId;
    openId = null;
    showPanel(false);
    var np = $('np-' + id);
    if (np) { np.focus(); }
  }

  function focusables() {
    var panel = $('panel');
    if (!panel) { return []; }
    return Array.prototype.filter.call(panel.querySelectorAll(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
      function (n) { return !n.disabled && n.offsetParent !== null; });
  }

  function onKey(e) {
    if (!openId) { return; }
    if (e.key === 'Escape') { e.preventDefault(); closePanel(); return; }
    if (e.key !== 'Tab') { return; }
    var list = focusables(), panel = $('panel');
    if (!list.length) { e.preventDefault(); return; }
    var first = list[0], last = list[list.length - 1], cur = document.activeElement;
    var outside = !panel || !panel.contains(cur);
    if (e.shiftKey && (cur === first || outside)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (cur === last || outside)) { e.preventDefault(); first.focus(); }
  }

  /* ---------- presence handlers ---------- */

  function onAgent(id, s) {
    if (!LOOK[id]) { return; }
    latest[id] = s;
    var f = figs[id];
    renderPlate(id, s);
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

  /* ---------- wiring ---------- */

  function on(id, type, fn) { var n = $(id); if (n) { n.addEventListener(type, fn); } }

  function bindControls() {
    IDS.forEach(function (id) { on('np-' + id, 'click', function () { openPanel(id); }); });
    on('panelClose', 'click', closePanel);
    on('scrim', 'click', closePanel);
    on('btnRain', 'click', function () { setRain(!pressed('btnRain')); });
    on('btnMotion', 'click', function () { setMotion(!pressed('btnMotion')); });
    on('segOverride', 'click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('button[data-mode]') : null;
      if (b && openId) { window.Presence.setOverride(openId, b.getAttribute('data-mode')); }
    });
    document.addEventListener('keydown', onKey);
    var raf = 0;
    window.addEventListener('resize', function () {
      if (raf) { return; }
      raf = window.requestAnimationFrame(function () { raf = 0; fitViewBox(); positionPlates(); });
    });
  }

  function boot() {
    if (!buildScene()) { return; }
    setRain(false);
    setMotion(pressed('btnMotion'));
    showPanel(false);
    bindControls();
    tick();
    setInterval(tick, 1000);
    if (window.Presence) {
      window.Presence.init({ onAgent: onAgent, onConnection: onConnection });
    }
    fitViewBox();
    positionPlates();
  }

  window.App = { open: openPanel, close: closePanel, refresh: function () {
    return window.Presence ? window.Presence.refresh() : null;
  } };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
}());
