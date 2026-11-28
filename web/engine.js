/* CCEngine - one Stockfish 19 worker with a tiny job queue (used by Play, Bot, Puzzles).
 * engine.search(fen, {depth, movetime, multipv, options, onInfo}) -> Promise<{lines, best}>
 *   lines[k] = {cp (side-to-move POV), mate, depth, pv:[uci...]}    (k = 1..multipv)
 * A new search cancels the running one (its promise resolves with null). */
(function (root) {
  'use strict';
  var MATE = 100000;
  function CCEngine() { this.w = null; this.ready = null; this.job = null; this.pending = null; this.dead = false; }
  CCEngine.prototype.start = function () {
    var self = this;
    if (this.ready) return this.ready;
    this.ready = new Promise(function (resolve, reject) {
      if (location.protocol === 'file:') { reject(new Error('Open the page through http://localhost:8000 (start.bat) - browsers block Stockfish on file:// pages.')); return; }
      var w;
      try { w = new Worker('stockfish-19-lite-single.js'); } catch (e) { reject(e); return; }
      self.w = w;
      var t = setTimeout(function () { reject(new Error('Stockfish did not start within 40 s.')); }, 40000);
      w.onerror = function (e) { clearTimeout(t); self.dead = true; reject(new Error('Stockfish failed to load' + (e && e.message ? ' (' + e.message + ')' : ''))); };
      w.onmessage = function (e) {
        var s = typeof e.data === 'string' ? e.data : '';
        if (s === 'uciok') { w.postMessage('setoption name Hash value 16'); w.postMessage('isready'); }
        else if (s === 'readyok' && !self._up) { self._up = true; clearTimeout(t); resolve(); }
        else self._line(s);
      };
      w.postMessage('uci');
    });
    return this.ready;
  };
  CCEngine.prototype._line = function (s) {
    var j = this.job; if (!j) return;
    if (s.indexOf('info') === 0 && s.indexOf(' pv ') > 0 && !/ (lower|upper)bound/.test(s)) {
      var sc = /score (cp|mate) (-?\d+)/.exec(s), mp = /multipv (\d+)/.exec(s), pv = / pv (.*)$/.exec(s), d = /depth (\d+)/.exec(s);
      if (!sc) return;
      var v = +sc[2];
      j.lines[mp ? +mp[1] : 1] = { cp: sc[1] === 'cp' ? v : (v > 0 ? 1 : -1) * (MATE - 2 * Math.abs(v)), mate: sc[1] === 'mate' ? v : null, depth: d ? +d[1] : 0, pv: pv[1].split(' ') };
      if (j.onInfo && !j.cancelled) j.onInfo(j.lines);
    } else if (s.indexOf('bestmove') === 0) {
      var u = s.split(' ')[1];
      this.job = null; clearTimeout(j.timer);
      j.resolve(j.cancelled ? null : { lines: j.lines, best: u && u !== '(none)' ? u : null });
      if (this.pending) { var p = this.pending; this.pending = null; this._run(p); }
    }
  };
  CCEngine.prototype._run = function (j) {
    this.job = j;
    var w = this.w, o = j.opts || {};
    w.postMessage('setoption name MultiPV value ' + (j.multipv || 1));
    w.postMessage('setoption name UCI_LimitStrength value ' + (o.elo ? 'true' : 'false'));
    if (o.elo) w.postMessage('setoption name UCI_Elo value ' + o.elo);
    w.postMessage('setoption name Skill Level value ' + (o.skill == null ? 20 : o.skill));
    w.postMessage('position fen ' + j.fen);
    w.postMessage('go ' + (j.movetime ? 'movetime ' + j.movetime : 'depth ' + (j.depth || 12)));
    var self = this;
    j.timer = setTimeout(function () { if (self.job === j) self.w.postMessage('stop'); }, (j.movetime || 8000) + 6000);
  };
  CCEngine.prototype.search = function (fen, p) {
    var self = this; p = p || {};
    return this.start().then(function () {
      return new Promise(function (resolve) {
        var j = { fen: fen, depth: p.depth, movetime: p.movetime, multipv: p.multipv, opts: p.options, onInfo: p.onInfo, lines: {}, resolve: resolve, cancelled: false };
        if (self.job) {
          if (self.pending) { self.pending.cancelled = true; self.pending.resolve(null); }
          self.pending = j; self.job.cancelled = true; self.w.postMessage('stop');
        } else self._run(j);
      });
    });
  };
  CCEngine.prototype.cancel = function () {
    if (this.pending) { this.pending.resolve(null); this.pending = null; }
    if (this.job) { this.job.cancelled = true; this.w.postMessage('stop'); }
  };
  CCEngine.prototype.terminate = function () { try { if (this.w) this.w.terminate(); } catch (e) { } this.w = null; this.ready = null; this._up = false; this.job = null; this.pending = null; };
  root.CCEngine = CCEngine;
})(typeof self !== 'undefined' ? self : this);
