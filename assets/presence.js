/* NIGHT OPS ROOM — presence.js
 * Polls /api/presence, merges manual overrides, keeps a per-agent history and notifies
 * the app only when something actually changed. Exposes only window.Presence.
 */
(function () {
  'use strict';

  var ENDPOINT = '/api/presence';
  var POLL_MS = 15000;
  var TIMEOUT_MS = 4000;
  var LOG_MAX = 8;
  var MODES = ['online', 'offline', 'unknown'];
  var OVERRIDES = ['auto', 'online', 'offline'];

  var ids = ['titan', 'viper'];
  var api = {};          // id -> { mode, data }
  var overrides = {};    // id -> 'auto' | 'online' | 'offline'
  var emitted = {};      // id -> signature of the last state sent to onAgent
  var conn = null;       // null (not yet known) | 'live' | 'static'
  var handlers = {};
  var inFlight = false;
  var timer = null;
  var started = false;

  /* ---------- storage (guarded: file:// or privacy modes may throw) ---------- */

  function load(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }
  function save(key, value) {
    try {
      if (value === null) { window.localStorage.removeItem(key); }
      else { window.localStorage.setItem(key, value); }
    } catch (e) { /* storage unavailable: keep in-memory state only */ }
  }

  function readOverride(id) {
    var v = load('nightops.override.' + id);
    return OVERRIDES.indexOf(v) > 0 ? v : 'auto';
  }

  function history(id) {
    try {
      var list = JSON.parse(load('nightops.log.' + id) || '[]');
      return Array.isArray(list) ? list.filter(function (e) {
        return e && typeof e.t === 'number' && MODES.indexOf(e.mode) >= 0;
      }).slice(-LOG_MAX) : [];
    } catch (e) { return []; }
  }

  function pushHistory(id, mode) {
    var list = history(id);
    var last = list[list.length - 1];
    if (last && last.mode === mode) { return; }
    list.push({ t: Date.now(), mode: mode });
    save('nightops.log.' + id, JSON.stringify(list.slice(-LOG_MAX)));
  }

  /* ---------- state ---------- */

  function ensure(id) {
    if (ids.indexOf(id) < 0) { ids.push(id); }
    if (!api[id]) { api[id] = { mode: 'unknown', data: null }; }
    if (!overrides[id]) { overrides[id] = readOverride(id); }
  }

  function stateOf(id) {
    ensure(id);
    var ov = overrides[id];
    return {
      mode: ov === 'auto' ? api[id].mode : ov,
      override: ov,
      apiMode: api[id].mode,
      data: api[id].data
    };
  }

  function states() {
    var out = {};
    ids.forEach(function (id) { out[id] = stateOf(id); });
    return out;
  }

  function signature(s) {
    var d = s.data || {};
    return [s.mode, s.override, s.apiMode, d.httpStatus, d.latencyMs, d.error, d.version,
      d.url, d.firstSeenTs, d.lastSeenTs, JSON.stringify(d.capabilities || null)].join('|');
  }

  function call(name, a, b) {
    var fn = handlers[name];
    if (typeof fn !== 'function') { return; }
    try { fn(a, b); } catch (e) { setTimeout(function () { throw e; }, 0); }
  }

  /** Notify onAgent for every agent whose visible state differs from the last emit. */
  function emitChanges() {
    ids.forEach(function (id) {
      var s = stateOf(id), sig = signature(s);
      if (emitted[id] === sig) { return; }
      var prevMode = emitted[id] ? emitted[id].split('|')[0] : null;
      emitted[id] = sig;
      // 'unknown' is a placeholder (pre-poll or unreachable endpoint), never a real
      // status change — logging it just fills the history with noise.
      if (prevMode !== s.mode && s.mode !== 'unknown') {
        pushHistory(id, s.mode);
      }
      call('onAgent', id, s);
    });
  }

  function setConnection(kind) {
    if (conn === kind) { return; }
    conn = kind;
    call('onConnection', kind);
  }

  /* ---------- polling ---------- */

  function modeFrom(entry) {
    if (!entry || typeof entry.online !== 'boolean') { return 'unknown'; }
    return entry.online ? 'online' : 'offline';
  }

  function applyPayload(json) {
    var agents = (json && typeof json.agents === 'object' && json.agents) || null;
    if (!agents) { throw new Error('bad payload'); }
    Object.keys(agents).forEach(ensure);
    // The server may learn about more agents at any time (config.json, ?extra=…):
    // the id list follows the payload instead of being fixed at load time.
    var seen = Object.keys(agents);
    if (seen.length) { ids = seen; }
    ids.forEach(function (id) {
      var entry = agents[id] || null;
      api[id] = { mode: modeFrom(entry), data: entry };
    });
  }

  function markStatic() {
    ids.forEach(function (id) { ensure(id); api[id] = { mode: 'unknown', data: null }; });
  }

  function fetchJson() {
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var kill = setTimeout(function () { if (ctrl) { ctrl.abort(); } }, TIMEOUT_MS);
    var opts = { credentials: 'omit', cache: 'no-store', headers: { Accept: 'application/json' } };
    if (ctrl) { opts.signal = ctrl.signal; }
    return window.fetch(ENDPOINT, opts).then(function (res) {
      if (!res.ok) { throw new Error('HTTP ' + res.status); }
      return res.json();
    }).then(function (json) {
      clearTimeout(kill);
      return json;
    }, function (err) {
      clearTimeout(kill);
      throw err;
    });
  }

  /** One poll at a time; a request while one is in flight is a no-op. */
  function poll() {
    if (inFlight) { return Promise.resolve(false); }
    if (typeof window.fetch !== 'function') {
      markStatic(); setConnection('static'); emitChanges();
      return Promise.resolve(false);
    }
    inFlight = true;
    return fetchJson().then(function (json) {
      applyPayload(json);
      setConnection('live');
      return true;
    }).catch(function () {
      markStatic();
      setConnection('static');
      return false;
    }).then(function (ok) {
      inFlight = false;
      emitChanges();
      return ok;
    });
  }

  function onVisibility() {
    if (document.visibilityState === 'visible') { poll(); }
  }

  /* ---------- public API ---------- */

  function init(h) {
    handlers = h || {};
    ids.forEach(ensure);
    emitChanges();
    if (started) { return poll(); }
    started = true;
    timer = setInterval(poll, POLL_MS);
    document.addEventListener('visibilitychange', onVisibility);
    return poll();
  }

  function setOverride(id, mode) {
    if (typeof id !== 'string' || OVERRIDES.indexOf(mode) < 0) { return; }
    ensure(id);
    overrides[id] = mode;
    save('nightops.override.' + id, mode === 'auto' ? null : mode);
    emitChanges();
  }

  function connection() { return conn === 'live' ? 'live' : 'static'; }

  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
    document.removeEventListener('visibilitychange', onVisibility);
    started = false;
  }

  window.Presence = {
    init: init,
    states: states,
    setOverride: setOverride,
    refresh: poll,
    connection: connection,
    history: function (id) { return history(id); },
    stop: stop
  };
}());
