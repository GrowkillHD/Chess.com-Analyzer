/* icons.js - one shared set of monochrome SVG icons (they inherit the text colour, so they always match the UI).
 * UIIcons.name -> inline <svg> markup. Used instead of colour emoji, which clash with the dark theme. */
(function (root) {
  'use strict';
  var S = 'fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"';
  var svg = function (inner) { return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + inner + '</svg>'; };
  var line = function (d) { return svg('<path d="' + d + '" ' + S + '/>'); };
  var TRI = '<path d="M17.6 6.2v11.6a1 1 0 0 1-1.6.8l-7.9-5.8a1 1 0 0 1 0-1.6L16 5.4a1 1 0 0 1 1.6.8z"/>';
  var BAR_TRI = '<rect x="4.6" y="5" width="2.8" height="14" rx="1.2"/><path d="M19.4 6.2v11.6a1 1 0 0 1-1.6.8l-7.9-5.8a1 1 0 0 1 0-1.6l7.9-5.8a1 1 0 0 1 1.6.8z"/>';
  var SPK = '<path d="M4 9.5v5h3.6l5 4.4V5.1L7.6 9.5H4z" fill="currentColor"/>';

  root.UIIcons = {
    /* transport */
    first: svg(BAR_TRI),
    prev: svg(TRI),
    next: svg('<g transform="translate(24 0) scale(-1 1)">' + TRI + '</g>'),
    last: svg('<g transform="translate(24 0) scale(-1 1)">' + BAR_TRI + '</g>'),
    flip: line('M8 20V5.5M4.5 9 8 5.5 11.5 9M16 4v14.5M12.5 15 16 18.5 19.5 15'),
    /* sound */
    sound: svg(SPK + '<path d="M15.6 9.1a4.2 4.2 0 0 1 0 5.8M18.3 6.4a8 8 0 0 1 0 11.2" ' + S + '/>'),
    soundOff: svg(SPK + '<path d="M16.2 9.6l4.6 4.8M20.8 9.6l-4.6 4.8" ' + S + '/>'),
    /* actions */
    flag: line('M6 21V4M6 5h11.5l-3 3.8 3 3.8H6'),
    draw: line('M5 9h14M5 15h14'),
    undo: line('M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11'),
    bulb: line('M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z'),
    eye: svg('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" ' + S + '/><circle cx="12" cy="12" r="3" ' + S + '/>'),
    retry: line('M20 12a8 8 0 1 1-2.7-6M20 4v5h-5'),
    arrow: line('M5 12h14M13 6l6 6-6 6'),
    back: line('M15 5l-7 7 7 7'),
    close: line('M6 6l12 12M18 6 6 18'),
    check: line('M5 12.5l4.5 4.5L19 7.5'),
    book: svg('<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v15H5.5A1.5 1.5 0 0 0 4 20.5v-15zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v15h5.5a1.5 1.5 0 0 1 1.5 1.5v-15z" ' + S + '/>'),
    target: svg('<circle cx="12" cy="12" r="8.5" ' + S + '/><circle cx="12" cy="12" r="4.5" ' + S + '/><circle cx="12" cy="12" r="1" fill="currentColor"/>'),
    skip: svg('<g transform="translate(24 0) scale(-1 1)">' + BAR_TRI + '</g>'),
    /* analyze dock */
    pgn: svg('<path d="M7 2.8h7.2l5 5V19a2.2 2.2 0 0 1-2.2 2.2H7A2.2 2.2 0 0 1 4.8 19V5A2.2 2.2 0 0 1 7 2.8z" fill="#eceae8"/><path d="M14.2 2.8v3.6a1.4 1.4 0 0 0 1.4 1.4h3.6z" fill="#bdbab5"/><path d="M8.2 12.2h7.6M8.2 15.2h7.6M8.2 18h4.6" stroke="#2b2825" stroke-width="1.7" stroke-linecap="round"/>'),
    coach: svg('<rect x="3" y="13" width="4.6" height="8" rx="1.2" fill="#45a04e"/><rect x="9.7" y="8" width="4.6" height="13" rx="1.2" fill="#62c466"/><rect x="16.4" y="3" width="4.6" height="18" rx="1.2" fill="#79e771"/>'),
    an: svg('<g fill="#eceae8"><circle cx="4.6" cy="6.2" r="1.7"/><circle cx="4.6" cy="12" r="1.7"/><circle cx="4.6" cy="17.8" r="1.7"/><rect x="8.4" y="5" width="12.6" height="2.4" rx="1.2"/><rect x="8.4" y="10.8" width="12.6" height="2.4" rx="1.2"/><rect x="8.4" y="16.6" width="12.6" height="2.4" rx="1.2"/></g>')
  };
  /* "icon + label" helper for buttons */
  root.UIIcons.label = function (icon, text) { return '<span class="bi" aria-hidden="true">' + root.UIIcons[icon] + '</span><span class="bt">' + text + '</span>'; };
})(typeof self !== 'undefined' ? self : this);
