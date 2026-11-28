/* CCBoard - interactive chess board (click-to-move + drag, legal-move dots, promotion picker, arrows, badges).
 * Same look as the analysis board (shares its CSS classes). Needs chess.js. */
(function (root) {
  'use strict';
  var GL = { p: '♟︎', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' };
  var FILES = 'abcdefgh';

  function CCBoard(host, opts) {
    opts = opts || {};
    this.host = host;
    host.innerHTML = '<div class="boardwrap"><div class="board"></div><svg class="arrows" viewBox="0 0 8 8"></svg><div class="promo" hidden></div></div>';
    this.wrap = host.firstChild;
    this.el = this.wrap.querySelector('.board');
    this.svg = this.wrap.querySelector('svg');
    this.promoEl = this.wrap.querySelector('.promo');
    this.fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    this.flip = false; this.last = null; this.badges = {}; this.arrows = []; this.marks = {};
    this.turnColor = null;               // 'w' | 'b' | 'both' | null  (who may move with the mouse)
    this.onMove = opts.onMove || function () { };
    this.sel = null; this.targets = [];
    this.drag = null;
    this._bind();
    this.paint();
  }

  CCBoard.prototype.set = function (fen, o) {
    o = o || {};
    var oldFen = this.fen, last = o.last, motion = null;
    if (oldFen && oldFen !== fen && last && last.length === 2 && o.animate !== false) {
      try {
        var oldGame = new Chess(oldFen), newGame = new Chess(fen);
        var oldFrom = oldGame.get(last[0]), oldTo = oldGame.get(last[1]);
        var newFrom = newGame.get(last[0]), newTo = newGame.get(last[1]);
        if (oldFrom && !newFrom && newTo && newTo.color === oldFrom.color) {
          motion = { from: last[0], to: last[1] };
        } else if (oldTo && !newTo && newFrom && newFrom.color === oldTo.color) {
          motion = { from: last[1], to: last[0] };
        }
      } catch (e) { motion = null; }
    }
    this.fen = fen;
    if ('last' in o) this.last = o.last;
    if ('flip' in o) this.flip = !!o.flip;
    if ('badges' in o) this.badges = o.badges || {};
    if ('arrows' in o) this.arrows = o.arrows || [];
    if ('marks' in o) this.marks = o.marks || {};
    this.sel = null; this.targets = []; this.closePromo();
    this.paint();
    if (motion) this.animateMove(motion.from, motion.to);
  };

  CCBoard.prototype.animateMove = function (from, to) {
    var start = this.el.querySelector('.sq[data-s="' + from + '"]');
    var end = this.el.querySelector('.sq[data-s="' + to + '"]');
    var piece = end && end.querySelector('.pc');
    if (!start || !end || !piece || typeof piece.animate !== 'function') return;
    var a = start.getBoundingClientRect(), b = end.getBoundingClientRect();
    var dx = a.left + a.width / 2 - (b.left + b.width / 2);
    var dy = a.top + a.height / 2 - (b.top + b.height / 2);
    piece.animate(
      [{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'translate(0,0)' }],
      { duration: 500, easing: 'cubic-bezier(.2,.72,.28,1)', fill: 'none' }
    );
  };
  CCBoard.prototype.setFlip = function (f) { this.flip = !!f; this.paint(); };
  CCBoard.prototype.setArrows = function (a) { this.arrows = a || []; this.paintArrows(); };
  CCBoard.prototype.setMarks = function (m) { this.marks = m || {}; this.paint(); };
  CCBoard.prototype.setBadges = function (b) { this.badges = b || {}; this.paint(); };
  CCBoard.prototype.setTurn = function (t) { this.turnColor = t; if (!t) { this.sel = null; this.targets = []; } this.paint(); };

  CCBoard.prototype.pt = function (sq) { // centre of a square in the 8x8 viewBox
    var f = FILES.indexOf(sq[0]), r = 8 - +sq[1];
    if (this.flip) { f = 7 - f; r = 7 - r; }
    return [f + .5, r + .5];
  };

  CCBoard.prototype.paint = function () {
    var g = new Chess(this.fen), bd = g.board(), html = '', i, self = this;
    var chk = g.in_check() ? this._kingSq(bd, g.turn()) : null, last = this.last;
    for (i = 0; i < 64; i++) {
      var r = this.flip ? 7 - (i >> 3) : i >> 3, f = this.flip ? 7 - (i & 7) : i & 7, p = bd[r][f], sq = FILES[f] + (8 - r);
      var cls = 'sq ' + ((r + f) % 2 ? 'd' : 'l');
      if (last && (last[0] === sq || last[1] === sq)) cls += ' hl';
      if (this.sel === sq) cls += ' sel';
      if (this.targets.indexOf(sq) >= 0) cls += p ? ' lc' : ' lm';
      if (chk === sq) cls += ' chk';
      if (this.marks[sq]) cls += ' mk-' + this.marks[sq];
      html += '<div class="' + cls + '" data-s="' + sq + '">' + ((i & 7) === 0 ? '<i class="r">' + (8 - r) + '</i>' : '') + (i >> 3 === 7 ? '<i class="f">' + FILES[f] + '</i>' : '') +
        (p ? '<span class="pc ' + (p.color === 'w' ? 'w' : 'k') + (this.drag && this.drag.from === sq && this.drag.active ? ' ghosted' : '') + '">' + Pieces.html(p.color, p.type) + '</span>' : '') +
        (this.badges[sq] ? '<span class="badge' + (/res/.test(this.badges[sq].cls || '') ? ' res' : '') + '">' + this.badges[sq].html + '</span>' : '') + '</div>';
    }
    this.el.innerHTML = html;
    this.paintArrows();
  };

  CCBoard.prototype._kingSq = function (bd, c) {
    for (var r = 0; r < 8; r++) for (var f = 0; f < 8; f++) { var p = bd[r][f]; if (p && p.type === 'k' && p.color === c) return FILES[f] + (8 - r); }
    return null;
  };

  CCBoard.prototype.paintArrows = function () {
    var out = '', self = this;
    this.arrows.forEach(function (a) {
      var p = self.pt(a.from), q = self.pt(a.to), dx = q[0] - p[0], dy = q[1] - p[1], len = Math.sqrt(dx * dx + dy * dy) || 1;
      var ux = dx / len, uy = dy / len, hl = .34, hw = .3, bx = q[0] - ux * hl, by = q[1] - uy * hl, col = a.color || '#81b64c';
      out += '<line x1="' + p[0] + '" y1="' + p[1] + '" x2="' + bx + '" y2="' + by + '" stroke="' + col + '" stroke-width=".17" stroke-opacity=".85" stroke-linecap="round"/>' +
        '<polygon points="' + q[0] + ',' + q[1] + ' ' + (bx - uy * hw / 2 * 1.2) + ',' + (by + ux * hw / 2 * 1.2) + ' ' + (bx + uy * hw / 2 * 1.2) + ',' + (by - ux * hw / 2 * 1.2) + '" fill="' + col + '" fill-opacity=".9"/>';
    });
    this.svg.innerHTML = out;
  };

  /* ---------- input ---------- */
  CCBoard.prototype.sqAt = function (x, y) {
    var r = this.el.getBoundingClientRect(), f = Math.floor((x - r.left) / r.width * 8), rk = Math.floor((y - r.top) / r.height * 8);
    if (f < 0 || f > 7 || rk < 0 || rk > 7) return null;
    if (this.flip) { f = 7 - f; rk = 7 - rk; }
    return FILES[f] + (8 - rk);
  };
  CCBoard.prototype.legalFrom = function (sq) {
    var g = new Chess(this.fen);
    return g.moves({ square: sq, verbose: true });
  };
  CCBoard.prototype.canMove = function (piece) {
    if (!this.turnColor || !piece) return false;
    var g = new Chess(this.fen);
    if (piece.color !== g.turn()) return false;
    return this.turnColor === 'both' || this.turnColor === piece.color;
  };
  CCBoard.prototype.select = function (sq) {
    this.sel = sq; this.targets = sq ? this.legalFrom(sq).map(function (m) { return m.to; }) : [];
    this.paint();
  };
  CCBoard.prototype.tryMove = function (from, to) {
    var mv = this.legalFrom(from).filter(function (m) { return m.to === to; });
    if (!mv.length) return false;
    if (mv[0].promotion || /p/.test(mv[0].flags)) { this.askPromo(from, to); return true; }
    this.sel = null; this.targets = []; this.paint();
    this.onMove(from, to, undefined);
    return true;
  };
  CCBoard.prototype.askPromo = function (from, to) {
    var self = this, g = new Chess(this.fen), col = g.turn(), f = FILES.indexOf(to[0]), top = (to[1] === '8') !== this.flip;
    var cf = this.flip ? 7 - f : f, html = '';
    ['q', 'n', 'r', 'b'].forEach(function (t, i) {
      html += '<button data-p="' + t + '" style="left:' + (cf * 12.5) + '%;top:' + ((top ? i : 7 - i) * 12.5) + '%"><span class="pc ' + (col === 'w' ? 'w' : 'k') + '">' + Pieces.html(col, t) + '</span></button>';
    });
    this.promoEl.innerHTML = '<div class="pshade"></div>' + html;
    this.promoEl.hidden = false;
    this._promo = { from: from, to: to };
    this.promoEl.onclick = function (e) {
      var b = e.target.closest('button[data-p]');
      var pr = self._promo; self.closePromo();
      if (b && pr) { self.sel = null; self.targets = []; self.paint(); self.onMove(pr.from, pr.to, b.dataset.p); }
      else { self.sel = null; self.targets = []; self.paint(); }
    };
  };
  CCBoard.prototype.closePromo = function () { this.promoEl.hidden = true; this.promoEl.innerHTML = ''; this._promo = null; };

  CCBoard.prototype._bind = function () {
    var self = this, el = this.el;
    el.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button !== 0) return;
      var sq = self.sqAt(e.clientX, e.clientY); if (!sq) return;
      var g = new Chess(self.fen), piece = g.get(sq);
      if (self.sel && self.targets.indexOf(sq) >= 0) { self.tryMove(self.sel, sq); self.drag = null; return; }
      if (self.canMove(piece)) {
        self.select(sq);
        self.drag = { from: sq, piece: piece, sx: e.clientX, sy: e.clientY, active: false, id: e.pointerId };
        try { el.setPointerCapture(e.pointerId); } catch (x) { }
      } else if (self.sel) { self.sel = null; self.targets = []; self.paint(); }
    });
    el.addEventListener('pointermove', function (e) {
      var d = self.drag; if (!d || d.id !== e.pointerId) return;
      if (!d.active && Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 5) {
        d.active = true;
        var ghost = document.createElement('div'); ghost.className = 'dragghost pc ' + (d.piece.color === 'w' ? 'w' : 'k');
        ghost.innerHTML = Pieces.html(d.piece.color, d.piece.type); ghost.style.width = ghost.style.height = (el.getBoundingClientRect().width / 8) + 'px';
        document.body.appendChild(ghost); d.ghost = ghost; self.paint();
      }
      if (d.active && d.ghost) { d.ghost.style.left = e.clientX + 'px'; d.ghost.style.top = e.clientY + 'px'; }
    });
    var end = function (e) {
      var d = self.drag; if (!d || d.id !== e.pointerId) return;
      self.drag = null; if (d.ghost) d.ghost.remove();
      if (d.active) {
        var to = self.sqAt(e.clientX, e.clientY);
        if (to && to !== d.from && self.targets.indexOf(to) >= 0) self.tryMove(d.from, to);
        else { self.sel = null; self.targets = []; self.paint(); }
      }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  };

  root.CCBoard = CCBoard;
})(typeof self !== 'undefined' ? self : this);
