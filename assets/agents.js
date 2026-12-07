/* NIGHT OPS ROOM — agents.js
 * Agent figures (flat vector billboards) with three poses: desk / walk / sleep.
 * Exposes only window.Agents = { build, setPose, setWalk, injectStyles }.
 *
 * Local origin (0,0) of every pose = the floor point where the figure stands/sits
 * (the app positions the outer <g class="agent"> with its own transform).
 * Shapes are drawn in world units (z up => svg y = -z) and scaled by ISO.S.
 *
 * Walk contract: call setWalk(g, from, to) then setPose(g, 'walk') while the outer
 * transform is still at `from`; after 1.2 s move the outer transform to `to` and
 * call setPose(g, 'desk' | 'sleep'). The walk pose leaves instantly (no ghost).
 * Motion off: prefers-reduced-motion OR an ancestor with class "motion-off".
 */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var POSES = ['desk', 'walk', 'sleep'];
  var stylesDone = false;

  /* ---------- helpers ---------- */

  function el(tag, attrs, kids) {
    var n = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) {
      n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return n;
  }

  function r2(n) { return Math.round(n * 100) / 100; }

  function mix(hex, to, t) {
    var a = parseInt(hex.slice(1), 16), b = parseInt(to.slice(1), 16), out = '#';
    [16, 8, 0].forEach(function (s) {
      var ca = (a >> s) & 255, cb = (b >> s) & 255;
      out += ('0' + Math.round(ca + (cb - ca) * t).toString(16)).slice(-2);
    });
    return out;
  }

  /* Rounded limb between two points (filled capsule, no stroke). */
  function capsule(x1, y1, x2, y2, r, fill) {
    var dx = x2 - x1, dy = y2 - y1, len = Math.sqrt(dx * dx + dy * dy) || 1;
    var nx = (-dy / len) * r, ny = (dx / len) * r;
    var d = 'M' + r2(x1 + nx) + ' ' + r2(y1 + ny) +
      'L' + r2(x2 + nx) + ' ' + r2(y2 + ny) +
      'A' + r + ' ' + r + ' 0 0 0 ' + r2(x2 - nx) + ' ' + r2(y2 - ny) +
      'L' + r2(x1 - nx) + ' ' + r2(y1 - ny) +
      'A' + r + ' ' + r + ' 0 0 0 ' + r2(x1 + nx) + ' ' + r2(y1 + ny) + 'Z';
    return el('path', { d: d, fill: fill });
  }

  function circle(cx, cy, r, fill) { return el('circle', { cx: cx, cy: cy, r: r, fill: fill }); }
  function path(d, fill) { return el('path', { d: d, fill: fill }); }
  function shadow(cx, rx, ry) {
    return el('ellipse', { cx: cx, cy: 0, rx: rx, ry: ry, fill: '#000', opacity: '.28', 'class': 'agent-shadow' });
  }
  function group(cls, kids, extra) {
    var attrs = extra || {};
    if (cls) { attrs['class'] = cls; }
    return el('g', attrs, kids);
  }

  function palette(o) {
    var c = (o && o.clothing) || '#2B2540', a = (o && o.accent) || '#8B7BFF';
    return {
      c: c, cD: mix(c, '#000000', 0.38), cL: mix(c, '#ffffff', 0.1),
      a: a, aD: mix(a, '#000000', 0.3),
      skin: '#F2D8C0', skinD: '#D9B79C', hair: mix(c, '#000000', 0.6),
      eye: '#2A2430', shoe: '#15151C'
    };
  }

  /* Profile head facing +screen-x (toward the desk), centred on (0,0), r = 8. */
  function profileHead(p) {
    return [
      circle(0, 0, 8, p.skinD),
      circle(0.7, -0.4, 7.4, p.skin),
      circle(8, 0.9, 1.3, p.skin),
      path('M-8 1Q-9 -9 0 -9.2Q7.5 -9.2 8.6 -2.5Q3 -5.6 -0.5 -3.2Q-2.8 -1 -3.2 4.6Q-7.4 4.1 -8 1Z', p.hair),
      circle(-1.4, 1.2, 1.6, p.skinD),
      circle(4.8, -0.5, 0.85, p.eye)
    ];
  }

  /* ---------- poses ---------- */

  function forearm(ex, ey, cls, fill, hand) {
    var arm = group('arm ' + cls, [capsule(0, 0, 16, -6, 3, fill), circle(16.6, -6.3, 3.1, hand)]);
    return group(null, [arm], { transform: 'translate(' + ex + ' ' + ey + ')' });
  }

  function seatedTorso(p) {
    return [
      path('M-9 -27Q-10.5 -44 -4 -55Q2 -60 9 -55Q12 -45 7 -27Z', p.c),
      path('M-9 -27Q-10.5 -44 -4 -55Q-1.5 -57.5 0.5 -57.5Q-5.5 -44 -3.5 -27Z', p.cD),
      path('M-9.4 -44.2L10.4 -46.6L10.6 -44.4L-9.6 -42Z', p.a),
      el('rect', { x: 3, y: -61, width: 5, height: 7, rx: 2, fill: p.skinD })
    ];
  }

  /* Back view: seated facing the monitor (away from the viewer); hands hidden by the torso. */
  function buildDesk(p) {
    if (!document.getElementById('agents-desk-css')) {
      var st = document.createElement('style'), on = '.agent .pose-desk.on .shoulders';
      st.id = 'agents-desk-css';
      st.textContent = '.agent .shoulders{transform-box:view-box;transform-origin:0 0}' +
        on + '{animation:agent-shoulders 1.9s ease-in-out infinite}' +
        '@keyframes agent-shoulders{0%,100%{transform:translateY(0)}50%{transform:translateY(-.6px)}}' +
        '@media (prefers-reduced-motion:reduce){' + on + '{animation:none}}' +
        '.motion-off ' + on + '{animation:none}';
      (document.head || document.documentElement).appendChild(st);
    }
    var torso = 'M-9.5 -26L-11 -52Q-11 -56.5 -6.5 -56.5L6.5 -56.5Q11 -56.5 11 -52L9.5 -26Z';
    var shoulders = group('shoulders', [
      capsule(-11.6, -52.5, -12.6, -35, 3.3, p.cD), capsule(-12.6, -35, -6.5, -38.5, 3, p.cD),
      capsule(11.6, -52.5, 12.6, -35, 3.3, p.c), capsule(12.6, -35, 6.5, -38.5, 3, p.c),
      el('rect', { x: -2.6, y: -61, width: 5.2, height: 6.5, rx: 2, fill: p.skinD }),
      path(torso, p.c),
      path('M-9.5 -26L-11 -52Q-11 -56.5 -6.5 -56.5L-4.6 -56.5Q-8 -54.5 -7.6 -50L-6.4 -26Z', p.cD),
      el('rect', { x: -0.3, y: -54.5, width: 0.6, height: 25.5, fill: p.cD, opacity: '.7' }),
      path('M-10.75 -49.2L10.75 -49.2L10.65 -47.2L-10.65 -47.2Z', p.a),
      el('rect', { x: -9.6, y: -29, width: 19.2, height: 3, rx: 1, fill: p.cD })
    ]);
    var head = group(null, [
      circle(0, 0, 8, p.skinD),
      path('M-8 1.2Q-8.7 -8.8 0 -8.9Q8.7 -8.8 8 1.2Q4 4.4 0 4.6Q-4 4.4 -8 1.2Z', p.hair),
      el('ellipse', { cx: 2.6, cy: -4.6, rx: 3.6, ry: 2, fill: '#fff', opacity: '.08' }),
      el('ellipse', { cx: -7.9, cy: 0.8, rx: 1.4, ry: 2.2, fill: p.skin }),
      el('ellipse', { cx: 7.9, cy: 0.8, rx: 1.4, ry: 2.2, fill: p.skin })
    ], { transform: 'translate(0 -66)' });
    return [shadow(0, 16, 5), shoulders, group('head-bob', [head])];
  }

  function buildWalker(p) {
    return [
      capsule(0, -40, -4, -21, 4, p.cD), capsule(-4, -21, -8, -4, 3.5, p.cD),
      el('rect', { x: -11, y: -4.2, width: 10.5, height: 4.2, rx: 2, fill: p.shoe }),
      capsule(1, -66, -5, -46, 3.4, p.cD), circle(-5.6, -44.5, 3, p.skinD),
      path('M-7 -38Q-9 -55 -5 -68Q1 -72.5 8 -68Q10.5 -55 8 -38Z', p.c),
      path('M-7 -38Q-9 -55 -5 -68Q-2.5 -70.5 -0.5 -70.5Q-5.5 -55 -2.5 -38Z', p.cD),
      path('M-8.3 -56.2L9.3 -58.2L9.5 -56L-8.4 -54Z', p.a),
      capsule(2, -40, 7, -21, 4.3, p.c), capsule(7, -21, 9, -4, 3.7, p.c),
      el('rect', { x: 5, y: -4.5, width: 12.5, height: 4.5, rx: 2.2, fill: p.shoe }),
      el('rect', { x: 0, y: -75, width: 5, height: 7, rx: 2, fill: p.skinD }),
      group(null, profileHead(p), { transform: 'translate(3 -78)' }),
      capsule(3, -65, 7, -52, 3.6, p.cL), capsule(7, -52, 15, -48, 3.1, p.cL),
      circle(16, -47.6, 3, p.skin)
    ];
  }

  function buildWalk(p) {
    var flip = group('walk-flip', buildWalker(p));
    return [shadow(1, 13, 4), group('walk-bob', [flip])];
  }

  function zGlyph(x, y, size, n, color) {
    return el('text', {
      x: x, y: y, 'font-size': size, fill: color, 'class': 'zz z' + n, 'aria-hidden': 'true'
    }, ['z']);
  }

  function buildSleep(p) {
    var shoulder = group('breath', [
      path('M5 -30Q8 -40 17 -39.5Q25.5 -38.5 27 -30Z', p.c),
      path('M5 -30Q8 -40 17 -39.5Q11 -37 10 -30Z', p.cD),
      path('M15.5 -39.6L18 -39.4L19.6 -30L17 -30Z', p.a)
    ]);
    var head = [
      el('ellipse', { cx: 0, cy: -37, rx: 8.6, ry: 7.6, fill: p.skinD }),
      el('ellipse', { cx: 0.5, cy: -37.4, rx: 8, ry: 7, fill: p.skin }),
      path('M-8.6 -36Q-9.4 -45.6 0 -45.4Q7.6 -45.2 8.4 -39.6Q3 -42.4 -2.4 -41.2Q-6.2 -40 -8.6 -36Z', p.hair),
      path('M0.6 -36.6Q2.9 -34.6 5.2 -36.6Q2.9 -35.5 0.6 -36.6Z', p.eye),
      el('ellipse', { cx: 4.8, cy: -33.4, rx: 1.6, ry: 0.9, fill: '#E9B8A6', opacity: '.7' })
    ];
    return [shoulder].concat(head, [
      zGlyph(9, -46, 6, 1, p.a), zGlyph(13, -50, 7.5, 2, p.a), zGlyph(17, -54, 9, 3, p.a)
    ]);
  }

  /* ---------- styles ---------- */

  function calmRules(pre) {
    var s = pre + '.agent ';
    return s + '.arm,' + s + '.head-bob,' + s + '.breath,' + s + '.walk-bob{animation:none}' +
      s + '.zz{animation:none;opacity:.7}' +
      s + '.pose-walk.on{animation:none;transform:translate(var(--wdx,0px),var(--wdy,0px))}';
  }

  function injectStyles() {
    if (stylesDone || document.getElementById('agents-css')) { stylesDone = true; return; }
    var css =
      '.agent .pose{opacity:0;visibility:hidden;transition:opacity .15s ease,visibility 0s linear .15s}' +
      '.agent .pose.on{opacity:1;visibility:visible;transition:opacity .15s ease,visibility 0s linear 0s}' +
      '.agent .pose-walk:not(.on){transition:none}' +
      '.agent .arm,.agent .head-bob,.agent .breath,.agent .zz,.agent .walk-bob,.agent .walk-flip,' +
      '.agent .pose-walk{transform-box:view-box;transform-origin:0 0}' +
      '.agent .pose-desk.on .arm-l{animation:typing-l 1.1s ease-in-out infinite}' +
      '.agent .pose-desk.on .arm-r{animation:typing-r 1.1s ease-in-out infinite}' +
      '.agent .pose-desk.on .head-bob{animation:head-bob 3.6s ease-in-out infinite}' +
      '.agent .pose-walk.on{animation:agent-walk 1.2s ease-in-out both}' +
      '.agent .pose-walk.on .walk-bob{animation:walk-bob .6s ease-in-out 2}' +
      '.agent.walk-left .walk-flip{transform:scaleX(-1)}' +
      '.agent .pose-sleep.on .breath{animation:breath 3.4s ease-in-out infinite}' +
      '.agent .zz{opacity:0;font-family:ui-monospace,"Cascadia Mono",monospace;font-weight:700}' +
      '.agent .pose-sleep.on .zz{animation:zzz 3.6s ease-out infinite both}' +
      '.agent .pose-sleep.on .z2{animation-delay:1.2s}' +
      '.agent .pose-sleep.on .z3{animation-delay:2.4s}' +
      '@keyframes typing-l{0%,100%{transform:rotate(-2.5deg)}50%{transform:rotate(2.5deg)}}' +
      '@keyframes typing-r{0%,100%{transform:rotate(2.5deg)}50%{transform:rotate(-2.5deg)}}' +
      '@keyframes head-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(.8px)}}' +
      '@keyframes agent-walk{from{transform:translate(0,0)}to{transform:translate(var(--wdx,0px),var(--wdy,0px))}}' +
      '@keyframes walk-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-2px)}}' +
      '@keyframes breath{0%,100%{transform:translateY(0)}50%{transform:translateY(-1.2px)}}' +
      '@keyframes zzz{0%{opacity:0;transform:translate(0,0)}20%{opacity:.9}100%{opacity:0;transform:translate(6px,-16px)}}' +
      '@media (prefers-reduced-motion:reduce){' + calmRules('') + '}' +
      calmRules('.motion-off ');
    var style = document.createElement('style');
    style.id = 'agents-css';
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
    stylesDone = true;
  }

  /* ---------- public API ---------- */

  function build(id, opts) {
    injectStyles();
    var p = palette(opts);
    var S = (window.ISO && window.ISO.S) || 1.55;
    var name = id ? id.charAt(0).toUpperCase() + id.slice(1) : 'Agent';
    var root = el('g', { 'class': 'agent', 'data-agent': id, 'data-pos': 'desk' });
    root.appendChild(el('title', {}, [name]));
    var parts = { desk: buildDesk(p), walk: buildWalk(p), sleep: buildSleep(p) };
    POSES.forEach(function (pose) {
      var fig = group('fig', parts[pose], { transform: 'scale(' + S + ')' });
      var cls = 'pose pose-' + pose + (pose === 'desk' ? ' on' : '');
      root.appendChild(group(cls, [fig], { 'aria-hidden': 'true' }));
    });
    return root;
  }

  function setPose(gEl, pose) {
    if (!gEl || POSES.indexOf(pose) < 0) { return; }
    POSES.forEach(function (name) {
      var node = gEl.querySelector('.pose-' + name);
      if (node && name !== pose) { node.classList.remove('on'); }
    });
    var target = gEl.querySelector('.pose-' + pose);
    if (!target) { return; }
    if (pose === 'walk') {
      target.classList.remove('on');
      void target.getBoundingClientRect(); // restart the walk animation
    }
    target.classList.add('on');
    gEl.setAttribute('data-pos', pose);
  }

  function setWalk(gEl, from, to) {
    if (!gEl || !from || !to) { return; }
    var dx = (to.x || 0) - (from.x || 0), dy = (to.y || 0) - (from.y || 0);
    gEl.style.setProperty('--wx', r2(from.x || 0) + 'px');
    gEl.style.setProperty('--wy', r2(from.y || 0) + 'px');
    gEl.style.setProperty('--wdx', r2(dx) + 'px');
    gEl.style.setProperty('--wdy', r2(dy) + 'px');
    gEl.classList.toggle('walk-left', dx < 0);
  }

  window.Agents = { build: build, setPose: setPose, setWalk: setWalk, injectStyles: injectStyles };
})();
