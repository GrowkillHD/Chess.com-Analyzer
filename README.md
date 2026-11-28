<div align="center">

# ♟ Chess.com Game Analyzer

**Free, open-source chess game review & practice app for Android — powered by Stockfish 19.**

Made by **[GrowkillHD](https://github.com/GrowkillHD)**

[![License: GPL v3](https://img.shields.io/badge/license-GPL--3.0-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/GrowkillHD/Chess.com-Analyzer)](https://github.com/GrowkillHD/Chess.com-Analyzer/releases/latest)
![Platform](https://img.shields.io/badge/platform-Android%206.0%2B-green)

[**⬇ Download the latest APK**](https://github.com/GrowkillHD/Chess.com-Analyzer/releases/latest)

<img src="docs/screenshot-about.png" alt="About screen" width="260">

</div>

> Independent, unofficial project. Not affiliated with, endorsed by or sponsored by Chess.com or Stockfish.
> "Chess.com" is a trademark of Chess.com, LLC.

## Features

- 📊 **Game Analysis** – review games move by move with Stockfish 19 evaluations, move classifications and an evaluation graph; import games by chess.com username.
- ♟ **Play Chess** – two players on one device, or play Stockfish-based bots at about 500 / 1000 / 1500 / 2000 / 2500 Elo.
- 📖 **Opening Library** – 339 opening lines with Learn and Practise modes.
- 🧩 **Puzzles** – tactics with hints, solutions and a locally saved estimated rating.
- 🎨 **Themes & sounds** – system / dark / light theme and move sounds.
- 📱 **Mobile first** – portrait layout, touch-friendly controls, runs fully on your device (internet is only needed to import chess.com games and to check for updates).

## Install

1. Download `Chess.com_game_analyzer_v.<version>.apk` from the [**Releases**](https://github.com/GrowkillHD/Chess.com-Analyzer/releases/latest) page.
2. Open it on your Android phone (6.0 or newer) and allow *Install unknown apps* for your browser/file manager when asked.

## Updating

Every release is signed with the **same permanent key** and has a **higher version code**, so a new APK installs straight over the old one and keeps your data. Just download the new APK from Releases and open it. The app's **About → Check for updates** button tells you when a newer release exists.

> If you installed an early test build that was signed with a different key, Android will refuse the update ("App not installed"). Uninstall that build once, then install v1.0.0 or newer; all later versions will update normally.

## Build it yourself

You only need Python 3 and the `cryptography` package (no Android SDK):

```bash
pip install cryptography
# one-time: create YOUR signing key (keep it private, never commit it!)
keytool -genkeypair -v -storetype PKCS12 -keystore release.p12 -alias release \
        -keyalg RSA -keysize 2048 -validity 36500 -dname "CN=Your Name"
# build + sign (v1 + v2 signatures, 4-byte aligned)
KEYSTORE_PASSWORD=yourpassword python3 tools/build_apk.py --keystore release.p12
# output: dist/Chess.com_game_analyzer_v.<version>.apk
```

You can also run the web app in a desktop browser by serving `web/` (for example `cd web && python3 -m http.server`).

**Releasing a new version:** change `<meta name="app-version">` in `web/index.html`, build with the *same* keystore, and publish a GitHub release tagged `vX.Y.Z`. The version code is derived automatically (`major*10000 + minor*100 + patch`), so it always increases.

## Project layout

| Path | What it is |
|------|-----------|
| `web/` | The app itself: HTML / CSS / JavaScript (analysis, play, bots, openings, puzzles) and the bundled Stockfish.js engine |
| `android-shell/` | Prebuilt minimal Android WebView wrapper (manifest, dex, resources) that hosts `web/` |
| `tools/build_apk.py` | Packs `web/` + the shell into a signed, update-capable APK |
| `LICENSE` | GNU GPL v3.0 |
| `NOTICE.md` | Copyright, attribution requirement and license terms for reuse |
| `web/THIRD-PARTY-NOTICES.md` | Stockfish.js (GPL-3.0) and chess.js (BSD-3-Clause) notices |

## License & credit

Copyright © 2026 **GrowkillHD**. Licensed under the **[GNU General Public License v3.0](LICENSE)**.

**If you use any of this source code in your own project:**

1. Your project must also be released under the **same GPL-3.0 license**, with its complete source code available.
2. You must keep the copyright and license notices ([`LICENSE`](LICENSE), [`NOTICE.md`](NOTICE.md)).
3. You must give visible credit (for example in your README and in an About screen):
   **"Based on Chess.com Game Analyzer by GrowkillHD — https://github.com/GrowkillHD/Chess.com-Analyzer"**

See [`NOTICE.md`](NOTICE.md) for the full terms. This is not legal advice.

## Credits

- **GrowkillHD** – author and maintainer
- **[Stockfish](https://github.com/official-stockfish/Stockfish)** / **[stockfish.js](https://github.com/nmrugg/stockfish.js)** – chess engine (GPL-3.0)
- **[chess.js](https://github.com/jhlywa/chess.js)** by Jeff Hlywa – move generation and validation (BSD-3-Clause)

## Contributing

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
