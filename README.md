# Brass Lantern

**English** · [Deutsch](README.de.md)

An interactive fiction interpreter for **Windows, macOS and Linux** with an **automatic map** (inspired by [Parchmap](https://github.com/roylaza/parchmap)), a **game library synced with IFDB**, and a bunch of retro styles – from MS-DOS and the classic Mac to green phosphor terminals.

![Playing Adventure with the automap](docs/screenshots/en_2_game.png)

## Features

- **All the common formats:** Z-code (.z3–.z8, .zblorb, including Z6 via Bocfel), Glulx (.ulx, .gblorb – Glulxe or Git), TADS 2 and 3 (.gam, .t3), Hugo (.hex), ADRIFT 4 (.taf) and – experimental – Magnetic Scrolls (.mag, with pictures and animations from the matching .gfx file, music from the .snd file and a hint browser for the .hnt file). Pictures in Blorb files are displayed, and sound (AIFF, Ogg, MP3) is played.
- **Automap:** rooms are detected from the status line and bold room headings, and connected as you move (English and German direction words). Up/down switch levels, in/out are drawn dashed. Double-click a room to walk there, drag rooms around, add notes, search the room list, export as SVG. The mouse wheel zooms, and on big maps a minimap in the corner shows the whole level – click or drag it to jump. The map can be hidden (Ctrl/⌘+M).
- **The map belongs to your saved game:** a new game starts with an empty map, `save` stores the map with the save file and `restore` brings back exactly that map – no spoilers from your furthest playthrough. Room notes survive across saves.
- **Library:** pick one or more game folders; Brass Lantern lists every story with cover art, author, year, format and rating, and shows description, genre, play time and tags in a side panel. Data comes from the [Interactive Fiction Database](https://ifdb.org) (matched by IFID, falling back to the title; you can choose the right entry by hand). Sync can be turned off.
- **Local files:** open any story via dialog, drag & drop, “Open with …” or the command line.
- **Comfort:** command history, Tab completion from the game text, `/goto room`, `/note text`, save/restore buttons in the top bar, transcripts.
- **17 styles:** Lectrote (Classic, Sepia, Slate), Gargoyle (light, lamplight), Parchmap (dark, light), MS-DOS (Frotz blue, Infocom black – VGA font and F-key bar), EGA role-playing (blue double frames like the Ultima games), 16-bit console (blue gradient windows like a 90s console RPG), Classic Mac System 7, Mac OS 9 Platinum, green and amber phosphor (CRT), parchment, papyrus scroll (rolled ends, red rubrics). Typeface, size, line spacing, text width and a CRT effect can be set for any style.
- **Background music & ambience:** a built-in player (♪ Music, F8) with a free search: type a mood, place or genre (“dungeon”, “celtic tavern”, “sci-fi drone”) or pick one of 21 mood buttons. It searches hundreds of thousands of Creative-Commons tracks and sounds via [Openverse](https://openverse.org) (Jamendo, Freesound, ccMixter, Wikimedia Commons …) and over 50,000 internet radio stations via [radio-browser.info](https://www.radio-browser.info). Music and ambience play on two channels at once with their own volume; author and licence are shown with every track. Favourites and your own stream or file URLs are kept.
- **Walkthroughs from IFDB:** when IFDB has a walkthrough or hints file for a game, Brass Lantern shows it in a floating window (Walkthrough, F9) that can be moved, resized and zoomed and matches the current style. It remembers its place, size and your reading position in every walkthrough; each file is downloaded only once.
- **Smooth animations:** a text cursor that glides as you type (like in recent Microsoft Word versions), a player marker that hops from room to room, newly found rooms and passages that draw themselves in, soft camera moves and fading text. Can be switched off in the settings.
- **A burning lantern and living styles:** the lantern in the logo glows and flickers, and every style has a small, quiet movement of its own – candlelight on parchment, dust above the papyrus, twinkling stars, marching ants in System 7. The same setting switches it off, and it respects the system's “reduce motion”.
- **Updates built in:** Brass Lantern checks GitHub for new versions on start (or via *Help → Check for Updates …*) and installs them with one click (Windows installer, AppImage, macOS; the .deb and the portable zip are downloaded for you). The installed version is shown under *Settings → About Brass Lantern*.
- **Interface language:** English (default) or German.

| | |
|---|---|
| ![Library](docs/screenshots/en_1_library.png) | ![MS-DOS style](docs/screenshots/en_3_dos.png) |
| ![Classic Mac style](docs/screenshots/en_4_mac.png) | ![Green phosphor style](docs/screenshots/en_5_crt.png) |
| ![Gargoyle lamplight](docs/screenshots/en_6_gargoyle.png) | ![Parchmap style](docs/screenshots/en_7_parchmap.png) |
| ![EGA role-playing style](docs/screenshots/en_9_ega.png) | ![All styles](docs/screenshots/en_8_styles.png) |
| ![Papyrus scroll style](docs/screenshots/en_10_papyrus.png) | ![16-bit console style](docs/screenshots/en_11_snes.png) |
| ![Music & ambience player](docs/screenshots/en_12_music.png) | ![Walkthrough in its own window](docs/screenshots/en_13_walkthrough.png) |

## Download & install

Grab the files from the [releases page](https://github.com/Schnubbirunkel/brass-lantern/releases/latest).

- **Windows:** `BrassLantern-Setup-<version>.exe` (installs per user, no admin rights) or the portable `…-win.zip`. The installer isn't signed, so SmartScreen may warn you: “More info” → “Run anyway”.
- **macOS:** `…-mac-arm64.zip` for Apple Silicon, `…-mac-intel.zip` for Intel. The app isn't notarised; after moving it to Applications run once:
  ```sh
  xattr -cr "/Applications/Brass Lantern.app"
  ```
- **Linux:** the `.AppImage` (`chmod +x` and run) or the `.deb` (`sudo apt install ./brass-lantern_<version>_amd64.deb`).

## Building from source

Requires Node.js 22 or newer.

```sh
npm install
npm start            # run from source
npm run dist:linux   # AppImage + .deb
npm run dist:mac     # macOS zips (on a Mac they get ad-hoc signed)
npm run dist:win     # Windows zip + NSIS installer (works on Linux/macOS too)
```

GitHub Actions (`.github/workflows/build.yml`) tests and builds every push for all platforms and takes the screenshots in `docs/screenshots` (German and English). The version lives in the file `VERSION`; when a push to `main` carries a version without a release, the release `v<VERSION>` is published automatically with all builds and screenshots (notes from `docs/release-notes/v<VERSION>.md`).

```sh
npm test             # tests with the stories in test/fixtures (needs xvfb-run)
npm run screenshots  # regenerate docs/screenshots
```

## How it's built

- `src/main/` – Electron main process, format detection and IFIDs, game library and IFDB client, engine host (every story runs in its own utility process)
- `src/renderer/js/glkote.js` – a GlkOte-protocol display (buffer, grid and graphics windows, input, styles)
- `src/renderer/js/automap.js`, `mapview.js` – room detection, map graph and SVG map
- `src/renderer/js/sound.js` – Glk sound channels on WebAudio (with an AIFF decoder)
- `src/renderer/js/typing.js` – the gliding text cursor
- `src/main/magnetic-host.mjs`, `magnetic-worker.mjs`, `engines/magnetic/` – Magnetic Scrolls: the Magnetic interpreter core compiled to WebAssembly (`tools/build-magnetic.sh`)
- `src/main/updater.js`, `src/renderer/js/update.js` – the updater
- `src/renderer/css/themes.css` – all styles
- `src/shared/en.json` – English interface strings (German is the source language)
- `tools/bitmap2ttf.py` – builds the VGA and Chicago-like pixel fonts from bitmap fonts

## Licences

The interpreters come from [emglken](https://github.com/curiousdannii/emglken): Bocfel, Glulxe, Git and Hugo are MIT/BSD-licensed, TADS and SCARE are GPL-2.0. Magnetic Scrolls games run on [Magnetic](https://github.com/DavidKinder/Magnetic) by Niclas Karlsson, David Kinder, Stefan Meier and Paul David Doherty (GPL-2.0). So Brass Lantern as a whole is GPL-3.0-or-later. Fonts from Fontsource (SIL OFL). The pixel fonts are based on the bitmap fonts in VileR's [vga-text-mode-fonts](https://github.com/viler-int10h/vga-text-mode-fonts). Screenshots show *Adventure* (Crowther & Woods, Inform port by Graham Nelson) and *Bronze* by Emily Short.
