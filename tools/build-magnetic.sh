#!/bin/sh
# Builds engines/magnetic/magnetic.wasm (Magnetic Scrolls interpreter core) for WASI.
# Needs clang with the wasm32 target and wasi-libc (Debian/Ubuntu: clang lld wasi-libc libclang-rt-dev-wasm32).
set -e
cd "$(dirname "$0")/../engines/magnetic"
CLANG=${CLANG:-clang}
SYSROOT=${WASI_SYSROOT:-/usr}
$CLANG --target=wasm32-wasi --sysroot="$SYSROOT" -isystem "$SYSROOT/include/wasm32-wasi" -L"$SYSROOT/lib/wasm32-wasi" \
  -O2 -w -fno-strict-aliasing \
  -Wl,--allow-undefined-file=/dev/null -Wl,--export=malloc \
  -Wl,-z,stack-size=1048576 -Wl,--initial-memory=8388608 -Wl,--max-memory=67108864 \
  -o magnetic.wasm emu.c glue.c
ls -l magnetic.wasm
