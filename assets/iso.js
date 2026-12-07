/* NIGHT OPS ROOM — isometric projection + SVG primitive builders.
   Exposes window.ISO only. Classic script, no modules. */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var S = 1.35, OX = 564, OY = 232;

  /** World (x, y, z) -> screen [sx, sy]. */
  function iso(x, y, z) {
    return [
      OX + (x - y) * 0.866 * S,
      OY + (x + y) * 0.5 * S - (z || 0) * S
    ];
  }

  /** Namespace-aware element factory. children: node | string | array. */
  function el(tag, attrs, children) {
    var node = document.createElementNS(NS, tag);
    var k;
    if (attrs) {
      for (k in attrs) {
        if (Object.prototype.hasOwnProperty.call(attrs, k) && attrs[k] != null) {
          node.setAttribute(k, String(attrs[k]));
        }
      }
    }
    appendKids(node, children);
    return node;
  }

  function appendKids(node, children) {
    if (children == null) { return; }
    var list = Array.isArray(children) ? children : [children];
    list.forEach(function (c) {
      if (c == null) { return; }
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
  }

  function fmt(n) { return Math.round(n * 100) / 100; }

  /** Polygon from projected screen points [[sx,sy],...]. No strokes. */
  function poly(points, fill, attrs) {
    var a = { points: points.map(function (p) { return fmt(p[0]) + ',' + fmt(p[1]); }).join(' '),
              fill: fill || '#000' };
    var k;
    if (attrs) { for (k in attrs) { if (Object.prototype.hasOwnProperty.call(attrs, k)) { a[k] = attrs[k]; } } }
    return el('polygon', a);
  }

  /** Arbitrary 4-point face in world coords. */
  function quad3(a, b, c, d, fill, attrs) {
    return poly([a, b, c, d].map(function (p) { return iso(p[0], p[1], p[2]); }), fill, attrs);
  }

  /** Lighten (amt > 0) or darken (amt < 0) a #rrggbb colour by a fraction. */
  function shade(hex, amt) {
    var h = hex.replace('#', '');
    if (h.length === 3) { h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; }
    var out = [0, 2, 4].map(function (i) {
      var v = parseInt(h.substr(i, 2), 16);
      v = amt >= 0 ? v + (255 - v) * amt : v * (1 + amt);
      v = Math.max(0, Math.min(255, Math.round(v)));
      return (v < 16 ? '0' : '') + v.toString(16);
    });
    return '#' + out.join('');
  }

  /** Normalise colours: string base -> {top, left, right} two-step shading. */
  function faceColors(colors) {
    if (typeof colors === 'string') {
      return { top: shade(colors, 0.12), right: colors, left: shade(colors, -0.28) };
    }
    return colors;
  }

  /**
   * Box from (x,y,z) with size w (x), d (y), h (z).
   * leftFace = plane y+d (screen front-left, darkest), rightFace = plane x+w (mid).
   * Returns [leftFace, topFace, rightFace].
   */
  function cuboid(x, y, z, w, d, h, colors) {
    var c = faceColors(colors);
    var x2 = x + w, y2 = y + d, z2 = z + h;
    var left = quad3([x, y2, z], [x2, y2, z], [x2, y2, z2], [x, y2, z2], c.left);
    var top = quad3([x, y, z2], [x2, y, z2], [x2, y2, z2], [x, y2, z2], c.top);
    var right = quad3([x2, y, z], [x2, y2, z], [x2, y2, z2], [x2, y, z2], c.right);
    return [left, top, right];
  }

  window.ISO = {
    S: S, OX: OX, OY: OY,
    iso: iso, el: el, poly: poly, cuboid: cuboid, quad3: quad3, shade: shade
  };
}());
