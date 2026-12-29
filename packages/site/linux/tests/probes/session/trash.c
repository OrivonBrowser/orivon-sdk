// g_file_trash of a program's own file, with portals asked for as the session's environment asks.
#include <gio/gio.h>
#include <stdio.h>
int main(void) {
	g_autofree char *path = g_build_filename(g_get_tmp_dir(), "probe-trash.txt", NULL);
	g_autoptr(GError) error = NULL;
	g_file_set_contents(path, "x", 1, NULL);
	g_autoptr(GFile) file = g_file_new_for_path(path);
	gboolean done = g_file_trash(file, NULL, &error);
	int gone = !g_file_test(path, G_FILE_TEST_EXISTS);
	if (done && gone) printf("ok glib.trash\n"); else printf("not ok glib.trash %s\n", error ? error->message : "the file stayed");
	printf("done %d failed\n", !(done && gone));
	return 0;
}
