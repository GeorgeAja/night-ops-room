# SPEC-INTERFACES.md — binding contracts for NIGHT OPS ROOM

The project is built in separate passes, so these signatures are contractual. Read CLAUDE.md for
geometry, palette and behaviour; this file only fixes the module surface.

```js
// assets/iso.js
window.ISO = {
  S: 1.55, OX: 640, OY: 150,
  iso(x, y, z),                       // -> [sx, sy]
  el(tag, attrs, children),           // -> SVGElement (namespace-aware)
  poly(points, fill, attrs),          // -> SVGElement from projected points [[sx,sy],...]
  cuboid(x, y, z, w, d, h, colors),   // -> SVGElement[]  [leftFace, topFace, rightFace]
  quad3(a, b, c, d, fill, attrs)      // a..d: [x,y,z] world -> SVGElement
};

// assets/scene.js
window.Scene = {
  build(svgRoot),   // draws the room into <svg>, returns {
                    //   anchors: { titan:{ desk:{x,y}, bed:{x,y} }, viper:{ desk:{x,y}, bed:{x,y} } },
                    //   nodes:   { rain, clockHour, clockMinute, glowTitan, glowViper, windowSky }
                    // }
};

// assets/agents.js
window.Agents = {
  build(id, { accent, clothing }),  // -> SVGGElement.agent[data-agent=id] containing
                                    //    g.pose.pose-desk | g.pose.pose-walk | g.pose.pose-sleep (only one .on)
  setPose(gEl, pose),               // 'desk' | 'walk' | 'sleep'
  setWalk(gEl, from, to)            // {x,y} in SVG units -> --wx/--wy/--wdx/--wdy css props
};

// assets/presence.js
window.Presence = {
  init(handlers),                   // { onAgent(id, state), onConnection(kind) }
  states(),                         // { titan:{ mode:'online'|'offline'|'unknown',
                                    //            override:'auto'|'online'|'offline', data:{...}|null }, viper:{...} }
  setOverride(id, mode),            // 'auto' | 'online' | 'offline'
  refresh(),
  connection()                      // 'live' | 'static'
};

// assets/app.js — no exports; wires DOM on DOMContentLoaded.
```

Rules that apply to every file:
- Classic scripts, no modules, no bundler, no CDN, no image assets, no web fonts.
- Only the five namespaces above may leak to `window`.
- Each file must be standalone-parseable: no top-level references to another file's symbols
  except through the documented globals, and only inside functions.
