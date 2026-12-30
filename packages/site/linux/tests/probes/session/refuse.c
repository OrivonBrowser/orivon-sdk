// What GLib tells a program when the portal will not: a file, an orivon: address, a bad one. None may hang.
#include <gio/gio.h>
#include <stdio.h>
#include <time.h>

static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }
int main(void) {
	const char *uris[] = { "file:///orivon/app/refuse.wasm", "file:///orivon/app/nothing", "orivon:settings", "no address at all", "javascript:alert(1)", "ftp://host/x" };
	for (int i = 0; i < 6; i++) {
		g_autoptr(GError) error = NULL;
		double from = now();
		gboolean ok = g_app_info_launch_default_for_uri(uris[i], NULL, &error);
		printf("%s -> %d %s (%.1fs)\n", uris[i], ok, ok ? "" : error->message, now() - from);
		fflush(stdout);
	}
	g_usleep(3000000);
	printf("done\n");
	return 0;
}
