/* PuzzleView - tactics trainer. Every puzzle in PUZZLE_DATA was generated and verified with Stockfish 19.
 * Puzzle format: {id, fen, moves:[uci...], rating, themes[]}; moves[0] is the opponent's move that sets it up,
 * then you and the opponent alternate, and the last move is yours. */
(function (root) {
  'use strict';
  var LS_R = 'cc_prating', LS_S = 'cc_pstats', LS_D = 'cc_psolved';
  var TH = {
    mate: ['Checkmate', 'Find the move that ends the game.'], mateIn1: ['Mate in 1', 'One move delivers checkmate.'], mateIn2: ['Mate in 2', 'Checkmate in two moves — the first one is forcing.'], mateIn3: ['Mate in 3', 'A forced mating sequence of three moves.'],
    oneMove: ['One-move tactic', 'A single accurate move wins material or a decisive advantage.'], advantage: ['Advantage', 'Find the move that gives you a clear edge.'],
    long: ['Long puzzle', 'The win takes several accurate moves — keep checking every reply.'], quietMove: ['Quiet move', 'The key move is not a check or a capture, so it is easy to miss.']
  };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var uci = function (m) { return { from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }; };

  function PuzzleView(host) {
    this.host = host; this.active = false; this.data = (root.PUZZLE_DATA || []).slice();
    this.rating = +(localStorage.getItem(LS_R) || 800); this.stats = { solved: 0, failed: 0, streak: 0 };
    try { this.stats = Object.assign(this.stats, JSON.parse(localStorage.getItem(LS_S) || '{}')); } catch (e) { }
    try { this.seen = JSON.parse(localStorage.getItem(LS_D) || '{}') || {}; } catch (e) { this.seen = {}; }
    this.p = null; this.g = null; this.idx = 0; this.state = 'idle'; this.failed = false; this.hinted = false; this.me = 'w'; this.delta = null; this.tk = 0; this.timers = [];
    this.build();
  }
  var P = PuzzleView.prototype;
  P.r = function (n) { return this.host.querySelector('[data-r="' + n + '"]'); };
  P.later = function (fn, ms) { var self = this, t = setTimeout(function () { fn.call(self); }, ms); this.timers.push(t); return t; };
  P.clear = function () { this.timers.forEach(clearTimeout); this.timers = []; };

  P.build = function () {
    var self = this, I = function (n, t) { return root.UIIcons ? UIIcons.label(n, t) : t; };
    this.host.innerHTML =
      '<div class="left"><div class="pl" data-r="top"></div><div class="brow"><div class="bar" style="visibility:hidden"></div><div data-r="board"></div></div><div class="pl" data-r="bot"></div></div>' +
      '<div class="right"><div class="phead"><span class="pico">🧩</span><b>Puzzles</b><span class="psub" data-r="sub"></span></div>' +
      '<div class="pbody">' +
      '<div class="pz-rate"><div><div class="big" data-r="rate"></div><small>Your puzzle rating</small></div><div class="delta" data-r="delta"></div></div>' +
      '<div class="pz-status" data-r="status"></div>' +
      '<div class="pz-tags" data-r="tags"></div><div class="pz-explain" data-r="explain"></div>' +
      '<div class="pz-btns"><button class="pri" data-r="next">' + I('arrow', 'Next puzzle') + '</button><button data-r="hint">' + I('bulb', 'Hint') + '</button><button data-r="sol">' + I('eye', 'Solution') + '</button><button data-r="retry">' + I('retry', 'Retry') + '</button><button data-r="rev">Analyze</button></div>' +
      '<div class="pz-stats"><div><b data-r="s1">0</b><small>Solved</small></div><div><b data-r="s2">0</b><small>Failed</small></div><div><b data-r="s3">0</b><small>Streak</small></div></div>' +
      '<div class="pz-explain" data-r="foot"></div>' +
      '</div></div>';
    this.board = new CCBoard(this.r('board'), { onMove: function (f, t, pr) { self.userMove(f, t, pr); } });
    this.r('next').onclick = function () { self.next(); };
    this.r('hint').onclick = function () { self.hint(); };
    this.r('sol').onclick = function () { self.solution(); };
    this.r('retry').onclick = function () { self.start(self.p); };
    this.r('rev').onclick = function () { self.review(); };
    this.r('foot').textContent = this.data.length + ' puzzles, each generated and verified by Stockfish 19. Difficulty ratings are estimates and your rating is kept in this browser only.';
    this.paintStats();
    if (this.data.length) this.next(); else this.status('', 'No puzzles found', 'puzzles-data.js is missing.');
  };

  P.pick = function () {
    var self = this, pool = this.data.filter(function (p) { return !self.seen[p.id]; });
    if (!pool.length) { this.seen = {}; localStorage.setItem(LS_D, '{}'); pool = this.data.slice(); }
    pool.sort(function (a, b) { return Math.abs(a.rating - self.rating) - Math.abs(b.rating - self.rating); });
    var top = pool.slice(0, Math.min(6, pool.length)); return top[Math.floor(Math.random() * top.length)];
  };
  P.next = function () { this.start(this.pick()); };

  P.start = function (p) {
    if (!p) return;
    this.clear(); this.tk++; this.p = p; this.g = new Chess(p.fen); this.idx = 0; this.failed = false; this.hinted = false; this.delta = null; this.state = 'setup'; this.done = false;
    var first = uci(p.moves[0]); this.me = this.g.turn() === 'w' ? 'b' : 'w';
    this.board.set(p.fen, { flip: this.me === 'b', last: null, badges: {}, arrows: [], marks: {} }); this.board.setTurn(null);
    this.paintAll(); this.status('', 'Get ready…', 'Your opponent is about to move.');
    var tk = this.tk;
    this.later(function () {
      if (tk !== this.tk) return;
      var m = this.g.move(first); this.idx = 1; this.sound(m);
      this.board.set(this.g.fen(), { last: [m.from, m.to], flip: this.me === 'b', badges: {}, arrows: [] });
      this.state = 'play'; this.board.setTurn(this.me); this.yourTurn();
    }, 650);
  };
  P.sound = function (m) { if (root.playSound && m) playSound(moveKind(m)); };
  P.yourTurn = function () {
    var left = Math.ceil((this.p.moves.length - this.idx) / 2);
    this.status('', 'Your turn', 'Find the best move for ' + (this.me === 'w' ? 'White' : 'Black') + (left > 1 ? ' (' + left + ' moves to find)' : '') + '.');
  };

  P.userMove = function (from, to, promo) {
    if (this.state !== 'play') return;
    var want = uci(this.p.moves[this.idx]), g2 = new Chess(this.g.fen()), mv = g2.move({ from: from, to: to, promotion: promo }), self = this, tk = this.tk;
    if (!mv) return;
    var exact = want.from === from && want.to === to && (!want.promotion || want.promotion === promo);
    var altMate = !exact && /#$/.test(mv.san);                 // any checkmate is as good as the planned one
    if (!exact && !altMate) {
      this.fail(); this.sound(mv); this.board.set(g2.fen(), { last: [from, to], flip: this.me === 'b', badges: { [to]: { html: ico('blun') } } });
      this.state = 'wrong'; this.board.setTurn(null); if (root.playSound) playSound('bad');
      this.status('bad', 'That’s not it', mv.san + ' is not the best move here. Try again!');
      this.later(function () { if (tk !== this.tk) return; this.board.set(this.g.fen(), { last: this.lastMove(), flip: this.me === 'b', badges: {} }); this.state = 'play'; this.board.setTurn(this.me); this.yourTurn(); }, 1100);
      return;
    }
    this.g.move({ from: from, to: to, promotion: promo }); this.idx = altMate ? this.p.moves.length : this.idx + 1; this.sound(mv);
    this.board.set(this.g.fen(), { last: [from, to], flip: this.me === 'b', badges: { [to]: { html: ico('best') } } });
    if (this.idx >= this.p.moves.length) return this.win();
    this.state = 'reply'; this.board.setTurn(null); this.status('good', 'Best move!', 'Keep going…');
    this.later(function () {
      if (tk !== this.tk) return;
      var r = this.g.move(uci(this.p.moves[this.idx])); this.idx++; this.sound(r);
      this.board.set(this.g.fen(), { last: [r.from, r.to], flip: this.me === 'b', badges: {} });
      this.state = 'play'; this.board.setTurn(this.me); this.yourTurn();
    }, 550);
  };
  P.lastMove = function () { var h = this.g.history({ verbose: true }), m = h[h.length - 1]; return m ? [m.from, m.to] : null; };

  P.fail = function () {
    if (this.failed) return; this.failed = true;
    this.stats.failed++; this.stats.streak = 0; this.applyRating(false); this.paintStats();
  };
  P.applyRating = function (win) {
    if (this.delta != null) return;
    var E = 1 / (1 + Math.pow(10, (this.rating - this.p.rating) / 400)), d = Math.round(32 * ((win ? 1 : 0) - E));
    if (win && d < 1) d = 1; this.delta = d; this.rating = Math.max(100, this.rating + d);
    localStorage.setItem(LS_R, this.rating); this.paintStats();
  };
  P.win = function () {
    this.state = 'done'; this.board.setTurn(null); this.done = true;
    this.seen[this.p.id] = 1; localStorage.setItem(LS_D, JSON.stringify(this.seen));
    var gain = 0;
    if (!this.failed) { this.stats.solved++; if (!this.hinted) { this.stats.streak++; this.applyRating(true); gain = this.delta; } else this.delta = 0; }
    localStorage.setItem(LS_S, JSON.stringify(this.stats));
    if (root.playSound) playSound('good');
    var lastSan = this.g.history().pop();
    this.status('good', this.failed ? 'Puzzle solved (after a miss)' : 'Puzzle solved!', lastSan + (/#$/.test(lastSan) ? ' is checkmate.' : ' finishes it off.') + (gain ? ' Rating +' + gain + '.' : this.failed ? ' No rating change this time.' : this.hinted ? ' No rating gained because you used a hint.' : ''));
    this.paintStats();
  };
  P.hint = function () {
    if (this.state !== 'play') return; this.hinted = true;
    var m = uci(this.p.moves[this.idx]); this.board.setMarks({ [m.from]: 'hint' });
    var self = this, tk = this.tk; this.later(function () { if (tk === this.tk) this.board.setMarks({}); }, 1800);
    this.status('', 'Hint', 'Look at the highlighted piece — what can it do?');
  };
  P.solution = function () {
    if (this.state === 'done' || this.state === 'solution' || !this.p) return;
    this.fail(); this.clear(); var tk = ++this.tk; this.state = 'solution'; this.board.setTurn(null);
    this.seen[this.p.id] = 1; localStorage.setItem(LS_D, JSON.stringify(this.seen)); localStorage.setItem(LS_S, JSON.stringify(this.stats));
    var g = this.g, self = this, i = this.idx;
    this.board.set(g.fen(), { flip: this.me === 'b', badges: {} });
    this.status('', 'Solution', 'Watch the best line…');
    var step = function () {
      if (tk !== self.tk) return;
      if (i >= self.p.moves.length) { self.state = 'done'; self.status('', 'Solution shown', 'Press Retry to try it yourself, or Next puzzle.'); return; }
      var m = g.move(uci(self.p.moves[i])); i++; self.sound(m);
      self.board.set(g.fen(), { last: [m.from, m.to], flip: self.me === 'b', badges: {}, arrows: [{ from: m.from, to: m.to, color: '#81b64c' }] });
      self.later(step, 900);
    };
    this.later(step, 300);
  };
  P.review = function () {
    if (!this.p) return;
    var c = new Chess(); c.header('Event', 'Puzzle #' + this.p.id, 'White', 'Puzzle', 'Black', 'Puzzle', 'SetUp', '1', 'FEN', this.p.fen);
    var g = new Chess(this.p.fen);
    if (root.analyzePgn) { var gg = new Chess(this.p.fen); this.p.moves.forEach(function (u) { gg.move(uci(u)); }); var pgn = '[Event "Puzzle #' + this.p.id + '"]\n[White "Puzzle"]\n[Black "Puzzle"]\n[SetUp "1"]\n[FEN "' + this.p.fen + '"]\n\n' + gg.pgn().replace(/^\[[\s\S]*?\n\n/, '') + ' *'; root.analyzePgn(pgn, this.me === 'b'); }
  };

  P.status = function (cls, title, text) {
    var ic = cls === 'good' ? ico('best') : cls === 'bad' ? ico('blun') : '<span style="font-size:28px">♟︎</span>';
    var s = this.r('status'); s.className = 'pz-status ' + cls; s.innerHTML = ic + '<div><b>' + esc(title) + '</b><span>' + esc(text) + '</span></div>';
  };
  P.paintStats = function () {
    this.r('rate').textContent = this.rating; this.r('s1').textContent = this.stats.solved; this.r('s2').textContent = this.stats.failed; this.r('s3').textContent = this.stats.streak;
    var d = this.r('delta'); if (this.delta) { d.textContent = (this.delta > 0 ? '+' : '') + this.delta; d.className = 'delta ' + (this.delta > 0 ? 'up' : 'dn'); } else d.textContent = '';
    localStorage.setItem(LS_S, JSON.stringify(this.stats));
  };
  P.paintAll = function () {
    var p = this.p, me = this.me, opp = me === 'w' ? 'b' : 'w';
    this.r('sub').textContent = 'Puzzle #' + p.id + ' · ' + p.rating;
    var row = function (c, name, sub) { return '<span class="av"><span style="color:' + (c === 'w' ? '#fff' : '#1d1d1d') + '">♟︎</span></span><span class="nm">' + esc(name) + ' <span class="rt">' + esc(sub) + '</span></span>'; };
    this.r('top').innerHTML = row(opp, 'Opponent', '(' + (opp === 'w' ? 'White' : 'Black') + ')');
    this.r('bot').innerHTML = row(me, 'You', '(' + (me === 'w' ? 'White' : 'Black') + ')');
    this.r('tags').innerHTML = p.themes.map(function (t) { return '<span>' + esc((TH[t] || [t])[0]) + '</span>'; }).join('');
    var key = p.themes.filter(function (t) { return TH[t]; }).sort(function (a, b) { var o = ['mateIn1', 'mateIn2', 'mateIn3', 'mate', 'quietMove', 'long', 'oneMove', 'advantage']; return o.indexOf(a) - o.indexOf(b); })[0];
    this.r('explain').textContent = key ? TH[key][1] : '';
    this.paintStats();
  };

  P.onShow = function () { this.active = true; };
  P.onHide = function () { this.active = false; };
  P.key = function (e) { if (!this.active) return false; if (e.key === 'h') { this.hint(); return true; } if (e.key === 'n' && (this.state === 'done')) { this.next(); return true; } return false; };
  root.PuzzleView = PuzzleView;
})(window);
