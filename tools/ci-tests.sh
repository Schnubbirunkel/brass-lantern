#!/bin/sh
# Tests that run in CI with the committed fixture stories (needs xvfb-run).
set -e
cd "$(dirname "$0")/.."
python3 tools/check-i18n.py
node test/magnetic-ifdb.test.mjs
node test/music-live.mjs || true
node test/solutions.test.mjs
node test/library-sync.test.mjs
mkdir -p test/stories
cp -n test/fixtures/advent.z5 test/fixtures/advent.ulx test/stories/ 2>/dev/null || true
xvfb-run -a -s "-screen 0 1400x900x24" node test/run.mjs test/smoke.mjs
xvfb-run -a -s "-screen 0 1400x900x24" node test/run.mjs test/savemap.mjs
xvfb-run -a -s "-screen 0 1400x900x24" node test/run.mjs test/regressions.mjs
xvfb-run -a -s "-screen 0 1400x900x24" node test/run.mjs test/dragstatus.mjs
xvfb-run -a -s "-screen 0 1400x900x24" node test/run.mjs test/minimap.mjs
xvfb-run -a -s "-screen 0 1400x900x24" node test/run.mjs test/roomnames.mjs
xvfb-run -a -s "-screen 0 1400x900x24" node test/run.mjs test/sound.mjs
xvfb-run -a -s "-screen 0 1400x900x24" node test/run.mjs test/anim.mjs
xvfb-run -a -s "-screen 0 1400x900x24" node test/run.mjs test/ambient.mjs
xvfb-run -a -s "-screen 0 1400x900x24" node test/run.mjs test/magnetic.mjs
node test/music-mock.mjs & COMMONS=$!
sleep 0.3
LANTERN_COMMONS_API=http://127.0.0.1:18736/w/api.php LANTERN_OPENVERSE_API=http://127.0.0.1:18736/v1/audio/ LANTERN_RADIO_API=http://127.0.0.1:18736 xvfb-run -a -s "-screen 0 1400x900x24" node test/run.mjs test/music.mjs
kill $COMMONS 2>/dev/null || true
LANTERN_IFDB_BASE=http://127.0.0.1:18737 xvfb-run -a -s "-screen 0 1400x900x24" node test/run.mjs test/walkthrough.mjs
node test/update-mock.mjs & MOCK=$!
trap 'kill $MOCK 2>/dev/null' EXIT
sleep 0.5
FAKE_APPIMAGE=$(mktemp)
LANTERN_UPDATE_URL=http://127.0.0.1:18735/releases/latest LANTERN_UPDATE_TEST=1 LANTERN_UPDATE_DELAY=500 APPIMAGE=$FAKE_APPIMAGE \
  xvfb-run -a -s "-screen 0 1400x900x24" node test/run.mjs test/update.mjs
rm -f "$FAKE_APPIMAGE"
LANTERN_FAKE_WIN=/ xvfb-run -a -s "-screen 0 1400x900x24" node test/run.mjs test/winpaths-ci.mjs
echo "All tests passed."
