/* How long fontconfig takes to answer its first match, with whatever cache the folder has. */
#include <fontconfig/fontconfig.h>
#include <stdio.h>
#include <time.h>
static double ms (void) { struct timespec t; clock_gettime (CLOCK_MONOTONIC, &t); return t.tv_sec * 1e3 + t.tv_nsec / 1e6; }
int main (void)
{
  double t0 = ms ();
  FcInitLoadConfig (); double a = ms (); FcConfig *c = FcInitLoadConfigAndFonts (); double b = ms (); FcConfigSetCurrent (c); printf ("config %.0f ms, config and fonts %.0f ms; ", a - t0, b - a); FcPattern *p = FcNameParse ((const FcChar8 *) "sans-serif");
  FcConfigSubstitute (NULL, p, FcMatchPattern); FcDefaultSubstitute (p);
  FcResult r; FcPattern *m = FcFontMatch (NULL, p, &r);
  FcChar8 *file = NULL; if (m) FcPatternGetString (m, FC_FILE, 0, &file);
  printf ("first match %.0f ms: %s\n", ms () - t0, file ? (char *) file : "none");
  return !file;
}
