// pkgs: sqlite3 hunspell libutf8proc icu-uc icu-i18n libdecor-0 wayland-client
/* The libraries added to the base set and ICU's own: one thing each does, which must come out as on Linux. */
#include <sqlite3.h>
#include <hunspell.h>
#include <utf8proc.h>
#include <unicode/uchar.h>
#include <unicode/ucol.h>
#include <unicode/unum.h>
#include <unicode/ustring.h>
#include <libdecor.h>
#include "p.h"

static int row (void *unused, int n, char **v, char **names) { P ("sqlite.row", "%s %s", v[0], v[1]); return 0; }
static void error (struct libdecor *d, enum libdecor_error e, const char *m) {}
static struct libdecor_interface decor = { error };

/* With the folder of words.aff and words.dic as its argument. */
int main (int argc, char **argv) {
	sqlite3 *db; sqlite3_open (":memory:", &db);
	sqlite3_exec (db, "create table t(a,b); insert into t values('x', 6*7); select a, b from t", row, 0, 0);
	sqlite3_close (db);

	char aff[256], dic[256]; const char *at = argc > 1 ? argv[1] : ".";
	snprintf (aff, sizeof aff, "%s/words.aff", at); snprintf (dic, sizeof dic, "%s/words.dic", at);
	Hunhandle *h = Hunspell_create (aff, dic);
	P ("hunspell.spell", "%d %d", Hunspell_spell (h, "hello"), Hunspell_spell (h, "wrold"));
	Hunspell_destroy (h);

	utf8proc_uint8_t *up = utf8proc_NFC ((const utf8proc_uint8_t *) "e\xcc\x81");
	P ("utf8proc.nfc", "%s %s", up, utf8proc_category_string (utf8proc_toupper (0xe9)));

	UErrorCode e = U_ZERO_ERROR;
	UCollator *c = ucol_open ("sv_SE", &e); UChar a[2] = { 0xf6, 0 }, z[2] = { 'z', 0 };
	P ("icu.collate", "%d %s", ucol_strcoll (c, a, -1, z, -1), u_errorName (e));
	UNumberFormat *n = unum_open (UNUM_DECIMAL, 0, 0, "de_DE", 0, &e); UChar s[32]; char out[64];
	unum_formatDouble (n, 1234.5, s, 32, 0, &e); u_strToUTF8 (out, 64, 0, s, -1, &e);
	P ("icu.number", "%s %s", out, u_errorName (e));

	struct wl_display *d = wl_display_connect (0);
	struct libdecor *context = d ? libdecor_new (d, &decor) : 0;
	P ("libdecor.context", "%d", context != 0);
	return 0;
}
