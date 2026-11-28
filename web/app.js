/* app.js - wires the sidebar, theme, sound toggle, signed-in chip and the five views together. */
(function () {
  'use strict';
  Views.play = new PlayView($('v-play'), 'pvp');
  Views.bot = new PlayView($('v-bot'), 'bot');
  Views.openings = new OpeningsView($('v-openings'));
  Views.puzzles = new PuzzleView($('v-puzzles'));
  Views.about = { onShow: function () { $('v-about').scrollTop = 0; window.scrollTo(0, 0); } };

  document.querySelectorAll('.ni').forEach(b => b.onclick = () => showView(b.dataset.v));
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if (e.key === 'm') { setMuted(!muted); return; }
    const v = Views[curView]; if (v && v.key && v.key(e)) e.preventDefault();
  });

  /* theme: system -> dark -> light */
  const themes = ['system', 'dark', 'light'];
  function applyTheme(t) {
    if (t === 'system') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t);
    $('theme').title = 'Theme: ' + t + ' (click to change)'; store.set('cc_theme', t);
  }
  applyTheme(store.get('cc_theme', 'dark'));
  $('theme').onclick = () => applyTheme(themes[(themes.indexOf(store.get('cc_theme', 'dark')) + 1) % 3]);

  /* sound */
  document.querySelectorAll('[data-mute]').forEach(b => b.onclick = () => setMuted(!muted));
  document.querySelectorAll('[data-mute]').forEach(b => { b.innerHTML = window.UIIcons ? (muted ? UIIcons.soundOff : UIIcons.sound) : (muted ? '🔇' : '🔊'); b.classList.toggle('is-muted', !!muted); });

  /* signed-in chip (set when a chess.com username is entered in Analyze) */
  window.setMeUser = async function (u) {
    u = (u || '').trim();
    $('mname').textContent = u || 'Guest'; $('msub').textContent = u ? 'chess.com player' : 'Not signed in';
    const m = $('mav'); m.innerHTML = '♟︎'; if (!u) return;
    const pic = await avatarOf(u); if (pic) m.innerHTML = '<img src="' + esc(pic) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">';
  };
  setMeUser(store.get('cc_user', ''));
  $('me').onclick = () => { showView('analyze'); document.querySelector('#aright .tab[data-t="pg"]').click(); $('cu').focus(); };

  const first = store.get('cc_view', 'analyze');
  showView(Views[first] ? first : 'analyze');
})();
