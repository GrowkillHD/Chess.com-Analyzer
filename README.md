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

## Run it in a web browser (local web server)

The app is plain HTML / CSS / JavaScript, so you can also use it in Brave, Chrome, Firefox or Edge on a computer. It must be opened through a small local web server — **double-clicking `index.html` will not work**, because browsers block the Stockfish engine (WebAssembly) on `file://` pages.

### Windows

> The pictures below are simple illustrations of each step; the last one shows the real app.

1. **Install Python** from <https://www.python.org/downloads/>. On the first installer screen, tick **"Add python.exe to PATH"**, then click *Install Now*.
2. **Get the app files:** on this page click the green **Code** button → **Download ZIP**, then right-click the ZIP → **Extract All**.

   <img src="docs/guide/step-1-download-zip.png" alt="Step 1: Code button, then Download ZIP" width="640">

3. **Open the `web` folder** inside the extracted folder (the one that contains `index.html`).
4. Click the folder's **address bar**, type `cmd` and press **Enter**. A black window opens in that folder.

   <img src="docs/guide/step-2-open-cmd.png" alt="Step 2: type cmd in the folder address bar" width="640">

5. Type this and press Enter:
   ```
   python -m http.server 8000
   ```

   <img src="docs/guide/step-3-run-server.png" alt="Step 3: run python -m http.server 8000" width="640">

6. Open your browser and go to **<http://localhost:8000>**. The app loads — use the menu (left side on a computer, bottom bar on a phone) to switch between Analyze, Play, Play Bots, Openings, Puzzles and About.

   <img src="docs/guide/step-4-open-browser.png" alt="Step 4: open http://localhost:8000 in the browser" width="640">

7. To stop the server, click the black window and press **Ctrl + C**.

**One-click start (optional):** in the `web` folder create a text file named `start.bat` with this content, then double-click it whenever you want to play:

```bat
@echo off
start http://localhost:8000
python -m http.server 8000
```

### macOS / Linux

```bash
cd web
python3 -m http.server 8000
# then open http://localhost:8000
```

### Use it on your phone through your computer (same Wi-Fi)

Run the server as above, find your computer's local IP (Windows: `ipconfig` → *IPv4 Address*, for example `192.168.1.20`), then open `http://192.168.1.20:8000` in the phone's browser. Allow Python through the firewall if Windows asks, and only do this on a network you trust.

### Host it online for free (GitHub Pages)

1. In your repository open **Settings → Pages**.
2. Under **Source** choose **Deploy from a branch**, branch `main`, folder `/ (root)`, then **Save**.
3. After 1–2 minutes the app is live at `https://<your-username>.github.io/<repository-name>/web/` (keep the `/web/` at the end).

> Importing games from chess.com by link may be limited on a hosted page. Run it through `localhost` or use the Android app for the full experience.

### Troubleshooting

| Problem | Fix |
|---------|-----|
| `'python' is not recognized` | Re-run the Python installer and tick **Add python.exe to PATH**, or try `py -m http.server 8000`. |
| `Address already in use` | Use another port, e.g. `python -m http.server 8080`, and open `http://localhost:8080`. |
| Page is blank or the engine never loads | Make sure the address starts with `http://localhost`, not `file://`, then hard-refresh with **Ctrl + F5**. |
| Old version still shows after an update | Hard-refresh with **Ctrl + F5**. |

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

To run the web version in a browser, see [Run it in a web browser](#run-it-in-a-web-browser-local-web-server).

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
