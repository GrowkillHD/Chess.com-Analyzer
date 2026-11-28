/* Bots - five opponents (about 500 / 1000 / 1500 / 2000 / 2500 Elo) built on Stockfish 19.
 *  - 1500+ : Stockfish's own strength limiter (UCI_LimitStrength + UCI_Elo).
 *  - 500 and 1000 are below Stockfish's minimum Elo, so they search very shallowly and then make
 *    human-style mistakes on purpose (random moves / second-best moves / missed tactics).
 * The ratings are approximate - they are tuned so the bots beat each other in order, not calibrated
 * against chess.com's rating pool.
 * Works in the browser and in Node (engine = anything with search(fen, opts) -> Promise). */
(function (root) {
  'use strict';
  var BOTS = [
    { elo: 500, name: 'Pip', blurb: 'Just learned how the pieces move.', cfg: { randomP: 0.5, depth: 1, mpv: 4, temp: 260, mateP: 0.35, skill: 0 }, hue: '#6fae3b' },
    { elo: 1000, name: 'Maya', blurb: 'Plays fast and misses tactics.', cfg: { randomP: 0.1, depth: 3, mpv: 5, temp: 110, mateP: 0.85, skill: 3 }, hue: '#4d8db1' },
    { elo: 1500, name: 'Leo', blurb: 'A solid club player.', cfg: { sf: true, movetime: 250 }, hue: '#e0a030' },
    { elo: 2000, name: 'Ivana', blurb: 'Strong, sharp and patient.', cfg: { sf: true, movetime: 400 }, hue: '#c0504d' },
    { elo: 2500, name: 'Zed', blurb: 'Master level. Hard to beat.', cfg: { sf: true, movetime: 650 }, hue: '#7b5ea7' }
  ];
  function byElo(e) { for (var i = 0; i < BOTS.length; i++) if (BOTS[i].elo === e) return BOTS[i]; return BOTS[2]; }

  function uci(m) { return m.from + m.to + (m.promotion || ''); }
  function pickWeighted(items, weights, rnd) {
    var s = 0, i; for (i = 0; i < weights.length; i++) s += weights[i];
    var r = rnd() * s; for (i = 0; i < items.length; i++) { r -= weights[i]; if (r <= 0) return items[i]; }
    return items[items.length - 1];
  }

  /* returns {from,to,promotion} */
  function chooseMove(engine, fen, elo, rnd) {
    rnd = rnd || Math.random;
    var bot = byElo(elo), c = bot.cfg, g = new Chess(fen), legal = g.moves({ verbose: true });
    if (!legal.length) return Promise.resolve(null);
    var asObj = function (m) { return { from: m.from, to: m.to, promotion: m.promotion }; };
    if (c.sf) {
      return engine.search(fen, { movetime: c.movetime, multipv: 1, options: { elo: elo } }).then(function (r) {
        var u = r && r.best; if (!u) return asObj(legal[Math.floor(rnd() * legal.length)]);
        return { from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] };
      });
    }
    // beginner bots: sometimes they do see a mate in one
    var mates = legal.filter(function (m) { return /#/.test(m.san); });
    if (mates.length && rnd() < c.mateP) return Promise.resolve(asObj(mates[0]));
    if (rnd() < c.randomP) {                         // a "random" move - but captures and checks tempt them
      var w = legal.map(function (m) { return 1 + (m.captured ? 1.5 : 0) + (/\+/.test(m.san) ? 1 : 0); });
      return Promise.resolve(asObj(pickWeighted(legal, w, rnd)));
    }
    return engine.search(fen, { depth: c.depth, multipv: c.mpv, options: { skill: c.skill } }).then(function (r) {
      var lines = r ? Object.keys(r.lines).map(function (k) { return r.lines[k]; }).filter(function (l) { return l && l.pv && l.pv[0]; }) : [];
      if (!lines.length) return asObj(legal[Math.floor(rnd() * legal.length)]);
      var top = lines[0].cp;
      var wts = lines.map(function (l) { return Math.exp(-(Math.min(top - l.cp, 1500)) / c.temp); });
      var u = pickWeighted(lines, wts, rnd).pv[0];
      return { from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] };
    });
  }

  /* will a bot accept a draw offer? (only when it is not better) */
  function acceptsDraw(engine, fen, elo) {
    return engine.search(fen, { depth: 10, multipv: 1, options: { skill: 20 } }).then(function (r) {
      var l = r && r.lines[1]; if (!l) return false;
      return l.cp <= 40 + (elo >= 2000 ? 0 : 60);     // cp is from the side to move = the bot
    });
  }

  /* small original avatars: coloured disc + face + one accessory */
  function avatar(bot) {
    var k = BOTS.indexOf(bot), skin = ['#f6d7b5', '#e8b98a', '#f1c9a1', '#d9a679', '#e9c39b'][k];
    var acc = [
      '<circle cx="24" cy="12" r="4" fill="#fff" opacity=".9"/><path d="M14 14c2-8 18-8 20 0z" fill="#ffd54a"/>',                         // chick tuft
      '<path d="M12 19c0-9 7-12 12-12s12 3 12 12c-3-4-7-5-12-5s-9 1-12 5z" fill="#2f2a26"/><circle cx="19" cy="23" r="3.6" fill="none" stroke="#222" stroke-width="1.3"/><circle cx="29" cy="23" r="3.6" fill="none" stroke="#222" stroke-width="1.3"/>',
      '<path d="M11 18c1-9 8-12 13-12s12 3 13 12l-3-3c-6-3-14-3-20 0z" fill="#8a5a2b"/><path d="M13 16h22v3H13z" fill="#e0a030"/>',
      '<path d="M10 24c-1-12 7-17 14-17s15 5 14 17c-2-6-4-8-6-9-5 2-11 2-16 0-3 2-4 4-6 9z" fill="#4a2c20"/><path d="M12 12l4-5 4 4 4-5 4 4 4-4 2 8z" fill="#f0c040" stroke="#b88a1a" stroke-width=".6"/>',
      '<path d="M11 20c0-10 6-14 13-14s13 4 13 14c-3-5-8-6-13-6s-10 1-13 6z" fill="#1d1d1f"/><path d="M15 25h18" stroke="#c00" stroke-width="2.4"/>'
    ][k];
    return '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect width="48" height="48" fill="' + bot.hue + '"/>' +
      '<path d="M4 48c1-9 9-13 20-13s19 4 20 13z" fill="#2b2926" opacity=".35"/>' +
      '<circle cx="24" cy="24" r="12.5" fill="' + skin + '"/>' + acc +
      '<circle cx="19.5" cy="24.5" r="1.6" fill="#222"/><circle cx="28.5" cy="24.5" r="1.6" fill="#222"/>' +
      '<path d="M19 30c3 2.8 7 2.8 10 0" fill="none" stroke="#8a4b3a" stroke-width="1.6" stroke-linecap="round"/></svg>';
  }

  root.Bots = { list: BOTS, byElo: byElo, chooseMove: chooseMove, acceptsDraw: acceptsDraw, avatar: avatar, uci: uci };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Bots;
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
