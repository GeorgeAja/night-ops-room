/* NIGHT OPS ROOM — agent sprites.
   All art is authored as character grids and rasterised by PX.sprite.
   Legend (shared by every grid):
     .  transparent
     h  hair            #2A2233     H  hair highlight   #4A3B58
     s  skin            #F2D8C0     S  skin outline     #CFAE94
     e  eye / lash line #15151C     f  shoes            #15151C
     c  clothing base   per agent   C  clothing outline per agent (1px, left edge)
     a  accent stripe   exactly opts.accent
     p  pillow / sheet  #E8E4D8     P  pillow outline   #BDB6A6
     b  blanket         #3C4A63     B  blanket outline  #2E3A4F
     z  zzz glyph       #ECECF2
   Requires assets/pixel.js (window.PX). Exposes window.Sprites only. */

(function () {
  'use strict';

  var CLOTH = {
    titan: { c: '#2B2540', C: '#1C1829' },
    viper: { c: '#232C1A', C: '#161D10' }
  };
  var ACCENT = { titan: '#8B7BFF', viper: '#A8E85C' };

  function palette(agentId, accent) {
    var cloth = CLOTH[agentId] || CLOTH.titan;
    return {
      h: '#2A2233', H: '#4A3B58',
      s: '#F2D8C0', S: '#CFAE94',
      e: '#15151C', f: '#15151C',
      c: cloth.c, C: cloth.C,
      a: accent,
      p: '#E8E4D8', P: '#BDB6A6',
      b: '#3C4A63', B: '#2E3A4F'
    };
  }

  /* Size guard: fail loudly with the sprite name before PX.sprite does. */
  function grid(name, rows, w, h) {
    if (rows.length !== h) { throw new Error(name + ': expected ' + h + ' rows'); }
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].length !== w) { throw new Error(name + ': row ' + i + ' is not ' + w + ' wide'); }
    }
    return rows;
  }

  /* Shared upper body (rows 0-8) of the front-facing standing figure. */
  var HEAD_FRONT = [
    '...hhhh...', //  0 hair crown
    '..hHHHHh..', //  1 highlight row
    '..hhhhhh..', //  2
    '..Ssssss..', //  3 forehead
    '..Sesses..', //  4 eyes
    '...Ssss...', //  5 chin
    '..Cccccc..', //  6 collar
    '.CCaaaaac.', //  7 accent stripe across chest
    '.CCcccccc.'  //  8 sleeves + torso
  ];

  /* stand: 10x16, facing down, feet on row 15. */
  var STAND = HEAD_FRONT.concat([
    '.CCcccccc.', //  9
    '.SCcccccs.', // 10 hands at the sides
    '..Cccccc..', // 11 hips
    '...CcCc...', // 12 legs
    '...CcCc...', // 13
    '...CcCc...', // 14
    '...ffff...'  // 15 shoes
  ]);

  /* walk A: 10x16. "Left/right" are the character's own (facing the viewer, so the
     character's left foot is on screen right). Left foot forward -> it reaches row 15,
     the trailing right foot is lifted to row 14. The opposite (right) arm swings
     forward: its hand drops 1px to row 11, the left hand rises 1px to row 9. */
  var WALK_A = HEAD_FRONT.concat([
    '.CCcccccs.', //  9 left hand (screen right) raised 1px
    '.CCccccc..', // 10
    '.SCccccc..', // 11 right hand (screen left) lowered 1px
    '...CcCc...', // 12
    '...CcCc...', // 13
    '...ffCc...', // 14 right foot lifted
    '.....ff...'  // 15 left foot forward
  ]);

  /* walk B: mirror of A — right foot forward, arm swing swapped. */
  var WALK_B = HEAD_FRONT.concat([
    '.SCcccccc.', //  9 right hand (screen left) raised 1px
    '..Ccccccc.', // 10
    '..Ccccccs.', // 11 left hand (screen right) lowered 1px
    '...CcCc...', // 12
    '...CcCc...', // 13
    '...Ccff...', // 14 left foot lifted
    '...ff.....'  // 15 right foot forward
  ]);

  /* sit: 10x14, back view at the desk — hair cap, shoulders, accent stripe across
     the upper back, arms hanging at the sides. Legs are hidden by the chair overlay. */
  var SIT = [
    '...hhhh...', //  0 hair cap
    '..hHHHHh..', //  1 highlight row
    '..hhhhhh..', //  2
    '..hhhhhh..', //  3
    '..Shhhhs..', //  4 ears
    '...Ssss...', //  5 nape
    '.Cccccccc.', //  6 shoulders
    '.Caaaaaac.', //  7 accent stripe across the upper back
    '.CCcccccc.', //  8 arms at the sides
    '.CCcccccc.', //  9
    '.CCcccccc.', // 10
    '.SCcccccs.', // 11 hands
    '..Cccccc..', // 12
    '..CCCCCC..'  // 13 seat line
  ];

  /* sleep: 22x12. Pillow cols 0-7 with the head on it (hair toward the left edge,
     one closed eye line), shoulder peeking at col 7, then the folded sheet edge (p)
     and accent hem (a) crossing the body, then the blanket to col 20. */
  var SLEEP = [
    '......................', //  0
    '.Pppppp.paBbbbbbbbbbb.', //  1
    'PpppppppppaBbbbbbbbbbb.'.slice(0, 0) || 'PpppppppPaBbbbbbbbbbb.'.replace('PpppppppPa', 'Pppppppppa'), //  2
    'PphHsspppaBbbbbbbbbbb.', //  3 hair + forehead
    'PhHsssspPaBbbbBbbbbbb.'.replace('pPa', 'ppa'), //  4
    'PhHseescpaBbbbbBbbbbb.', //  5 closed eye line
    'PhHssscc' + 'paBbbbbbbbbbb.', //  6
    'PphHssCcpaBbbbbbbBbbb.', //  7 shoulder
    'PpphhpCcpaBbbbbbbbBbb.', //  8
    'PppppppCpaBbbbbbbbbbb.', //  9
    '.PPPPPP.paBBBBBBBBBBB.', // 10 blanket hem
    '......................'  // 11
  ];

  /* zzz: 12x10, a large z top-right stacked over a small z bottom-left. */
  var ZZZ = [
    '......zzzzz.', // 0
    '.........z..', // 1
    '........z...', // 2
    '.......z....', // 3
    '......zzzzz.', // 4
    '............', // 5
    'zzzz........', // 6
    '..z.........', // 7
    '.z..........', // 8
    'zzzz........'  // 9
  ];

  function make(name, rows, w, h, pal) {
    return window.PX.sprite(grid(name, rows, w, h), pal);
  }

  var cache = {};

  function build(agentId, opts) {
    var accent = (opts && opts.accent) || ACCENT[agentId] || ACCENT.titan;
    var key = agentId + '|' + accent;
    if (cache[key]) { return cache[key]; }
    var pal = palette(agentId, accent);
    cache[key] = {
      stand: make('stand', STAND, 10, 16, pal),
      walk: [make('walkA', WALK_A, 10, 16, pal), make('walkB', WALK_B, 10, 16, pal)],
      sit: make('sit', SIT, 10, 14, pal),
      sleep: make('sleep', SLEEP, 22, 12, pal)
    };
    return cache[key];
  }

  window.Sprites = {
    build: build,
    zzz: make('zzz', ZZZ, 12, 10, { z: '#ECECF2' })
  };
}());
