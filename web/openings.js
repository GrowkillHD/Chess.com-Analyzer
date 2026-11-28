/* OpeningsView - browse the opening library, step through a line, and practise it against the book. */
(function (root) {
  'use strict';
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var CATS = { A: 'Flank & irregular', B: 'Semi-open', C: 'Open games & French', D: 'Closed & Slav', E: 'Indian defences' };
  var LS = 'cc_open_done';

  function lineFens(sans) {
    var g = new Chess(), fens = [g.fen()], mv = [];
    for (var i = 0; i < sans.length; i++) { var m = g.move(sans[i], { sloppy: true }); if (!m) break; mv.push(m); fens.push(g.fen()); }
    return { fens: fens, moves: mv };
  }
  function family(n) { return n.split(':')[0].replace(/ Opening$/, ''); }

  function OpeningsView(host) {
    this.host = host; this.active = false; this.cat = 'all'; this.q = ''; this.cur = null; this.idx = 0;
    this.mode = 'learn'; this.side = 'w'; this.done = {}; this.timer = null; this.auto = null;
    this.mob = !!(root.matchMedia && root.matchMedia('(max-width: 899px)').matches); this.engaged = false;
    try { this.done = JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch (e) { }
    this.data = (root.OPEN_DATA || []).map(function (o, i) { return { id: i, eco: o[0], name: o[1], san: o[2].split(/\s+/).filter(Boolean) }; });
    this.build();
  }
  var P = OpeningsView.prototype;
  P.r = function (n) { return this.host.querySelector('[data-r="' + n + '"]'); };

  P.build = function () {
    var self = this;
    this.host.innerHTML =
      '<div class="left"><div class="pl" data-r="otop"></div><div class="brow"><div class="bar" style="visibility:hidden"></div><div data-r="board"></div></div><div class="pl" data-r="obot"></div></div>' +
      '<div class="right oright"><div class="phead"><span class="pico">📖</span><b>Openings</b><span class="psub" data-r="count"></span></div>' +
      '<div class="olist" data-r="listwrap"><div class="osearch"><input data-r="q" placeholder="Search openings (e.g. Sicilian, Queen\'s Gambit)…" autocomplete="off"></div>' +
      '<div class="chips" data-r="chips"></div><div class="olistbody" data-r="list"></div></div>' +
      '<div class="odetail" data-r="detail" hidden></div></div>' + this.dockHtml();
    this.board = new CCBoard(this.r('board'), { onMove: function (f, t, p) { self.userMove(f, t, p); } });
    this.chips();
    var h = this.host;
    this.r('q').addEventListener('input', function (e) { self.q = e.target.value.trim().toLowerCase(); self.list(); });
    h.addEventListener('click', function (e) {
      var b;
      if ((b = e.target.closest('.chips button'))) { self.cat = b.dataset.c; self.chips(); self.list(); }
      else if ((b = e.target.closest('.oitem'))) self.open(+b.dataset.id);
      else if ((b = e.target.closest('[data-o]'))) self.act(b.dataset.o, b);
      else if ((b = e.target.closest('.olines button'))) { self.stop(); self.mode = 'learn'; self.go(+b.dataset.i); self.detail(); }
    });
    this.list();
    this.showStart();
  };

  /* ---------- phone layout: a persistent bottom dock instead of the side panel ---------- */
  P.dockHtml = function () {
    var I = function (n, t) { return root.UIIcons ? UIIcons.label(n, t) : t; };
    return '<div class="odock" data-r="dock" hidden>' +
      '<div class="od-head">' +
        '<div class="od-name"><span class="eco" data-r="oeco"></span><div class="od-title"><b data-r="oname"></b><small data-r="st"></small></div>' +
        '<button class="od-mark" data-o="mark" aria-label="Mark as learned" title="Mark as learned">' + (root.UIIcons ? UIIcons.check : '✓') + '</button></div>' +
        '<div class="od-modes"><button data-o="learn">' + I('book', 'Learn') + '</button><button data-o="practice">' + I('target', 'Practice') + '</button></div>' +
      '</div>' +
      '<div class="od-tools">' +
        '<div class="od-row"><button data-o="prev" aria-label="Previous move">' + (root.UIIcons ? UIIcons.prev : '◀') + '</button><button data-o="next" aria-label="Next move">' + (root.UIIcons ? UIIcons.next : '▶') + '</button>' +
        '<button data-o="hint">' + I('bulb', 'Hint') + '</button><button data-o="restart">' + I('retry', 'Restart') + '</button></div>' +
        '<div class="od-row two"><button data-o="sw" data-c="w">Play as White</button><button data-o="sw" data-c="b">Play as Black</button></div>' +
      '</div></div>';
  };
  P.dockUpdate = function () {
    var o = this.cur, d = this.r('dock'), pr = this.mode === 'practice', e = this.engaged, self = this;
    if (!o || !d) return;
    d.classList.toggle('engaged', e);
    this.r('oeco').textContent = o.eco; this.r('oname').textContent = o.name;
    d.querySelector('[data-o="learn"]').classList.toggle('on', e && !pr);
    d.querySelector('[data-o="practice"]').classList.toggle('on', e && pr);
    d.querySelectorAll('[data-o="sw"]').forEach(function (b) { b.classList.toggle('on', pr && b.dataset.c === self.side); });
    d.querySelector('[data-o="mark"]').classList.toggle('on', !!this.done[o.id]);
    d.querySelector('[data-o="prev"]').disabled = this.idx <= 0;
    d.querySelector('[data-o="next"]').disabled = this.idx >= this.moves.length;
    var st = this.r('st'); st.className = this.fail ? 'bad' : this.finished ? 'good' : '';
    if (!e) st.textContent = 'Choose Learn or Practice to begin.';
    else if (pr) st.textContent = this.practiceText();
    else this.hl();
  };
  P.chips = function () {
    var h = '<button data-c="all" class="' + (this.cat === 'all' ? 'on' : '') + '">All</button>';
    for (var k in CATS) h += '<button data-c="' + k + '" class="' + (this.cat === k ? 'on' : '') + '" title="' + CATS[k] + '">' + k + '</button>';
    h += '<button data-c="done" class="' + (this.cat === 'done' ? 'on' : '') + '">✓ Learned</button>';
    this.r('chips').innerHTML = h;
  };
  P.visible = function () {
    var q = this.q, c = this.cat, d = this.done;
    return this.data.filter(function (o) {
      if (c === 'done' ? !d[o.id] : (c !== 'all' && o.eco[0] !== c)) return false;
      return !q || (o.name + ' ' + o.eco + ' ' + o.san.join(' ')).toLowerCase().indexOf(q) >= 0;
    });
  };
  P.list = function () {
    var v = this.visible(), h = '', last = '', self = this;
    v.forEach(function (o) {
      var f = family(o.name);
      if (f !== last && !self.q) { h += '<div class="ofam">' + esc(f) + '</div>'; last = f; }
      var mv = o.san.slice(0, 8).map(function (s, i) { return (i % 2 ? '' : (i / 2 + 1) + '.') + s; }).join(' ') + (o.san.length > 8 ? ' …' : '');
      h += '<button class="oitem' + (self.cur && self.cur.id === o.id ? ' on' : '') + '" data-id="' + o.id + '"><span class="eco">' + o.eco + '</span><span class="on2"><b>' + esc(o.name) + '</b><small>' + esc(mv) + '</small></span>' + (self.done[o.id] ? '<i class="chk">✓</i>' : '') + '</button>';
    });
    this.r('list').innerHTML = h || '<div class="empty">No openings match.</div>';
    this.r('count').textContent = v.length + ' of ' + this.data.length + ' lines';
  };

  P.showStart = function () {
    this.board.set(new Chess().fen(), { last: null, flip: false, badges: {}, arrows: [] }); this.board.setTurn(null);
    this.r('otop').innerHTML = '<span class="nm" style="padding-left:0">Pick an opening to study</span>'; this.r('obot').innerHTML = '';
  };
  P.open = function (id) {
    this.stop();
    var o = this.data[id]; this.cur = o; var L = lineFens(o.san); this.fens = L.fens; this.moves = L.moves;
    this.mode = 'learn'; this.idx = 0; this.fail = 0;
    this.r('listwrap').hidden = true; this.r('detail').hidden = this.mob;
    if (this.mob) { this.engaged = false; this.flipped = false; this.r('dock').hidden = false; this.host.classList.add('o-detail'); }
    this.go(0); this.detail(); this.list();
  };
  P.back = function () { this.stop(); this.cur = null; this.r('detail').hidden = true; this.r('dock').hidden = true; this.host.classList.remove('o-detail'); this.r('listwrap').hidden = false; this.showStart(); this.list(); };
  P.stop = function () { clearInterval(this.auto); this.auto = null; clearTimeout(this.timer); };

  P.go = function (i, quiet) {
    var prev = this.idx; this.idx = Math.max(0, Math.min(this.fens.length - 1, i));
    var m = this.idx ? this.moves[this.idx - 1] : null;
    this.board.set(this.fens[this.idx], { last: m ? [m.from, m.to] : null, flip: this.side === 'b' && this.mode !== 'learn' || this.flipped, badges: {}, arrows: [] });
    if (!quiet && m && root.playSound) playSound(moveKind(m));
    var turn = null;
    if (this.mode === 'practice' && !this.finished && this.idx < this.moves.length && new Chess(this.fens[this.idx]).turn() === this.side) turn = this.side;
    this.board.setTurn(turn);
    this.players(); this.hl();
  };
  P.players = function () {
    var o = this.cur; if (!o) return;
    var fl = this.board.flip, top = fl ? 'w' : 'b', bot = fl ? 'b' : 'w', self = this;
    var row = function (c) { return '<span class="av"><span style="color:' + (c === 'w' ? '#fff' : '#1d1d1d') + '">♟︎</span></span><span class="nm">' + (c === 'w' ? 'White' : 'Black') + (self.mode === 'practice' ? (c === self.side ? ' <span class="rt">(you)</span>' : ' <span class="rt">(book)</span>') : '') + '</span>'; };
    this.r('otop').innerHTML = row(top); this.r('obot').innerHTML = row(bot);
  };
  P.hl = function () {
    var d = this.r(this.mob ? 'dock' : 'detail'); if (!d || d.hidden) return;
    d.querySelectorAll('.olines button').forEach(function (b) { b.classList.toggle('on', +b.dataset.i === this.idx); }, this);
    var on = d.querySelector('.olines .on'); if (on) on.scrollIntoView({ block: 'nearest' });
    var st = d.querySelector('[data-r="st"]'); if (st && this.mode === 'learn') st.textContent = this.mob && !this.engaged ? 'Choose Learn or Practice to begin.' : this.idx === 0 ? (this.mob ? 'Tap ▶ to step through the line.' : 'Press ▶ to step through the line.') : this.idx === this.moves.length ? 'End of the book line. You can practise it now.' : this.say(this.idx);
  };
  P.say = function (i) {
    var m = this.moves[i - 1], w = m.color === 'w', n = Math.ceil(i / 2);
    return (w ? n + '. ' : n + '… ') + m.san + ' — ' + (i === this.moves.length ? 'the last move of the line.' : 'the book move.');
  };
  P.detail = function () {
    if (this.mob) { this.dockUpdate(); return; }
    var o = this.cur, d = this.r('detail'), h = '', i, self = this;
    var pr = this.mode === 'practice';
    for (i = 0; i < this.moves.length; i += 2) {
      h += '<span class="n">' + (i / 2 + 1) + '.</span>';
      for (var j = i; j < i + 2; j++) h += this.moves[j] ? '<button data-i="' + (j + 1) + '"' + (pr && j >= this.idx ? ' class="hid"' : '') + '>' + (pr && j >= this.idx ? '?' : this.moves[j].san) + '</button>' : '<span></span>';
    }
    d.innerHTML = '<button class="back" data-o="back">← All openings</button>' +
      '<div class="dtitle"><span class="eco">' + o.eco + '</span><h2>' + esc(o.name) + '</h2></div>' +
      '<div class="modes"><button data-o="learn" class="' + (!pr ? 'on' : '') + '">📖 Learn</button><button data-o="practice" class="' + (pr ? 'on' : '') + '">🎯 Practise</button></div>' +
      (pr ? '<div class="seg"><button data-o="sw" data-c="w" class="' + (this.side === 'w' ? 'on' : '') + '">♔ As White</button><button data-o="sw" data-c="b" class="' + (this.side === 'b' ? 'on' : '') + '">♚ As Black</button></div>' : '') +
      '<div class="olines">' + h + '</div>' +
      '<div class="status ' + (this.fail ? 'bad' : this.finished ? 'good' : '') + '" data-r="st">' + (pr ? this.practiceText() : '') + '</div>' +
      '<div class="ctrl"><button data-o="first" title="Start">⏮</button><button data-o="prev" title="Back">◀</button><button data-o="play" title="Auto-play">' + (this.auto ? '⏸' : '▶▶') + '</button><button data-o="next" title="Forward">▶</button><button data-o="last" title="End">⏭</button><button data-o="flip" title="Flip board">⇅</button></div>' +
      (pr ? '<div class="acts"><button data-o="hint">💡 Hint</button><button data-o="restart">↺ Restart</button></div>' : '<div class="acts"><button data-o="mark">' + (this.done[o.id] ? '✓ Marked as learned' : '☆ Mark as learned') + '</button></div>');
    this.hl();
  };
  P.practiceText = function () {
    if (this.finished) return 'Line complete! You played the whole ' + this.cur.name + '.';
    if (this.fail) return 'Not the book move. Try again' + (this.fail > 1 ? ' — use Hint if you are stuck.' : '.');
    return 'Your turn as ' + (this.side === 'w' ? 'White' : 'Black') + ' — play the book move.';
  };
  P.act = function (a, b) {
    var self = this;
    if (a === 'back') return this.back();
    if (a === 'first') { this.stop(); this.go(0); this.detail(); }
    else if (a === 'prev') { this.stop(); this.go(this.idx - 1); this.detail(); }
    else if (a === 'next') { this.stop(); this.go(this.idx + 1); }
    else if (a === 'last') { this.stop(); this.go(this.moves.length); this.detail(); }
    else if (a === 'flip') { this.flipped = !this.flipped; this.board.setFlip(this.flipped || (this.mode !== 'learn' && this.side === 'b')); this.players(); }
    else if (a === 'play') {
      if (this.auto) { this.stop(); this.detail(); return; }
      if (this.idx >= this.moves.length) this.go(0);
      this.auto = setInterval(function () { if (self.idx >= self.moves.length) { self.stop(); self.detail(); return; } self.go(self.idx + 1); }, 900);
      this.detail();
    }
    else if (a === 'learn') { this.engaged = true; this.stop(); this.mode = 'learn'; this.finished = false; this.fail = 0; this.go(0); this.detail(); }
    else if (a === 'practice') { this.engaged = true; this.stop(); this.mode = 'practice'; this.restart(); }
    else if (a === 'sw') { this.engaged = true; this.side = b.dataset.c; this.restart(); }
    else if (a === 'restart') { if (this.mob && this.mode === 'learn') { this.stop(); this.go(0); this.detail(); } else this.restart(); }
    else if (a === 'hint') this.hint();
    else if (a === 'mark') { if (this.done[this.cur.id]) delete this.done[this.cur.id]; else this.done[this.cur.id] = 1; this.save(); this.detail(); this.list(); }
  };
  P.save = function () { try { localStorage.setItem(LS, JSON.stringify(this.done)); } catch (e) { } };

  /* ---------- practise ---------- */
  P.restart = function () {
    this.stop(); this.finished = false; this.fail = 0; this.flipped = false; this.mode = 'practice';
    this.go(0, true); this.detail(); this.bookReply();
  };
  P.bookReply = function () {                        // opponent (the book) moves when it is its turn
    var self = this;
    if (this.mode !== 'practice' || this.finished) return;
    if (this.idx >= this.moves.length) { this.complete(); return; }
    if (new Chess(this.fens[this.idx]).turn() !== this.side) {
      clearTimeout(this.timer); this.board.setTurn(null);
      this.timer = setTimeout(function () { self.go(self.idx + 1); self.detail(); self.bookReply(); }, this.idx ? 550 : 300);
    } else this.board.setTurn(this.side);
  };
  P.complete = function () {
    this.finished = true; this.done[this.cur.id] = 1; this.save(); this.board.setTurn(null);
    if (root.playSound) setTimeout(function () { playSound('end'); }, 150);
    this.detail(); this.list();
  };
  P.userMove = function (from, to, promo) {
    if (this.mode !== 'practice' || this.finished) return;
    var want = this.moves[this.idx];
    if (want && want.from === from && want.to === to && (!want.promotion || want.promotion === promo)) {
      this.fail = 0; this.go(this.idx + 1); this.detail(); this.bookReply();
    } else {
      this.fail++; if (root.playSound) playSound('capture');
      this.go(this.idx, true); this.detail();
    }
  };
  P.hint = function () {
    var m = this.moves[this.idx]; if (!m || this.finished) return;
    this.board.setMarks({ [m.from]: 'hint' });
    var self = this; setTimeout(function () { self.board.setMarks({}); }, 1800);
  };

  P.onShow = function () { this.active = true; };
  P.onHide = function () { this.active = false; this.stop(); };
  P.key = function (e) {
    if (!this.active || !this.cur || this.mode !== 'learn') return false;
    if (e.key === 'ArrowRight') { this.stop(); this.go(this.idx + 1); return true; }
    if (e.key === 'ArrowLeft') { this.stop(); this.go(this.idx - 1); return true; }
    return false;
  };
  root.OpeningsView = OpeningsView;
})(typeof self !== 'undefined' ? self : this);
