// pkgs: pangocairo fontconfig
#include <pango/pangocairo.h>
#include <fontconfig/fontconfig.h>
#include "p.h"
int main (void) {
	FcFontSet *all = FcFontList (NULL, FcPatternCreate (), FcObjectSetBuild (FC_FILE, NULL));
	for (int i = 0; i < all->nfont; i++) { FcChar8 *f; FcPatternGetString (all->fonts[i], FC_FILE, 0, &f); FcResult r0; (void) r0; printf ("file %s\n", (char *) f); }
	if (getenv ("ADD")) FcConfigAppFontAddFile (NULL, (FcChar8 *) getenv ("ADD"));
	const char *pats[] = { "Sans", "sans", "Sans:lang=ar", "Serif", "Monospace", "Sans:lang=en" };
	{ FcPattern *q = FcNameParse ((FcChar8 *) "Sans"); FcConfigSubstitute (NULL, q, FcMatchPattern); FcDefaultSubstitute (q); FcResult r; FcPattern *m = FcFontMatch (NULL, q, &r); FcChar8 *f; FcPatternGetString (m, FC_FILE, 0, &f); printf ("match %s\n", (char *) f); }
	for (int i = 0; i < 6; i++) {
		FcPattern *p = FcNameParse ((FcChar8 *) pats[i]); FcConfigSubstitute (NULL, p, FcMatchPattern); FcDefaultSubstitute (p); FcResult r;
		FcFontSet *s = FcFontSort (NULL, p, FcTrue, NULL, &r); printf ("sort %s:", pats[i]);
		for (int j = 0; s && j < s->nfont && j < 5; j++) { FcChar8 *f; FcPatternGetString (s->fonts[j], FC_FILE, 0, &f); printf (" %s", strrchr ((char *) f, '/') + 1); }
		putchar ('\n');
	}
	return 0;
}
