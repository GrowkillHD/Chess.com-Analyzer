/* pieces.js - illustrated SVG chess pieces (replaces text glyphs so every device renders the same pieces).
 * Pieces.html(color, type) -> inline <svg> markup that references a hidden sprite injected below.
 * color: 'w' | 'b'   type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k'                                            */
(function (root) {
  'use strict';
  var BASE = 'M24 80 H76 Q80 80 80 84 V86 Q80 90 76 90 H24 Q20 90 20 86 V84 Q20 80 24 80 Z';

  /* main = filled + outlined shapes, line = stroke-only details, dot = small filled details */
  var SHAPES = {
    p: {
      main: [
        'M50 15 A13 13 0 1 1 49.9 15 Z',
        'M34 47 Q50 41 66 47 Q66 52 60 53 Q67 65 69 80 H31 Q33 65 40 53 Q34 52 34 47 Z',
        BASE
      ],
      line: ['M35 47 Q50 52 65 47']
    },
    r: {
      main: [
        'M25 19 H38 V28 H44 V19 H56 V28 H62 V19 H75 V40 Q75 44 70 44 H30 Q25 44 25 40 Z',
        'M32 44 H68 L65 80 H35 Z',
        BASE
      ],
      line: ['M26 33 H74', 'M33 62 H67']
    },
    n: {
      main: [
        'M32 80 C30 62 34 50 45 42 C38 43 32 47 27 53 C24 56 20 53 21 49 C22 42 28 34 36 28 C38 22 41 18 45 14 L51 20 C56 19 62 20 67 25 C76 33 79 50 75 63 C73 70 72 76 72 80 Z',
        BASE
      ],
      line: ['M44 43 C50 40 54 35 55 29'],
      dot: ['M47 29 m-3 0 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0', 'M27 49 m-1.8 0 a1.8 1.8 0 1 0 3.6 0 a1.8 1.8 0 1 0 -3.6 0']
    },
    b: {
      main: [
        'M50 9 A6 6 0 1 1 49.9 9 Z',
        'M50 18 C66 29 70 43 61 56 H39 C30 43 34 29 50 18 Z',
        'M37 56 H63 Q66 56 66 60 Q66 64 63 64 H37 Q34 64 34 60 Q34 56 37 56 Z',
        'M40 64 H60 C60 72 64 76 68 80 H32 C36 76 40 72 40 64 Z',
        BASE
      ],
      line: ['M52 27 L44 43']
    },
    q: {
      main: [
        'M23 30 L35 56 L40 28 L50 54 L60 28 L65 56 L77 30 L72 72 H28 Z',
        'M28 72 H72 V78 H28 Z',
        BASE
      ],
      dot: [
        'M23 25 m-5 0 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0', 'M40 20 m-5 0 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0',
        'M50 15 m-5 0 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0', 'M60 20 m-5 0 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0',
        'M77 25 m-5 0 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0'
      ],
      dotFill: true
    },
    k: {
      main: [
        'M46 8 H54 V15 H61 V23 H54 V30 H46 V23 H39 V15 H46 Z',
        'M50 30 C70 28 82 42 76 56 C74 62 68 66 67 72 H33 C32 66 26 62 24 56 C18 42 30 28 50 30 Z',
        'M31 72 H69 V79 H31 Z',
        BASE
      ],
      line: ['M33 66 H67', 'M50 30 V44']
    }
  };

  function build() {
    var defs = '<linearGradient id="pgw" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d9d8d2"/></linearGradient>' +
      '<linearGradient id="pgb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#55544f"/><stop offset="1" stop-color="#1e1d1b"/></linearGradient>';
    var syms = '';
    ['w', 'b'].forEach(function (c) {
      var fill = c === 'w' ? 'url(#pgw)' : 'url(#pgb)', ink = c === 'w' ? '#2c2b29' : '#0f0f0e', detail = c === 'w' ? '#2c2b29' : '#b9b7b0';
      Object.keys(SHAPES).forEach(function (t) {
        var s = SHAPES[t], g = '<g fill="' + fill + '" stroke="' + ink + '" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round">';
        s.main.forEach(function (d) { g += '<path d="' + d + '"/>'; });
        g += '</g>';
        if (s.line) { g += '<g fill="none" stroke="' + detail + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">'; s.line.forEach(function (d) { g += '<path d="' + d + '"/>'; }); g += '</g>'; }
        if (s.dot) {
          if (s.dotFill) { g += '<g fill="' + fill + '" stroke="' + ink + '" stroke-width="3" stroke-linejoin="round">'; }
          else { g += '<g fill="' + detail + '">'; }
          s.dot.forEach(function (d) { g += '<path d="' + d + '"/>'; }); g += '</g>';
        }
        if (c === 'b') g += '<path d="M33 76 H67" stroke="#ffffff" stroke-opacity=".16" stroke-width="2" stroke-linecap="round" fill="none"/>';
        syms += '<symbol id="pc-' + c + t + '" viewBox="0 0 100 100">' + g + '</symbol>';
      });
    });
    return '<svg id="piece-sprite" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>' + defs + syms + '</defs></svg>';
  }

  function inject() {
    if (document.getElementById('piece-sprite')) return;
    var d = document.createElement('div'); d.innerHTML = build();
    (document.body || document.documentElement).insertBefore(d.firstChild, (document.body || document.documentElement).firstChild);
  }
  if (document.body) inject(); else document.addEventListener('DOMContentLoaded', inject);

  root.Pieces = {
    html: function (color, type) { return '<svg class="pcs" viewBox="0 0 100 100" aria-hidden="true"><use href="#pc-' + color + type + '"/></svg>'; }
  };
})(typeof self !== 'undefined' ? self : this);
