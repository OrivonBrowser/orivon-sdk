// pkgs: gdk-pixbuf-2.0 libpng libjpeg libtiff-4 libwebp libwebpdemux libwebpmux
/* Every format gdk-pixbuf loads and saves, and libpng, libjpeg, libtiff and libwebp (animation too) used directly. */
#include <gdk-pixbuf/gdk-pixbuf.h>
#include <png.h>
#include <jpeglib.h>
#include <setjmp.h>
#include <tiffio.h>
#include <webp/decode.h>
#include <webp/encode.h>
#include <webp/demux.h>
#include "p.h"
static const char *dir;
static const char *at (const char *name) { static char b[256]; snprintf (b, sizeof b, "%s/%s", dir, name); return b; }
static void sum (GdkPixbuf *p, char *out, size_t n) {
	const guchar *d = gdk_pixbuf_read_pixels (p); int w = gdk_pixbuf_get_width (p), h = gdk_pixbuf_get_height (p), c = gdk_pixbuf_get_n_channels (p), s = gdk_pixbuf_get_rowstride (p); unsigned long t = 0;
	for (int y = 0; y < h; y++) for (int x = 0; x < w * c; x++) t += d[y * s + x];
	snprintf (out, n, "%dx%d c=%d sum=%lu", w, h, c, t);
}
static const char *files[] = { "a.png", "pal.png", "deep.png", "a.jpg", "prog.jpg", "cmyk.jpg", "gray.jpg", "t-None.tif", "t-LZW.tif", "t-Zip.tif", "t-JPEG.tif", "t-RLE.tif", "t-G4.tif", "a.gif", "anim.gif", "a.bmp", "a.ico", "a.tga", "a.ppm", "a.xpm", "a.xbm", "a.webp", "a.svg", "a.cur", "a.ani", "a.qtif", "a.icns", "p1.pbm", "p2.pgm", "p5.pgm", "p3.ppm", "cut.png", "cut.jpg", "bad.png", "none.png" };
static void pixbuf (void) {
	for (unsigned i = 0; i < sizeof files / sizeof *files; i++) {
		char id[48], s[96]; snprintf (id, sizeof id, "pixbuf.load.%s", files[i]); GError *e = NULL; GdkPixbuf *p = gdk_pixbuf_new_from_file (at (files[i]), &e);
		if (p) { sum (p, s, sizeof s); P (id, "%s", s); g_object_unref (p); } else { P (id, "error %s %d", g_quark_to_string (e->domain), e->code); g_clear_error (&e); }
	}
	GError *e = NULL; GdkPixbufAnimation *a = gdk_pixbuf_animation_new_from_file (at ("anim.gif"), &e);
	P ("pixbuf.anim.gif", "%d", a ? !gdk_pixbuf_animation_is_static_image (a) : -1);
	GdkPixbuf *base = gdk_pixbuf_new_from_file (at ("a.png"), NULL);
	static const char *types[] = { "png", "jpeg", "tiff", "ico", "bmp" };
	for (int i = 0; base && i < 5; i++) {
		char id[32], out[32]; snprintf (id, sizeof id, "pixbuf.save.%s", types[i]); snprintf (out, sizeof out, "/tmp/s.%s", types[i]);
		gboolean ok = gdk_pixbuf_save (base, out, types[i], &e, NULL); GdkPixbuf *q = ok ? gdk_pixbuf_new_from_file (out, &e) : NULL; char s[96] = "-"; if (q) sum (q, s, sizeof s);
		P (id, "%d %s", ok, s); if (e) { fprintf (stderr, "%s: %s\n", types[i], e->message); g_clear_error (&e); }
	}
	if (base) {
		GdkPixbuf *sc = gdk_pixbuf_scale_simple (base, 17, 11, GDK_INTERP_BILINEAR); char s[96]; sum (sc, s, sizeof s); P ("pixbuf.scale", "%s", s);
		GdkPixbuf *ro = gdk_pixbuf_rotate_simple (base, GDK_PIXBUF_ROTATE_CLOCKWISE); sum (ro, s, sizeof s); P ("pixbuf.rotate", "%s", s);
		GSList *f = gdk_pixbuf_get_formats (); P ("pixbuf.formats", "%d", g_slist_length (f) >= 10);
	}
	GdkPixbufLoader *l = gdk_pixbuf_loader_new (); gchar *data; gsize n; int ok = g_file_get_contents (at ("a.png"), &data, &n, NULL);
	for (gsize i = 0; ok && i < n; i += 7) ok = gdk_pixbuf_loader_write (l, (guchar *) data + i, MIN (7, n - i), &e);
	P ("pixbuf.loader.incremental", "%d %d", ok, gdk_pixbuf_loader_close (l, &e) && gdk_pixbuf_loader_get_pixbuf (l) != NULL);
}
static void png (void) {
	png_image img = { .version = PNG_IMAGE_VERSION }; int ok = png_image_begin_read_from_file (&img, at ("a.png")); img.format = PNG_FORMAT_RGBA;
	static png_byte buf[8 * 6 * 4]; ok = ok && png_image_finish_read (&img, NULL, buf, 0, NULL); unsigned long t = 0; for (unsigned i = 0; i < sizeof buf; i++) t += buf[i];
	P ("png.read", "%d %ux%u %lu", ok, img.width, img.height, t);
	P ("png.write", "%d", png_image_write_to_file (&img, "/tmp/w.png", 0, buf, 0, NULL));
	png_image bad = { .version = PNG_IMAGE_VERSION }; P ("png.bad", "%d", png_image_begin_read_from_file (&bad, at ("bad.png")));
	/* The classic reader with its longjmp on a cut file. */
	png_structp p = png_create_read_struct (PNG_LIBPNG_VER_STRING, 0, 0, 0); png_infop info = png_create_info_struct (p); FILE *f = fopen (at ("cut.png"), "rb");
	if (setjmp (png_jmpbuf (p))) P ("png.longjmp", "caught"); else { png_init_io (p, f); png_read_png (p, info, 0, 0); P ("png.longjmp", "not raised"); }
}
struct err { struct jpeg_error_mgr m; jmp_buf j; };
static void fail (j_common_ptr c) { longjmp (((struct err *) c->err)->j, 1); }
static void jpeg (void) {
	struct jpeg_decompress_struct d; struct err e; d.err = jpeg_std_error (&e.m); e.m.error_exit = fail;
	const char *names[] = { "a.jpg", "prog.jpg", "cmyk.jpg", "bad.png" };
	for (int i = 0; i < 4; i++) {
		char id[32]; snprintf (id, sizeof id, "jpeg.read.%s", names[i]); FILE *f = fopen (at (names[i]), "rb"); if (!f) { P (id, "nofile"); continue; }
		if (setjmp (e.j)) { P (id, "error"); jpeg_destroy_decompress (&d); fclose (f); continue; }
		jpeg_create_decompress (&d); jpeg_stdio_src (&d, f); jpeg_read_header (&d, TRUE); jpeg_start_decompress (&d);
		JSAMPLE row[64]; JSAMPROW rows[1] = { row }; unsigned long t = 0; while (d.output_scanline < d.output_height) { jpeg_read_scanlines (&d, rows, 1); for (unsigned x = 0; x < d.output_width * d.output_components; x++) t += row[x]; }
		P (id, "%ux%u c=%d sum=%lu", d.output_width, d.output_height, d.output_components, t); jpeg_finish_decompress (&d); jpeg_destroy_decompress (&d); fclose (f);
	}
}
static void tiff (void) {
	static const int comp[] = { COMPRESSION_NONE, COMPRESSION_LZW, COMPRESSION_ADOBE_DEFLATE, COMPRESSION_JPEG, COMPRESSION_PACKBITS, COMPRESSION_CCITTFAX4, COMPRESSION_LZMA, COMPRESSION_ZSTD, COMPRESSION_WEBP, COMPRESSION_JBIG };
	static const char *cn[] = { "none", "lzw", "deflate", "jpeg", "packbits", "ccitt4", "lzma", "zstd", "webp", "jbig" };
	TIFFSetErrorHandler (NULL); TIFFSetWarningHandler (NULL);
	for (int i = 0; i < 10; i++) {
		char id[32]; snprintf (id, sizeof id, "tiff.codec.%s", cn[i]); P (id, "%d", TIFFIsCODECConfigured (comp[i]));
	}
	for (int i = 0; i < 5; i++) {
		char id[32]; snprintf (id, sizeof id, "tiff.roundtrip.%s", cn[i]); TIFF *t = TIFFOpen ("/tmp/r.tif", "w"); unsigned char row[24];
		TIFFSetField (t, TIFFTAG_IMAGEWIDTH, 8); TIFFSetField (t, TIFFTAG_IMAGELENGTH, 8); TIFFSetField (t, TIFFTAG_SAMPLESPERPIXEL, 3); TIFFSetField (t, TIFFTAG_BITSPERSAMPLE, 8);
		TIFFSetField (t, TIFFTAG_PHOTOMETRIC, comp[i] == COMPRESSION_JPEG ? PHOTOMETRIC_YCBCR : PHOTOMETRIC_RGB); TIFFSetField (t, TIFFTAG_PLANARCONFIG, PLANARCONFIG_CONTIG); TIFFSetField (t, TIFFTAG_ROWSPERSTRIP, 8);
		int ok = TIFFSetField (t, TIFFTAG_COMPRESSION, comp[i]); if (comp[i] == COMPRESSION_JPEG) TIFFSetField (t, TIFFTAG_JPEGCOLORMODE, JPEGCOLORMODE_RGB);
		for (int y = 0; y < 8; y++) { memset (row, y * 30, sizeof row); if (ok) ok = TIFFWriteScanline (t, row, y, 0) == 1; }
		TIFFClose (t); t = TIFFOpen ("/tmp/r.tif", "r"); unsigned long s = 0; for (int y = 0; ok && y < 8; y++) { ok = TIFFReadScanline (t, row, y, 0) == 1; for (int x = 0; x < 24; x++) s += row[x]; } if (t) TIFFClose (t);
		P (id, "%d %lu", ok, s);
	}
}
static void webp (void) {
	const char *names[] = { "a.webp", "lossy.webp", "anim.webp" };
	for (int i = 0; i < 3; i++) {
		gchar *d = NULL; gsize n = 0; g_file_get_contents (at (names[i]), &d, &n, NULL); int w = 0, h = 0; char id[32];
		snprintf (id, sizeof id, "webp.info.%s", names[i]); int ok = WebPGetInfo ((uint8_t *) d, n, &w, &h); P (id, "%d %dx%d", ok, w, h);
		if (i < 2) { uint8_t *px = WebPDecodeRGBA ((uint8_t *) d, n, &w, &h); unsigned long t = 0; for (int k = 0; px && k < w * h * 4; k++) t += px[k]; snprintf (id, sizeof id, "webp.decode.%s", names[i]); P (id, "%d %lu", px != NULL, t); }
		else {
			WebPData data = { (uint8_t *) d, n }; WebPAnimDecoderOptions o; WebPAnimDecoderOptionsInit (&o); o.use_threads = 1; WebPAnimDecoder *dec = WebPAnimDecoderNew (&data, &o); WebPAnimInfo info = { 0 };
			if (dec) WebPAnimDecoderGetInfo (dec, &info); P ("webp.anim.info", "%d frames=%u loop=%u", dec != NULL, info.frame_count, info.loop_count);
			uint8_t *px; int ts = 0, frames = 0; unsigned long t = 0; while (dec && WebPAnimDecoderHasMoreFrames (dec) && WebPAnimDecoderGetNext (dec, &px, &ts)) { frames++; for (unsigned k = 0; k < info.canvas_width * info.canvas_height * 4; k++) t += px[k]; }
			P ("webp.anim.frames", "%d ms=%d sum=%lu", frames, ts, t);
		}
	}
	uint8_t rgba[64 * 4], *out = NULL; memset (rgba, 200, sizeof rgba); size_t n = WebPEncodeLosslessRGBA (rgba, 8, 8, 32, &out); P ("webp.encode.lossless", "%d", n > 0);
	P ("webp.encode.lossy", "%d", WebPEncodeRGBA (rgba, 8, 8, 32, 75, &out) > 0);
}
int main (int argc, char **argv) { dir = argc > 1 ? argv[1] : "/probe/img"; pixbuf (); png (); jpeg (); tiff (); webp (); P ("end.images", "ok"); return 0; }
