# Brass Lantern

[English](README.md) · **Deutsch**

Ein Interpreter für Interactive Fiction für Windows, macOS und Linux, mit automatischer Karte im Stil von Parchmap und einer Spielebibliothek, die mit IFDB abgeglichen wird.

![Adventure mit automatischer Karte](docs/screenshots/de_2_game.png)

## Was es kann

- **Formate:** Z-Code (.z3 bis .z8, .zblorb, auch Z6 über Bocfel), Glulx (.ulx, .gblorb, wahlweise Glulxe oder Git), TADS 2 und 3 (.gam, .t3), Hugo (.hex), ADRIFT 4 (.taf) und – experimentell – Magnetic Scrolls (.mag, mit Bildern und Animationen aus der passenden .gfx-Datei, Musik aus der .snd-Datei und Hinweis-Fenster für die .hnt-Datei). Blorb-Dateien zeigen Titelbild, Titel und Autor in der Bibliothek, Bilder im Spiel werden dargestellt und Ton (AIFF, Ogg, MP3) wird abgespielt.
- **Bibliothek:** Lege unter „Ordner …“ (oder in den Einstellungen) einen oder mehrere Spieleordner fest, auf Wunsch mit Unterordnern. Brass Lantern liest alle Story-Dateien ein und zeigt sie als Liste mit Titelbild, Autor, Jahr, Format und Bewertung. Rechts stehen Beschreibung, Genre, Spieldauer und Tags. Suche und Sortierung nach Titel, Autor, zuletzt gespielt, Bewertung, Jahr und Format.
- **IFDB-Abgleich:** Die Spiele werden über ihre IFID (Treaty of Babel: UUID, ZCODE-/GLULX-Kennung, TADS-GameInfo oder MD5) bei ifdb.org nachgeschlagen, ersatzweise über den Titel. Titelbilder und Daten werden lokal zwischengespeichert. Falsche oder fehlende Treffer kannst du mit „IFDB-Eintrag wählen …“ selbst zuordnen. Den Abgleich kannst du abschalten.
- **Einzelne Dateien:** Öffnen über den Dialog, per Drag & Drop, über „Öffnen mit …“ im Dateimanager oder als Argument (`brass-lantern spiel.z5`). Solche Dateien erscheinen ebenfalls in der Bibliothek.
- **Automapping:** Raumerkennung über die Statuszeile und fette Raumüberschriften. Bewegungen werden als Verbindungen eingetragen (englische und deutsche Richtungswörter). Hoch und Runter wechseln die Ebene, Rein und Raus werden gestrichelt gezeichnet.
  - Doppelklick auf einen Raum: Brass Lantern läuft automatisch dorthin.
  - Räume lassen sich verschieben, umbenennen, löschen und mit Notizen versehen.
  - Raumliste mit Suche, Kompass mit bekannten Ausgängen, Export als SVG.
  - Das Mausrad zoomt. Bei großen Karten zeigt eine Übersichtskarte in der Ecke die ganze Ebene – ein Klick oder Ziehen darauf springt dorthin.
  - Die Karte gehört zum Spielstand: Ein neues Spiel beginnt mit leerer Karte, „save“ sichert die Karte mit, „restore“ stellt genau diesen Kartenstand wieder her. Raumnotizen bleiben über alle Spielstände hinweg erhalten.
  - Die Karte lässt sich ausblenden (Strg/⌘+M, F2, `/map`).
- **Hintergrundmusik & Ambiente:** Ein eingebauter Player (♪ Musik, F8) mit freier Suche: Stimmung, Ort oder Genre eintippen („dungeon“, „celtic tavern“, „sci-fi drone“) oder einen von 21 Stimmungs-Knöpfen wählen. Gesucht wird in Hunderttausenden Creative-Commons-Stücken und -Geräuschen über [Openverse](https://openverse.org) (Jamendo, Freesound, ccMixter, Wikimedia Commons …) und in über 50.000 Internetradios über [radio-browser.info](https://www.radio-browser.info). Musik und Ambiente laufen auf zwei Kanälen gleichzeitig mit eigener Lautstärke; Urheber und Lizenz stehen bei jedem Titel. Favoriten und eigene Stream- oder Datei-URLs bleiben gespeichert.
- **Lösungen von IFDB:** Hat IFDB eine Lösung oder Hinweisdatei zum Spiel, zeigt Brass Lantern sie in einem schwebenden Fenster (Lösung, F9), das sich verschieben, in der Größe ändern und zoomen lässt und zum Stil passt. Es merkt sich Platz, Größe und die Lesestelle jeder Lösung; heruntergeladen wird jede Lösung nur einmal.
- **Weiche Animationen:** Beim Schreiben gleitet der Cursor flüssig mit (wie in neueren Microsoft-Word-Versionen), die Spielfigur hüpft auf der Karte von Raum zu Raum, neu entdeckte Räume und Wege zeichnen sich ein, die Kamera fährt sanft mit und neuer Text blendet weich ein. Abschaltbar in den Einstellungen.
- **Brennende Laterne und lebendige Stile:** Die Laterne im Logo leuchtet und flackert, und jeder Stil hat eine eigene kleine, ruhige Bewegung – Kerzenschein auf dem Pergament, Staub über dem Papyrus, funkelnde Sterne, laufende Ameisen in System 7. Dieselbe Einstellung schaltet das ab, und „Bewegung reduzieren“ des Systems wird beachtet.
- **Eingebauter Updater:** Beim Start schaut Brass Lantern auf GitHub nach neuen Versionen (oder über *Hilfe → Nach Updates suchen …*) und installiert sie mit einem Klick (Windows-Installer, AppImage, macOS; .deb und die portable ZIP werden heruntergeladen). Die installierte Version steht unter *Einstellungen → Über Brass Lantern*.
- **Sprache:** Englisch (Standard) oder Deutsch, umschaltbar in den Einstellungen.
- **Komfort:** Befehlsverlauf (↑/↓), Autovervollständigung aus dem Spieltext (Tab), Befehle wie `/goto Küche` und `/note …`, Speichern und Laden mit normalem Dateidialog, Transkript-Export.
- **17 Stile:** Lectrote (Klassisch, Sepia, Schiefer), Gargoyle (hell, Lampenlicht), Parchmap (dunkel, hell), MS-DOS (Frotz-Blau, Infocom-Schwarz, mit VGA-Pixelschrift und F-Tastenleiste), EGA-Rollenspiel (blaue Doppelrahmen wie in den Ultima-Spielen), 16-Bit-Konsole (blaue Verlaufsfenster wie in Konsolen-Rollenspielen der 90er), Classic Mac System 7 (Nadelstreifen, Chicago-artige Pixelschrift), Mac OS 9 Platinum, Phosphor-Grün und -Bernstein (CRT), Pergament, Papyrusrolle (Rollen oben und unten, rote Rubriken). Dazu lassen sich Schriftart, Schriftgröße, Zeilenabstand, Textbreite und ein CRT-Effekt für jeden Stil einstellen.

| | |
|---|---|
| ![Bibliothek](docs/screenshots/de_1_library.png) | ![MS-DOS-Stil](docs/screenshots/de_3_dos.png) |
| ![Classic-Mac-Stil](docs/screenshots/de_4_mac.png) | ![Phosphor-Grün](docs/screenshots/de_5_crt.png) |
| ![Gargoyle · Lampenlicht](docs/screenshots/de_6_gargoyle.png) | ![Parchmap-Stil](docs/screenshots/de_7_parchmap.png) |
| ![EGA-Rollenspiel-Stil](docs/screenshots/de_9_ega.png) | ![Alle Stile](docs/screenshots/de_8_styles.png) |
| ![Papyrusrolle](docs/screenshots/de_10_papyrus.png) | ![16-Bit-Konsole](docs/screenshots/de_11_snes.png) |
| ![Musik & Ambiente](docs/screenshots/de_12_music.png) | ![Lösung im eigenen Fenster](docs/screenshots/de_13_walkthrough.png) |

## Installation

Die fertigen Programme gibt es auf der [Release-Seite](https://github.com/Schnubbirunkel/brass-lantern/releases/latest).

### Windows
- **Installer:** `BrassLantern-Setup-1.2.0-x64.exe` (bzw. `-arm64` für Windows auf ARM). Da der Installer nicht signiert ist, zeigt Windows SmartScreen eine Warnung: „Weitere Informationen“ → „Trotzdem ausführen“.
- **Ohne Installation:** `Brass Lantern-1.2.0-win.zip` entpacken und `Brass Lantern.exe` starten.

### Linux
- **AppImage:** `chmod +x "Brass Lantern-1.2.0.AppImage"` und dann starten.
- **Debian/Ubuntu:** `sudo apt install ./brass-lantern_1.2.0_amd64.deb`

### macOS
Die Mac-Version ist nicht notarisiert. Nach dem Verschieben in „Programme“ einmal im Terminal ausführen:

```sh
xattr -cr "/Applications/Brass Lantern.app"
```

`-mac-arm64.zip` ist für Apple Silicon (M1 und neuer), die andere Datei für Intel-Macs.

Alternativ kannst du die App direkt auf dem Mac aus dem Quellcode bauen. Dann wird sie automatisch ad-hoc signiert:

```sh
npm install
npm run dist:mac
```

## Aus dem Quellcode starten

```sh
npm install
npm start
```

Node.js 22 oder neuer wird benötigt.

## Versionen und Releases

Die Versionsnummer steht in der Datei `VERSION`. GitHub Actions (`.github/workflows/build.yml`) testet und baut jeden Push für alle Plattformen und erzeugt die Screenshots in `docs/screenshots` (Deutsch und Englisch). Hat die Version in `VERSION` noch kein Release, wird `v<VERSION>` automatisch veröffentlicht – mit allen Programmdateien und Screenshots, Notizen aus `docs/release-notes/v<VERSION>.md`.

```sh
npm test             # Tests mit den Geschichten aus test/fixtures (braucht xvfb-run)
npm run screenshots  # Screenshots neu erzeugen
```

## Aufbau

- `src/main/` – Electron-Hauptprozess, Formaterkennung, Engine-Host (jede Geschichte läuft in einem eigenen Utility-Prozess)
- `src/renderer/js/glkote.js` – eigene GlkOte-Darstellung (Text-, Grid- und Grafikfenster, Eingabe, Stile)
- `src/renderer/js/automap.js` – Raumerkennung und Kartengraph
- `src/renderer/js/mapview.js` – SVG-Karte
- `src/renderer/js/sound.js` – Glk-Soundkanäle über WebAudio (mit AIFF-Decoder)
- `src/renderer/js/typing.js` – der gleitende Textcursor
- `src/main/magnetic-host.mjs`, `magnetic-worker.mjs`, `engines/magnetic/` – Magnetic Scrolls: der Magnetic-Interpreterkern als WebAssembly (`tools/build-magnetic.sh`)
- `src/main/updater.js`, `src/renderer/js/update.js` – der Updater
- `src/renderer/css/themes.css` – alle Stile
- `tools/bitmap2ttf.py` – erzeugt die VGA- und Chicago-artigen Pixelschriften aus Bitmap-Fonts

## Lizenzen

Die Interpreter stammen aus [emglken](https://github.com/curiousdannii/emglken): Bocfel, Glulxe, Git und Hugo stehen unter MIT- bzw. BSD-Lizenz, TADS und SCARE unter GPL-2.0. Magnetic-Scrolls-Spiele laufen mit [Magnetic](https://github.com/DavidKinder/Magnetic) von Niclas Karlsson, David Kinder, Stefan Meier und Paul David Doherty (GPL-2.0). Deshalb steht Brass Lantern als Ganzes unter der GPL. Die Schriften stammen von Fontsource (SIL OFL). Die Pixelschriften basieren auf den Bitmap-Fonts aus VileRs Sammlung [vga-text-mode-fonts](https://github.com/viler-int10h/vga-text-mode-fonts). Die Idee für das Automapping kommt von [Parchmap](https://github.com/roylaza/parchmap).
