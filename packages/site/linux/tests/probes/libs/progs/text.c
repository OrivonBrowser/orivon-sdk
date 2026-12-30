// pkgs: pangocairo pangoft2 harfbuzz-subset harfbuzz fribidi freetype2 fontconfig
/* Fontconfig matching over the site's fonts, FreeType, HarfBuzz shaping, FriBidi, and Pango layout drawn with Cairo. */
#include <pango/pangocairo.h>
#include <hb.h>
#include <hb-subset.h>
#include <fribidi.h>
#include <fontconfig/fontconfig.h>
#include <ft2build.h>
#include FT_FREETYPE_H
#include FT_OUTLINE_H
#include "p.h"

static unsigned hash (const unsigned char *p, size_t n) { unsigned h = 2166136261u; while (n--) h = (h ^ *p++) * 16777619u; return h; }
static const char *env (const char *k, const char *d) { const char *v = getenv (k); return v ? v : d; }

static const struct { const char *id, *text, *lang, *family; } scripts[] = {
	{ "latin", "Affine office: fi fl, AVATAR To.", "en", "DejaVu Sans" }, { "arabic", "السلام عليكم ١٢٣", "ar", "Noto Sans Arabic" },
	{ "hebrew", "שלום עולם (abc) 12", "he", "Noto Sans Hebrew" }, { "devanagari", "नमस्ते क्षत्रिय हिन्दी", "hi", "Noto Sans Devanagari" },
	{ "thai", "ภาษาไทยเป็นภาษาที่สวยงาม", "th", "Noto Sans Thai" }, { "cjk", "漢字かなカナ한글，。", "ja", "Noto Sans CJK JP" },
	{ "emoji", "ok 👩‍👩‍👧 🇨🇿 👍🏽", "und", "Noto Color Emoji" }, { "mixed", "abc אבג def العربية 42 ไทย", "en", "DejaVu Sans" } };
#define N (sizeof scripts / sizeof *scripts)

static const char *fontfile (const char *family) {
	static char path[512]; FcPattern *p = FcNameParse ((const FcChar8 *) family); FcConfigSubstitute (NULL, p, FcMatchPattern); FcDefaultSubstitute (p);
	FcResult r; FcPattern *m = FcFontMatch (NULL, p, &r); FcChar8 *file = (FcChar8 *) ""; if (m) FcPatternGetString (m, FC_FILE, 0, &file);
	snprintf (path, sizeof path, "%s", file); return path;
}
static void font_match (const char *id, const char *pat) {
	FcPattern *p = FcNameParse ((const FcChar8 *) pat); FcConfigSubstitute (NULL, p, FcMatchPattern); FcDefaultSubstitute (p);
	FcResult r; FcPattern *m = FcFontMatch (NULL, p, &r); FcChar8 *fam = NULL, *file = NULL;
	if (m) { FcPatternGetString (m, FC_FAMILY, 0, &fam); FcPatternGetString (m, FC_FILE, 0, &file); }
	const char *base = file ? strrchr ((char *) file, '/') : NULL; P (id, "%s %s", fam ? (char *) fam : "-", base ? base + 1 : "-");
}
static void fc_probe (void) {
	P ("fc.init", "%d", FcInit ());
	FcFontSet *all = FcFontList (NULL, FcPatternCreate (), FcObjectSetBuild (FC_FAMILY, FC_FILE, NULL));
	P ("fc.list", "%d", all ? all->nfont : -1);
	font_match ("fc.match.sans", "sans-serif"); font_match ("fc.match.mono", "monospace:bold"); font_match ("fc.match.arabic", "sans:lang=ar");
	font_match ("fc.match.thai", "sans:lang=th"); font_match ("fc.match.cjk", "sans:lang=ja"); font_match ("fc.match.emoji", "emoji"); font_match ("fc.match.byname", "Noto Sans Hebrew");
	P ("fc.appfont.add", "%d", FcConfigAppFontAddFile (NULL, (const FcChar8 *) env ("PROBE_EXTRA", "/probe/extra/extra.ttf")));
	font_match ("fc.appfont.match", "DejaVu Serif");
	FcStrList *dirs = FcConfigGetCacheDirs (FcConfigGetCurrent ()); int n = 0; while (FcStrListNext (dirs)) n++;
	P ("fc.cache.dirs", "%d", n > 0);
	P ("fc.cache.read", "%d", FcDirCacheRead ((const FcChar8 *) env ("PROBE_FONTDIR", "/usr/share/fonts"), FcFalse, FcConfigGetCurrent ()) != NULL);
}
static void ft_probe (void) {
	FT_Library lib; FT_Face face; FT_Init_FreeType (&lib);
	int e = FT_New_Face (lib, fontfile ("DejaVu Sans"), 0, &face); if (e) { P ("ft.open", "error %d", e); return; }
	P ("ft.open", "%s %ld", face->family_name, face->num_glyphs); FT_Set_Pixel_Sizes (face, 0, 48);
	static const int modes[] = { FT_RENDER_MODE_NORMAL, FT_RENDER_MODE_LIGHT, FT_RENDER_MODE_MONO, FT_RENDER_MODE_LCD };
	static const char *names[] = { "normal", "light", "mono", "lcd" };
	for (int i = 0; i < 4; i++) {
		FT_Load_Char (face, 'g', FT_LOAD_DEFAULT); e = FT_Render_Glyph (face->glyph, modes[i]); FT_Bitmap *b = &face->glyph->bitmap;
		char id[32]; snprintf (id, sizeof id, "ft.render.%s", names[i]); P (id, "%d %ux%u %08x", e, b->width, b->rows, hash (b->buffer, (size_t) abs (b->pitch) * b->rows));
	}
	FT_Load_Char (face, 'Q', FT_LOAD_NO_SCALE); P ("ft.outline", "%d %d", face->glyph->outline.n_points, face->glyph->outline.n_contours);
	FT_Face emo; e = FT_New_Face (lib, fontfile ("Noto Color Emoji"), 0, &emo);
	if (!e) { e = FT_Select_Size (emo, 0); if (!e) e = FT_Load_Char (emo, 0x1F600, FT_LOAD_COLOR); }
	P ("ft.color-emoji", "%d %ux%u %d", e, e ? 0 : emo->glyph->bitmap.width, e ? 0 : emo->glyph->bitmap.rows, e ? 0 : emo->glyph->bitmap.pixel_mode);
}
static void hb_probe (void) {
	for (unsigned i = 0; i < N; i++) {
		hb_blob_t *blob = hb_blob_create_from_file (fontfile (scripts[i].family)); hb_face_t *f = hb_face_create (blob, 0); hb_font_t *font = hb_font_create (f);
		hb_buffer_t *b = hb_buffer_create (); hb_buffer_add_utf8 (b, scripts[i].text, -1, 0, -1); hb_buffer_guess_segment_properties (b); hb_buffer_set_language (b, hb_language_from_string (scripts[i].lang, -1));
		hb_shape (font, b, NULL, 0); unsigned n; hb_glyph_info_t *g = hb_buffer_get_glyph_infos (b, &n); hb_glyph_position_t *pos = hb_buffer_get_glyph_positions (b, &n);
		unsigned h = 0; long adv = 0; for (unsigned j = 0; j < n; j++) { h = h * 31 + g[j].codepoint * 131 + (unsigned) pos[j].x_offset; adv += pos[j].x_advance; }
		char id[32]; snprintf (id, sizeof id, "hb.shape.%s", scripts[i].id); P (id, "%u %ld %08x", n, adv, h);
		if (i == 0) {
			hb_subset_input_t *in = hb_subset_input_create_or_fail (); hb_set_add_range (hb_subset_input_unicode_set (in), 'a', 'z');
			hb_face_t *sub = hb_subset_or_fail (f, in); P ("hb.subset", "%d %d", sub != NULL, sub ? (int) hb_face_get_glyph_count (sub) : 0);
		}
	}
}
static void bidi_probe (void) {
	const char *in = "abc אבג (def) العربية 12.3"; FriBidiChar l[128], v[128]; char out[512];
	int n = fribidi_charset_to_unicode (FRIBIDI_CHAR_SET_UTF8, in, strlen (in), l); FriBidiParType base = FRIBIDI_PAR_ON;
	int ok = fribidi_log2vis (l, n, &base, v, NULL, NULL, NULL); fribidi_unicode_to_charset (FRIBIDI_CHAR_SET_UTF8, v, n, out);
	P ("fribidi.log2vis", "%d %s", ok, out); P ("fribidi.base-dir", "%d", base == FRIBIDI_PAR_LTR);
}
static PangoLayout *layout_of (cairo_t *cr, const char *font, const char *text, int width) {
	PangoLayout *l = pango_cairo_create_layout (cr); PangoFontDescription *d = pango_font_description_from_string (font);
	pango_layout_set_font_description (l, d); pango_layout_set_width (l, width < 0 ? -1 : width * PANGO_SCALE); pango_layout_set_text (l, text, -1); return l;
}
static void say_layout (const char *id, PangoLayout *l) {
	int w, h; pango_layout_get_pixel_size (l, &w, &h);
	P (id, "%dx%d lines=%d unknown=%d ell=%d", w, h, pango_layout_get_line_count (l), pango_layout_get_unknown_glyphs_count (l), pango_layout_is_ellipsized (l));
}
static int show (cairo_t *cr, PangoLayout *l, int y) { cairo_move_to (cr, 4, y); pango_cairo_show_layout (cr, l); int h; pango_layout_get_pixel_size (l, NULL, &h); return y + h + 2; }
static void pango_probe (const char *out) {
	cairo_surface_t *s = cairo_image_surface_create (CAIRO_FORMAT_ARGB32, 640, 600); cairo_t *cr = cairo_create (s);
	cairo_set_source_rgb (cr, 1, 1, 1); cairo_paint (cr); cairo_set_source_rgb (cr, 0, 0, 0); int y = 4;
	for (unsigned i = 0; i < N; i++) { PangoLayout *l = layout_of (cr, "Sans 20", scripts[i].text, -1); char id[32]; snprintf (id, sizeof id, "pango.script.%s", scripts[i].id); say_layout (id, l); y = show (cr, l, y); }
	PangoLayout *w = layout_of (cr, "Sans 14", "A long paragraph that has to be wrapped over several lines because it is far wider than the width given to it, including a_very_long_word_without_any_break_in_it_at_all.", 200);
	say_layout ("pango.wrap.word", w); pango_layout_set_wrap (w, PANGO_WRAP_CHAR); say_layout ("pango.wrap.char", w);
	pango_layout_set_wrap (w, PANGO_WRAP_WORD_CHAR); say_layout ("pango.wrap.wordchar", w); y = show (cr, w, y);
	static const PangoEllipsizeMode modes[] = { PANGO_ELLIPSIZE_START, PANGO_ELLIPSIZE_MIDDLE, PANGO_ELLIPSIZE_END }; static const char *mn[] = { "start", "middle", "end" };
	for (int i = 0; i < 3; i++) { PangoLayout *l = layout_of (cr, "Sans 14", "This line is far too long to fit into two hundred pixels of width", 200); pango_layout_set_ellipsize (l, modes[i]); char id[32]; snprintf (id, sizeof id, "pango.ellipsis.%s", mn[i]); say_layout (id, l); y = show (cr, l, y); }
	PangoLayout *m = layout_of (cr, "Sans 16", "", -1);
	pango_layout_set_markup (m, "<b>bold</b> <i>italic</i> <u>under</u> <s>strike</s> <span foreground='red' background='#ddd'>red</span> <sup>sup</sup> <tt>mono</tt> <span size='xx-large' letter_spacing='4096'>big</span> <span underline='error'>err</span>", -1);
	say_layout ("pango.markup", m); show (cr, m, y);
	P ("pango.markup.bad", "%d", pango_parse_markup ("<b>open", -1, 0, NULL, NULL, NULL, NULL));
	PangoLayout *a = layout_of (cr, "Sans 14", "one two three", -1); PangoRectangle r; pango_layout_index_to_pos (a, 4, &r); int idx, tr;
	pango_layout_xy_to_index (a, r.x + 1, r.y + 1, &idx, &tr); P ("pango.index", "%d %d", r.x > 0, idx);
	P ("pango.png", "%d", cairo_surface_write_to_png (s, out));
	PangoFontFamily **fams; int nf; pango_font_map_list_families (pango_cairo_font_map_get_default (), &fams, &nf); P ("pango.families", "%d", nf);
}
int main (int argc, char **argv) {
	fc_probe (); ft_probe (); hb_probe (); bidi_probe (); pango_probe (argc > 1 ? argv[1] : "/tmp/text.png");
	/* The picture, to be held beside the other side's. */
	FILE *f = fopen (argc > 1 ? argv[1] : "/tmp/text.png", "rb");
	if (f && getenv ("PROBE_DUMP")) { static unsigned char b[1 << 20]; size_t n = fread (b, 1, sizeof b, f); char *e = g_base64_encode (b, n); for (size_t i = 0, l = strlen (e); i < l; i += 2000) printf ("PNG %.2000s\n", e + i); }
	P ("end.text", "ok"); return 0;
}
