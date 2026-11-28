/* PlayView - "Play" (two players, one board) and "Play Bots" (vs Stockfish-based bots).
 * Both use the same game controller; the optional Stockfish analysis panel can be switched on/off at any time. */
(function (root) {
  'use strict';
  var TC = [
    { k: 'inf', l: 'No timer', base: 0, inc: 0 }, { k: '1', l: '1 min', base: 60, inc: 0 }, { k: '3', l: '3 | 0', base: 180, inc: 0 },
    { k: '3_2', l: '3 | 2', base: 180, inc: 2 }, { k: '5', l: '5 | 0', base: 300, inc: 0 }, { k: '10', l: '10 | 0', base: 600, inc: 0 },
    { k: '15_10', l: '15 | 10', base: 900, inc: 10 }, { k: '30', l: '30 | 0', base: 1800, inc: 0 }
  ];
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var NM = { w: 'White', b: 'Black' };
  function fmtClock(v) {
    v = Math.max(0, v); var h = Math.floor(v / 3600), m = Math.floor(v % 3600 / 60), x = v % 60;
    if (h) return h + ':' + String(m).padStart(2, '0') + ':' + String(Math.floor(x)).padStart(2, '0');
    return v < 10 ? m + ':0' + x.toFixed(1) : m + ':' + String(Math.floor(x)).padStart(2, '0');
  }
  function canMate(g, c) {                           // does colour c still have mating material?
    var minors = 0, bd = g.board();
    for (var r = 0; r < 8; r++) for (var f = 0; f < 8; f++) {
      var p = bd[r][f]; if (!p || p.color !== c) continue;
      if (p.type === 'p' || p.type === 'r' || p.type === 'q') return true;
      if (p.type === 'n' || p.type === 'b') minors++;
    }
    return minors >= 2;
  }
  function pvSan(fen, pv, n) {
    var g = new Chess(fen), out = [], num = +fen.split(' ')[5] || 1, white = g.turn() === 'w';
    for (var i = 0; i < pv.length && i < n; i++) {
      var u = pv[i], m = g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); if (!m) break;
      out.push((white ? num + '. ' : (i === 0 ? num + '… ' : '')) + m.san);
      if (!white) num++; white = !white;
    }
    return out.join(' ');
  }

  function PlayView(host, mode) {
    this.host = host; this.mode = mode; this.active = false;
    this.tc = TC[mode === 'bot' ? 0 : 5]; this.botElo = 1000; this.pick = 'w'; this.analysisOn = false;
    this.token = 0; this.over = null; this.hist = []; this.fens = []; this.view = 0; this.g = null;
    this.eng = null; this.an = null; this.timer = null; this.running = null; this.stamp = 0; this.tm = { w: 0, b: 0 };
    this.names = { w: 'White', b: 'Black' }; this.human = 'w'; this.flip = false; this.started = false;
    this.build();
  }
  var P = PlayView.prototype;
  P.q = function (r) { return this.host.querySelector('[data-r="' + r + '"]'); };

  P.build = function () {
    var bot = this.mode === 'bot', self = this;
    var botCards = bot ? Bots.list.map(function (b) {
      return '<button class="botcard' + (b.elo === self.botElo ? ' on' : '') + '" data-elo="' + b.elo + '"><span class="bav">' + Bots.avatar(b) + '</span><span class="bi2"><b>' + b.name + '</b><small>' + b.blurb + '</small></span><span class="belo">' + b.elo + '</span></button>';
    }).join('') : '';
    this.host.innerHTML =
      '<div class="left"><div class="pl" data-r="ptop"></div><div class="brow"><div class="bar" data-r="bar" style="visibility:hidden"><div class="b"></div><div class="w" style="height:50%"></div><span>0.0</span></div><div data-r="board"></div></div><div class="pl" data-r="pbot"></div></div>' +
      '<div class="right pright">' +
      '<div class="phead"><span class="pico">' + (bot ? '🤖' : '♟') + '</span><b>' + (bot ? 'Play Bots' : 'Play') + '</b><span class="psub">' + (bot ? 'Challenge a bot' : 'Two players, one board') + '</span></div>' +
      '<div class="pbody setup" data-r="setup">' +
      (bot ? '<div class="slab">Choose your opponent</div><div class="botlist">' + botCards + '</div><div class="slab">You play</div><div class="seg" data-r="seg"><button data-c="w" class="on">♔ White</button><button data-c="r">Random</button><button data-c="b">♚ Black</button></div>'
        : '<div class="slab">Players</div><div class="prow"><input data-r="nw" placeholder="White player" maxlength="20"><input data-r="nb" placeholder="Black player" maxlength="20"></div>') +
      '<div class="slab">Time control</div><div class="tcgrid" data-r="tcs">' + TC.map(function (t) { return '<button data-k="' + t.k + '"' + (t === self.tc ? ' class="on"' : '') + '>' + t.l + '</button>'; }).join('') + '</div>' +
      '<label class="switch"><input type="checkbox" data-r="anopt"><i></i><span><b>Stockfish analysis</b><small>Show the engine\'s evaluation and best moves while you play (optional)</small></span></label>' +
      '<button class="bigbtn" data-r="start">Play</button><div class="pmsg" data-r="smsg"></div></div>' +
      '<div class="pbody game" data-r="game" hidden>' +
      '<div class="an" data-r="an" hidden><div class="engrow"><span class="evbox" data-r="ev">0.00</span><span data-r="best">Thinking…</span><span class="en">Stockfish 19</span></div><div class="alines" data-r="lines"></div></div>' +
      '<div class="moves" data-r="moves"></div><div class="banner" data-r="banner" hidden></div>' +
      '<div class="ctrl"><button data-a="first" title="Start">⏮</button><button data-a="prev" title="Back">◀</button><button data-a="next" title="Forward">▶</button><button data-a="last" title="Latest">⏭</button><button data-a="flip" title="Flip board">⇅</button></div>' +
      '<div class="acts" data-r="acts"></div></div></div>';
    this.board = new CCBoard(this.q('board'), { onMove: function (f, t, p) { self.onUserMove(f, t, p); } });
    var h = this.host;
    h.addEventListener('click', function (e) {
      var b;
      if ((b = e.target.closest('.botcard'))) { self.botElo = +b.dataset.elo; h.querySelectorAll('.botcard').forEach(function (x) { x.classList.toggle('on', x === b); }); self.setupPreview(); }
      else if ((b = e.target.closest('[data-r="seg"] button'))) { self.pick = b.dataset.c; h.querySelectorAll('[data-r="seg"] button').forEach(function (x) { x.classList.toggle('on', x === b); }); }
      else if ((b = e.target.closest('[data-r="tcs"] button'))) { self.tc = TC.filter(function (t) { return t.k === b.dataset.k; })[0]; h.querySelectorAll('[data-r="tcs"] button').forEach(function (x) { x.classList.toggle('on', x === b); }); }
      else if (e.target.closest('[data-r="start"]')) self.start();
      else if ((b = e.target.closest('.ctrl button'))) self.nav(b.dataset.a);
      else if ((b = e.target.closest('.moves button'))) self.go(+b.dataset.i);
      else if ((b = e.target.closest('.acts button'))) self.act(b.dataset.a);
    });
    this.q('anopt').addEventListener('change', function (e) { self.setAnalysis(e.target.checked); });
    this.setupPreview();
  };

  /* ---------- player rows ---------- */
  P.avatarFor = function (c) {
    if (this.mode === 'bot' && c !== this.human) return Bots.avatar(Bots.byElo(this.botElo));
    var n = this.names[c], u = (root.AV && n && AV[n.toLowerCase()]) || '';
    return (u ? '<img src="' + esc(u) + '" alt="" onerror="this.remove()">' : '') + '<span style="color:' + (c === 'w' ? '#fff' : '#1d1d1d') + '">♟︎</span>';
  };
  P.rows = function () {
    var self = this, top = this.flip ? 'w' : 'b', bot = this.flip ? 'b' : 'w';
    var row = function (c, isTop) {
      var isBot = self.mode === 'bot' && c !== self.human, e = isBot ? ' <span class="rt">(' + self.botElo + ')</span>' : '';
      var t = self.tc.base ? fmtClock(self.tm[c]) : '∞';
      return '<span class="av">' + self.avatarFor(c) + '</span><span class="nm">' + esc(self.names[c]) + e + '</span><span class="clk' + (isTop ? '' : ' d') + (self.running === c ? ' run' : '') + (self.tc.base && self.tm[c] < 20 ? ' low' : '') + '" data-c="' + c + '">' + t + '</span>';
    };
    this.q('ptop').innerHTML = row(top, true); this.q('pbot').innerHTML = row(bot, false);
  };
  P.setupPreview = function () {          // show the two players before the game starts
    if (this.started) return;
    if (this.mode === 'bot') { this.names = { w: 'You', b: 'You' }; var b = Bots.byElo(this.botElo); this.names.b = b.name; this.human = 'w'; this.flip = false; this.names.w = 'You'; }
    else this.names = { w: 'White', b: 'Black' };
    this.tm = { w: this.tc.base, b: this.tc.base }; this.rows();
    this.board.set(new Chess().fen(), { last: null, flip: false, badges: {}, arrows: [] }); this.board.setTurn(null);
  };

  /* ---------- game flow ---------- */
  P.start = function () {
    var self = this;
    this.token++; this.over = null; this.started = true; this.g = new Chess(); this.hist = []; this.fens = [this.g.fen()]; this.view = 0;
    this.tm = { w: this.tc.base, b: this.tc.base }; this.running = null; this.drawAsked = false;
    if (this.mode === 'bot') {
      var b = Bots.byElo(this.botElo);
      this.human = this.pick === 'r' ? (Math.random() < .5 ? 'w' : 'b') : this.pick;
      this.names = {}; this.names[this.human] = (root.localStorage && localStorage.getItem('cc_user')) || 'You'; this.names[this.human === 'w' ? 'b' : 'w'] = b.name;
      this.flip = this.human === 'b';
      this.eng = this.eng || new CCEngine(); this.eng.start().catch(function (e) { self.fail(e); });
    } else {
      this.names = { w: (this.q('nw').value || 'White').trim(), b: (this.q('nb').value || 'Black').trim() }; this.human = 'both'; this.flip = false;
    }
    this.q('setup').hidden = true; this.q('game').hidden = false; this.q('banner').hidden = true;
    this.hostSetPhead(true);
    this.q('acts').innerHTML = this.actsHtml();
    clearInterval(this.timer); this.timer = setInterval(function () { self.tick(); }, 100);
    this.render(); this.setAnalysis(this.analysisOn);
    if (this.mode === 'bot' && this.g.turn() !== this.human) this.botTurn();
  };
  P.hostSetPhead = function (playing) { var s = this.host.querySelector('.psub'); if (s) s.textContent = playing ? (this.mode === 'bot' ? 'vs ' + Bots.byElo(this.botElo).name + ' (' + this.botElo + ')' : 'Game in progress') : (this.mode === 'bot' ? 'Challenge a bot' : 'Two players, one board'); };
  P.fail = function (e) {
    this.token++; var m = this.q('banner'); m.hidden = false; m.className = 'banner bad';
    m.textContent = 'Stockfish could not start. ' + (e && e.message ? e.message : e); this.board.setTurn(null);
  };
  P.actsHtml = function () {
    if (this.over) return '<button data-a="new" class="pri">New game</button><button data-a="review" class="pri alt">Review game</button>';
    if (this.confirm === 'resign') return '<span class="cq">Resign?</span>' + (this.mode === 'bot' ? '<button data-a="resign-yes" class="danger">Yes, resign</button>' : '<button data-a="resign-w" class="danger">White resigns</button><button data-a="resign-b" class="danger">Black resigns</button>') + '<button data-a="no">Cancel</button>';
    if (this.confirm === 'draw') return '<span class="cq">Agree to a draw?</span><button data-a="draw-yes" class="pri">Accept</button><button data-a="no">Decline</button>';
    var I = function (n, t) { return root.UIIcons ? UIIcons.label(n, t) : t; };
    return '<button data-a="resign">' + I('flag', 'Resign') + '</button><button data-a="draw">' + I('draw', 'Draw') + '</button><button data-a="takeback">' + I('undo', 'Takeback') + '</button>';
  };
  P.act = function (a) {
    var self = this;
    if (a === 'resign') { this.confirm = 'resign'; }
    else if (a === 'draw') {
      if (this.mode === 'bot') { this.say('Asking ' + Bots.byElo(this.botElo).name + '…'); this.eng.start().then(function () { return Bots.acceptsDraw(self.eng, self.g.fen(), self.botElo); }).then(function (ok) { if (self.over) return; if (ok) self.end('1/2-1/2', 'agreement'); else self.say(Bots.byElo(self.botElo).name + ' declined the draw offer.'); }); return; }
      this.confirm = 'draw';
    }
    else if (a === 'no') this.confirm = null;
    else if (a === 'resign-yes') { this.end(this.human === 'w' ? '0-1' : '1-0', 'resignation'); return; }
    else if (a === 'resign-w') { this.end('0-1', 'resignation'); return; }
    else if (a === 'resign-b') { this.end('1-0', 'resignation'); return; }
    else if (a === 'draw-yes') { this.end('1/2-1/2', 'agreement'); return; }
    else if (a === 'takeback') { this.takeback(); return; }
    else if (a === 'new') { this.newGame(); return; }
    else if (a === 'review') { this.review(); return; }
    this.q('acts').innerHTML = this.actsHtml();
  };
  P.say = function (t) { var m = this.q('banner'); m.hidden = false; m.className = 'banner info'; m.textContent = t; };
  P.newGame = function () {
    this.token++; this.started = false; this.over = null; clearInterval(this.timer); this.running = null; this.confirm = null;
    if (this.an) this.an.cancel(); if (this.eng) this.eng.cancel();
    this.q('game').hidden = true; this.q('setup').hidden = false; this.hostSetPhead(false); this.setupPreview();
  };
  P.takeback = function () {
    if (this.over || !this.hist.length) return;
    this.token++;
    var n = 1;
    if (this.mode === 'bot') n = (this.g.turn() === this.human) ? 2 : 1;
    while (n-- > 0 && this.hist.length) { this.g.undo(); this.hist.pop(); this.fens.pop(); }
    this.running = this.hist.length >= 2 && this.tc.base ? this.g.turn() : null; this.stamp = performance.now();
    this.q('banner').hidden = true; this.confirm = null; this.q('acts').innerHTML = this.actsHtml();
    this.view = this.fens.length - 1; this.render(); this.runAnalysis();
    if (this.mode === 'bot' && this.g.turn() !== this.human) this.botTurn();
  };
  P.onUserMove = function (from, to, promo) {
    if (this.over || this.view !== this.fens.length - 1) return;
    if (this.mode === 'bot' && this.g.turn() !== this.human) return;
    this.confirm = null; this.q('acts').innerHTML = this.actsHtml();
    this.q('banner').hidden = true;
    this.play({ from: from, to: to, promotion: promo });
  };
  P.play = function (m) {
    var mover = this.g.turn(), mv = this.g.move(m); if (!mv) return false;
    this.account();
    if (this.tc.base && this.running === mover) this.tm[mover] += this.tc.inc;
    this.hist.push(mv); this.fens.push(this.g.fen()); this.view = this.fens.length - 1;
    this.running = this.tc.base && this.hist.length >= 2 ? this.g.turn() : null; this.stamp = performance.now();
    root.playSound && playSound(moveKind(mv));
    this.render();
    if (this.g.in_checkmate()) { this.end(mover === 'w' ? '1-0' : '0-1', 'checkmate'); return true; }
    if (this.g.in_stalemate()) { this.end('1/2-1/2', 'stalemate'); return true; }
    if (this.g.insufficient_material()) { this.end('1/2-1/2', 'insufficient material'); return true; }
    if (this.g.in_threefold_repetition()) { this.end('1/2-1/2', 'repetition'); return true; }
    if (this.g.in_draw()) { this.end('1/2-1/2', '50-move rule'); return true; }
    this.runAnalysis();
    if (this.mode === 'bot' && this.g.turn() !== this.human) this.botTurn();
    return true;
  };
  P.botTurn = function () {
    var self = this, tk = ++this.token, fen = this.g.fen(), t0 = Date.now();
    this.board.setTurn(null); this.thinking = true; this.render();
    Bots.chooseMove(this.eng, fen, this.botElo).then(function (mv) {
      var wait = Math.max(0, 450 + Math.random() * 500 - (Date.now() - t0));
      setTimeout(function () {
        self.thinking = false;
        if (tk !== self.token || self.over || !mv) return;
        self.play(mv);
      }, wait);
    }).catch(function (e) { if (tk === self.token) self.fail(e); });
  };
  P.account = function () {
    if (!this.tc.base || !this.running) return;
    var now = performance.now(); this.tm[this.running] -= (now - this.stamp) / 1000; this.stamp = now;
  };
  P.tick = function () {
    if (!this.active || this.over || !this.running) return;
    this.account();
    var r = this.running, self = this;
    this.host.querySelectorAll('.clk[data-c]').forEach(function (el) { var c = el.dataset.c; el.textContent = fmtClock(self.tm[c]); el.classList.toggle('run', self.running === c); el.classList.toggle('low', self.tm[c] < 20); });
    if (this.tm[r] <= 0) {
      this.tm[r] = 0; var opp = r === 'w' ? 'b' : 'w';
      if (!canMate(this.g, opp)) this.end('1/2-1/2', 'timeout vs insufficient material');
      else this.end(r === 'w' ? '0-1' : '1-0', 'timeout');
    }
  };
  P.end = function (result, reason) {
    if (this.over) return;
    this.account(); this.token++; this.over = { result: result, reason: reason }; this.running = null; this.confirm = null; this.thinking = false;
    if (this.eng) this.eng.cancel(); if (this.an) this.an.cancel();
    root.playSound && setTimeout(function () { playSound('end'); }, 200);
    var t = result === '1/2-1/2' ? 'Draw by ' + reason : NM[result === '1-0' ? 'w' : 'b'] + ' won by ' + reason;
    if (this.mode === 'bot' && result !== '1/2-1/2') t = (result === '1-0' ? this.human === 'w' : this.human === 'b') ? 'You won by ' + reason + '! 🎉' : Bots.byElo(this.botElo).name + ' won by ' + reason;
    var b = this.q('banner'); b.hidden = false; b.className = 'banner res'; b.textContent = t;
    this.q('acts').innerHTML = this.actsHtml(); this.render();
  };

  /* ---------- rendering ---------- */
  P.resultBadges = function () {
    var o = this.over; if (!o || this.view !== this.fens.length - 1) return {};
    var bd = this.g.board(), ks = {}, r, f, p;
    for (r = 0; r < 8; r++) for (f = 0; f < 8; f++) { p = bd[r][f]; if (p && p.type === 'k') ks[p.color] = 'abcdefgh'[f] + (8 - r); }
    var ic = function (k) { return { html: rb(k), cls: 'res' }; }, out = {};
    if (o.result === '1/2-1/2') { out[ks.w] = ic('draw'); out[ks.b] = ic('draw'); return out; }
    var win = o.result === '1-0' ? 'w' : 'b', lose = win === 'w' ? 'b' : 'w';
    out[ks[win]] = ic('win'); out[ks[lose]] = ic(o.reason === 'checkmate' ? 'mate' : /timeout/.test(o.reason) ? 'time' : 'resign');
    return out;
  };
  P.render = function () {
    this.rows();
    var fen = this.fens[this.view], last = this.view > 0 ? this.hist[this.view - 1] : null, atEnd = this.view === this.fens.length - 1;
    this.board.set(fen, { last: last ? [last.from, last.to] : null, flip: this.flip, badges: this.resultBadges(), arrows: atEnd && this.analysisOn ? this.arrowsFromLines() : [] });
    var turn = (this.over || !atEnd || this.thinking) ? null : (this.mode === 'bot' ? this.human : 'both');
    this.board.setTurn(turn);
    // move list
    var h = '', i, j, self = this;
    for (i = 0; i < this.hist.length; i += 2) {
      h += '<div class="n">' + (i / 2 + 1) + '.</div>';
      for (j = i; j < i + 2; j++) h += this.hist[j] ? '<button class="' + (this.view === j + 1 ? 'on' : '') + '" data-i="' + (j + 1) + '">' + this.hist[j].san + '</button>' : '<div></div>';
    }
    var mv = this.q('moves'); mv.innerHTML = h || '<div class="empty">Make your first move — the game starts when you do.</div>';
    var on = mv.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
    if (this.thinking && !this.over) { var b = this.q('banner'); b.hidden = false; b.className = 'banner info'; b.textContent = Bots.byElo(this.botElo).name + ' is thinking…'; }
    else if (!this.over && this.q('banner').classList.contains('info') && /thinking/.test(this.q('banner').textContent)) this.q('banner').hidden = true;
  };
  P.go = function (i) {
    var prev = this.view; this.view = Math.max(0, Math.min(this.fens.length - 1, i));
    this.render();
    if (this.view !== prev) root.playSound && playSound(this.view > prev && this.view > 0 ? moveKind(this.hist[this.view - 1]) : 'move');
    this.paintEval();
  };
  P.nav = function (a) {
    if (a === 'first') this.go(0); else if (a === 'prev') this.go(this.view - 1); else if (a === 'next') this.go(this.view + 1); else if (a === 'last') this.go(this.fens.length - 1);
    else if (a === 'flip') { this.flip = !this.flip; this.render(); }
  };
  P.review = function () {
    var c = new Chess(); this.hist.forEach(function (m) { c.move({ from: m.from, to: m.to, promotion: m.promotion }); });
    var d = new Date(), res = this.over ? this.over.result : '*', self = this;
    c.header('Event', 'Casual game', 'Site', 'Chess.com Game Analyzer', 'Date', d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0'),
      'White', this.names.w, 'Black', this.names.b, 'Result', res, 'TimeControl', this.tc.base ? this.tc.base + (this.tc.inc ? '+' + this.tc.inc : '') : '-',
      'Termination', this.over ? this.over.reason : '');
    if (this.mode === 'bot') c.header(this.human === 'w' ? 'BlackElo' : 'WhiteElo', String(this.botElo));
    if (root.analyzePgn) root.analyzePgn(c.pgn(), this.mode === 'bot' && this.human === 'b');
  };

  /* ---------- optional Stockfish analysis ---------- */
  P.setAnalysis = function (on) {
    this.analysisOn = on; this.q('anopt').checked = on;
    this.q('an').hidden = !on; this.q('bar').style.visibility = on ? 'visible' : 'hidden';
    if (on) { this.an = this.an || new CCEngine(); this.runAnalysis(); }
    else { if (this.an) { this.an.cancel(); this.an.terminate(); this.an = null; } this.lines = null; this.render(); }
  };
  P.runAnalysis = function () {
    if (!this.analysisOn || !this.an || !this.started) return;
    var self = this, fen = this.fens[this.view], tk = ++this.atoken || (this.atoken = 1);
    if (this.over) { this.lines = null; return; }
    this.q('best').textContent = 'Thinking…';
    this.an.search(fen, { multipv: 3, depth: 18, onInfo: function (L) { if (tk !== self.atoken) return; self.lines = L; self.fenA = fen; self.paintEval(); } })
      .then(function (r) { if (r && tk === self.atoken) { self.lines = r.lines; self.fenA = fen; self.paintEval(); } })
      .catch(function (e) { self.q('best').textContent = 'Stockfish unavailable'; });
  };
  P.arrowsFromLines = function () {
    var l = this.lines && this.lines[1]; if (!l || this.fenA !== this.fens[this.view]) return [];
    return [{ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), color: '#81b64c' }];
  };
  P.paintEval = function () {
    if (!this.analysisOn) return;
    var L = this.lines, fen = this.fens[this.view];
    if (!L || this.fenA !== fen || !L[1]) { return; }
    var turn = new Chess(fen).turn(), sg = turn === 'w' ? 1 : -1, cp = L[1].cp * sg;
    var ev = this.q('ev'); ev.textContent = fmt(cp); ev.className = 'evbox' + (cp < 0 ? ' neg' : '');
    var bar = this.q('bar'), w = wp(cp); bar.querySelector('.w').style.height = w + '%';
    bar.style.flexDirection = this.flip ? 'column-reverse' : 'column';
    var lab = bar.querySelector('span'); lab.textContent = fmt(cp); lab.style.cssText = (cp >= 0 ? 'bottom' : 'top') + ':0;color:' + (cp >= 0 ? '#222' : '#fff');
    if (this.flip) { lab.style[cp >= 0 ? 'bottom' : 'top'] = 'auto'; lab.style[cp >= 0 ? 'top' : 'bottom'] = '0'; }
    var first = pvSan(fen, L[1].pv, 1).replace(/^\d+[.…]+\s*/, '');
    this.q('best').textContent = 'Best: ' + first + ' · depth ' + L[1].depth;
    this.q('lines').innerHTML = [1, 2, 3].filter(function (k) { return L[k]; }).map(function (k) {
      var c = L[k].cp * sg; return '<div><b class="' + (c < 0 ? 'neg' : '') + '">' + fmt(c) + '</b><span>' + esc(pvSan(fen, L[k].pv, 7)) + '</span></div>';
    }).join('');
    if (this.view === this.fens.length - 1) this.board.setArrows(this.arrowsFromLines());
  };

  /* ---------- show / hide ---------- */
  P.onShow = function () { this.active = true; this.stamp = performance.now(); if (this.started && !this.over && this.mode === 'bot' && this.g.turn() !== this.human && !this.thinking) this.botTurn(); if (this.analysisOn) this.runAnalysis(); };
  P.onHide = function () { this.account(); this.active = false; if (this.an) this.an.cancel(); if (this.eng) this.eng.cancel(); if (this.thinking) { this.token++; this.thinking = false; } };
  P.key = function (e) {
    if (!this.active || !this.started) return false;
    if (e.key === 'ArrowLeft') { this.nav('prev'); return true; } if (e.key === 'ArrowRight') { this.nav('next'); return true; }
    if (e.key === 'ArrowUp') { this.nav('first'); return true; } if (e.key === 'ArrowDown') { this.nav('last'); return true; }
    if (e.key === 'f') { this.nav('flip'); return true; }
    return false;
  };

  root.PlayView = PlayView;
})(typeof self !== 'undefined' ? self : this);
