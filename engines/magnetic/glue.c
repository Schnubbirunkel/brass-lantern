/*
 * Brass Lantern host glue for the Magnetic interpreter core (emu.c).
 * Every ms_* callback is forwarded to JavaScript imports (module "host"),
 * see src/main/magnetic-worker.mjs. Built with tools/build-magnetic.sh.
 *
 * Copyright (C) 2026 Brass Lantern contributors, GPL-2.0-or-later (like Magnetic).
 */

#include <stdlib.h>
#include <string.h>
#include <ctype.h>
#include "defs.h"

#define IMPORT(name) __attribute__((import_module("host"), import_name(name)))

IMPORT("putchar") void h_putchar(int c);
IMPORT("statuschar") void h_statuschar(int c);
IMPORT("flush") void h_flush(void);
IMPORT("getline") int h_getline(char *buf, int max);
IMPORT("showpic") void h_showpic(int num, int mode, type8 *bitmap, int w, int h, type16 *pal, int animated);
IMPORT("save") int h_save(type8 *ptr, int size);
IMPORT("load") int h_load(type8 *ptr, int size);
IMPORT("fatal") void h_fatal(const char *txt);
IMPORT("picfail") void h_picfail(int num);
IMPORT("info") void h_info(int gfx_loaded, int version);

type8 ms_load_file(type8s *name, type8 *ptr, type16 size) { return (type8)h_load(ptr, size); }
type8 ms_save_file(type8s *name, type8 *ptr, type16 size) { return (type8)h_save(ptr, size); }
void ms_statuschar(type8 c) { h_statuschar(c); }
void ms_putchar(type8 c) { h_putchar(c); }
void ms_flush(void) { h_flush(); }
void ms_fatal(type8s *txt) { h_fatal(txt); ms_stop(); }
type8 ms_showhints(struct ms_hint *hints) { return 0; }
void ms_playmusic(type8 *midi_data, type32 length, type16 tempo) {}

static int equals_nocase(const char *a, const char *b)
{
	while (*a && *b) {
		if (tolower((unsigned char)*a) != tolower((unsigned char)*b)) return 0;
		a++; b++;
	}
	return *a == *b;
}

type8 ms_getchar(type8 trans)
{
	static char buf[260];
	static int pos = 0, len = 0;
	if (pos >= len) {
		int n = h_getline(buf, 255);
		if (n < 0) {
			/* the window was closed */
			ms_stop();
			len = pos = 0;
			return 1;
		}
		/* "#undo" (Magnetic's interpreter command) and plain "undo" both undo a move */
		buf[n] = 0;
		if (trans && (equals_nocase(buf, "#undo") || equals_nocase(buf, "undo"))) {
			len = pos = 0;
			return 0;
		}
		buf[n] = '\n';
		len = n + 1;
		pos = 0;
	}
	char c = buf[pos++];
	if (c == '\n') pos = len = 0;
	return (type8)c;
}

/* ---------- pictures and animations ---------- */

static type8 *base = 0, *off = 0;
static type16 pic_w = 0, pic_h = 0, pic_pal[16];

void ms_showpic(type32 c, type8 mode)
{
	type16 w = 0, h = 0;
	type8 animated = 0;
	type8 *raw = mode ? ms_extract(c, &w, &h, pic_pal, &animated) : 0;
	if (mode && !raw) h_picfail((int)c);
	if (raw && w && h) {
		free(base); free(off);
		base = malloc((size_t)w * h);
		off = malloc((size_t)w * h);
		if (base && off) {
			memcpy(base, raw, (size_t)w * h);
			memcpy(off, raw, (size_t)w * h);
			pic_w = w; pic_h = h;
		}
	}
	h_showpic((int)c, mode, raw ? off : 0, w, h, pic_pal, animated);
}

/* Applies the next set of animation frames to a copy of the base picture.
   Returns 0 when the animation has ended. The result is in anim_buffer(). */
__attribute__((export_name("anim_step")))
int anim_step(void)
{
	struct ms_position *positions;
	type16 count, f;
	if (!base || !off) return 0;
	memcpy(off, base, (size_t)pic_w * pic_h);
	if (!ms_animate(&positions, &count)) return 0;
	for (f = 0; f < count; f++) {
		type16 fw, fh;
		type8 *mask;
		type8 *bm = ms_get_anim_frame(positions[f].number, &fw, &fh, &mask);
		int mask_width = (((fw - 1) / 8) + 2) & ~1;
		int x, y;
		if (!bm) continue;
		for (y = 0; y < fh; y++) {
			int py = y + positions[f].y;
			if (py < 0 || py >= pic_h) continue;
			for (x = 0; x < fw; x++) {
				int px = x + positions[f].x;
				if (px < 0 || px >= pic_w) continue;
				if (mask && (mask[y * mask_width + x / 8] & (0x80 >> (x % 8)))) continue;
				off[py * pic_w + px] = bm[y * fw + x];
			}
		}
	}
	return 1;
}

__attribute__((export_name("anim_buffer")))
type8 *anim_buffer(void) { return off; }

int main(int argc, char **argv)
{
	type8 gfx;
	if (argc < 2) return 2;
	gfx = ms_init(argv[1], argc > 2 && argv[2][0] ? argv[2] : 0, argc > 3 && argv[3][0] ? argv[3] : 0, 0);
	if (!gfx) {
		h_fatal("This does not look like a Magnetic Scrolls game file.");
		return 1;
	}
	h_info(gfx == 2, ms_is_magwin() ? 4 : 0);
	while (ms_rungame())
		;
	h_flush();
	ms_freemem();
	return 0;
}
