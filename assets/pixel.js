/* NIGHT OPS ROOM — pixel engine.
   Tiny canvas toolkit: fixed logical resolution, nearest-neighbour scaling,
   sprite art authored as character grids. No images, no dependencies. */

(function () {
  'use strict';

  var W = 480, H = 320, TILE = 16;

  /* Deterministic PRNG so texture noise is stable between frames. */
  function rng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function canvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    return { el: c, ctx: ctx };
  }

  /**
   * Sprite from character rows.
   *   sprite(['..aa..', '.abba.'], { a: '#fff', b: '#000' })
   * '.' or ' ' = transparent. All rows must be the same length.
   */
  function sprite(rows, palette) {
    var h = rows.length, w = rows[0].length;
    var c = canvas(w, h);
    for (var y = 0; y < h; y++) {
      var row = rows[y];
      if (row.length !== w) { throw new Error('sprite row ' + y + ' width mismatch'); }
      for (var x = 0; x < w; x++) {
        var ch = row[x];
        var col = palette[ch];
        if (!col) { continue; }
        c.ctx.fillStyle = col;
        c.ctx.fillRect(x, y, 1, 1);
      }
    }
    return c.el;
  }

  /** Blit a sprite with optional horizontal flip. Coordinates are logical pixels. */
  function draw(ctx, spr, x, y, flip) {
    x = Math.round(x); y = Math.round(y);
    if (!flip) { ctx.drawImage(spr, x, y); return; }
    ctx.save();
    ctx.translate(x + spr.width, y);
    ctx.scale(-1, 1);
    ctx.drawImage(spr, 0, 0);
    ctx.restore();
  }

  function fill(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  /** 1px dithered texture block, stable per seed. */
  function speckle(ctx, x, y, w, h, color, seed, density) {
    var r = rng(seed), step = 1 / (density || 0.12);
    ctx.fillStyle = color;
    for (var i = 0; i < w * h; i++) {
      if (r() * step > 1) { continue; }
      var px = i % w, py = (i - px) / w;
      ctx.fillRect(x + px, y + py, 1, 1);
    }
  }

  /** Soft 1px drop shadow under furniture footprints. */
  function shadow(ctx, x, y, w, h, alpha) {
    ctx.fillStyle = 'rgba(0,0,0,' + (alpha || 0.35) + ')';
    ctx.fillRect(x, y + h - 1, w, 1);
    ctx.fillRect(x + w - 1, y + 2, 1, h - 2);
  }

  window.PX = {
    W: W, H: H, TILE: TILE,
    canvas: canvas, sprite: sprite, draw: draw, fill: fill,
    speckle: speckle, shadow: shadow, rng: rng
  };
}());
