// Connections to their limit: 64 of a program and what it forks; what is refused says so at once, and places
// come free when a connection is closed or a process ends. (256 in all is checked by tests/session/limits.test.ts.)
#include "common.h"
#include <sys/wait.h>
#include <time.h>

static double seconds(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }
static int open_many(DBusConnection **held, int at_most) {
	int n = 0;
	for (; n < at_most; n++) {
		DBusError e; dbus_error_init(&e);
		held[n] = dbus_bus_get_private(DBUS_BUS_SESSION, &e);
		if (!held[n]) { dbus_error_free(&e); break; }
		dbus_connection_set_exit_on_disconnect(held[n], FALSE);
	}
	return n;
}
// How many a forked child gets.
static int of_child(void) {
	int up[2], n = -1;
	DBusConnection *held[80];
	if (pipe(up)) return -1;
	pid_t child = fork();
	if (child == 0) { n = open_many(held, 70); if (write(up[1], &n, sizeof n) != sizeof n) _exit(3); _exit(0); }
	if (read(up[0], &n, sizeof n) != sizeof n) return -1;
	waitpid(child, NULL, 0);
	usleep(500000);
	return n;
}
int main(void) {
	DBusConnection *held[80];
	double from = seconds();
	int n = open_many(held, 70);
	char seen[64]; snprintf(seen, sizeof seen, "%d", n);
	check("many.64-of-one-program", n == 64, seen);
	n = of_child();
	snprintf(seen, sizeof seen, "%d", n);
	check("many.a-child-shares-them", n == 0, seen);
	for (int k = 0; k < 10; k++) { dbus_connection_close(held[k]); dbus_connection_unref(held[k]); }
	usleep(500000);
	n = of_child();
	snprintf(seen, sizeof seen, "%d", n);
	check("many.places-come-free-to-a-child", n == 10, seen);
	n = of_child();
	snprintf(seen, sizeof seen, "%d", n);
	check("many.places-come-free-at-its-end", n == 10, seen);
	snprintf(seen, sizeof seen, "%.1f s", seconds() - from);
	check("many.no-hang", seconds() - from < 30, seen);
	printf("done %d failed\n", failures);
	return 0;
}
