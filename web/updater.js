/* updater.js - "Check for updates" button in the About page.
   Asks the public GitHub Releases API for the latest release of this project and compares it
   with the version in <meta name="app-version">. It never downloads or installs anything by
   itself: it only shows a link to the official release page. */
(function () {
  'use strict';
  var REPO = 'GrowkillHD/Chess.com-Analyzer';
  var btn = document.getElementById('check-update');
  var msg = document.getElementById('update-msg');
  if (!btn || !msg) return;

  var meta = document.querySelector('meta[name="app-version"]');
  var current = meta ? meta.content : '0.0.0';
  var verEl = document.getElementById('about-ver');
  if (verEl) verEl.textContent = current;

  function parse(v) {
    return String(v).replace(/^[^0-9]*/, '').split(/[.\-+]/).slice(0, 3).map(function (n) { return parseInt(n, 10) || 0; });
  }
  function newer(a, b) { // true when a > b
    var x = parse(a), y = parse(b);
    for (var i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
    return false;
  }
  function say(text, url, linkText) {
    msg.textContent = text + ' ';
    if (url) {
      var a = document.createElement('a');
      a.href = url; a.target = '_self'; a.rel = 'noopener noreferrer'; a.textContent = linkText || 'Open release page';
      msg.appendChild(a);
    }
  }

  btn.addEventListener('click', function () {
    btn.disabled = true; say('Checking for updates…');
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 12000);
    fetch('https://api.github.com/repos/' + REPO + '/releases/latest', {
      headers: { 'Accept': 'application/vnd.github+json' }, signal: ctl ? ctl.signal : undefined
    }).then(function (r) {
      if (r.status === 404) return null;                       // no release published yet
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (rel) {
      if (!rel || !rel.tag_name) { say('No published release found yet.'); return; }
      if (newer(rel.tag_name, current)) {
        say('Update available: ' + rel.tag_name + ' (you have v' + current + '). Download the APK from the release page and install it over this app — your data is kept.', rel.html_url, 'Open release page ↗');
      } else {
        say('You are up to date (v' + current + ').');
      }
    }).catch(function () {
      say('Could not check for updates. Check your internet connection and try again.');
    }).then(function () { clearTimeout(timer); btn.disabled = false; });
  });
})();
