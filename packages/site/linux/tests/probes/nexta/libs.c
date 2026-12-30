/* Four lines the libraries failed: trash, a UTF-16 conversion's byte order mark, a damaged PNG's error, DejaVu listed once. */
// pkgs: gdk-pixbuf-2.0 gio-2.0 fontconfig
#include <gdk-pixbuf/gdk-pixbuf.h>
#include <gio/gio.h>
#include <fontconfig/fontconfig.h>
#include <stdio.h>
#include <string.h>
int main (void) {
	GError *e = NULL; gsize w = 0;
	char *u = g_convert ("A", 1, "UTF-16", "UTF-8", NULL, &w, &e);
	printf ("utf16 %zu bytes%s\n", u ? w : 0, u && w == 4 ? " ok glib.convert.utf16" : "");
	g_file_set_contents ("/tmp/gone", "x", 1, NULL);
	GFile *f = g_file_new_for_path ("/tmp/gone");
	gboolean t = g_file_trash (f, NULL, &e);
	printf ("%s gio.file.trash %s\n", t ? "ok" : "not ok", t ? "moved" : e->message);
	g_clear_error (&e);
	static const char bad[] = "\x89PNG\r\n\x1a\n\0\0\0\rIHDRgarbage";
	g_file_set_contents ("/tmp/bad.png", bad, sizeof bad - 1, NULL);
	GdkPixbuf *p = gdk_pixbuf_new_from_file ("/tmp/bad.png", &e);
	printf ("pixbuf.load.bad.png %s %s %d\n", p ? "loaded" : "refused", e ? g_quark_to_string (e->domain) : "-", e ? e->code : -1);
	FcPattern *any = FcPatternCreate ();
	FcObjectSet *os = FcObjectSetBuild (FC_FILE, NULL);
	FcFontSet *set = FcFontList (NULL, any, os);
	int same = 0;
	for (int i = 0; set && i < set->nfont; i++)
		for (int j = 0; j < i; j++) {
			FcChar8 *a, *b; FcPatternGetString (set->fonts[i], FC_FILE, 0, &a); FcPatternGetString (set->fonts[j], FC_FILE, 0, &b);
			if (!strcmp (strrchr ((char *) a, '/'), strrchr ((char *) b, '/'))) same++;
		}
	for (int i = 0; set && i < set->nfont && set->nfont < 20; i++) { FcChar8 *a; FcPatternGetString (set->fonts[i], FC_FILE, 0, &a); printf ("font %s\n", a); }
	printf ("%s fc.list %d fonts, %d twice\n", same ? "not ok" : "ok", set ? set->nfont : 0, same);
	return 0;
}
