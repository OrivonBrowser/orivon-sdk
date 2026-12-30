// The portal's file chooser, address and network calls, each asked of the browser's page: one line a step. The driver
// (pickers.mjs) answers the page's question and the browser's picker.
#include <time.h>
#include "common.h"

#define PORTAL "org.freedesktop.portal.Desktop"
#define PATH "/org/freedesktop/portal/desktop"

static void opt(DBusMessageIter *dict, const char *key, const char *sig, int type, const void *v) {
	DBusMessageIter e, var;
	dbus_message_iter_open_container(dict, DBUS_TYPE_DICT_ENTRY, NULL, &e);
	dbus_message_iter_append_basic(&e, DBUS_TYPE_STRING, &key);
	dbus_message_iter_open_container(&e, DBUS_TYPE_VARIANT, sig, &var);
	dbus_message_iter_append_basic(&var, type, v);
	dbus_message_iter_close_container(&e, &var);
	dbus_message_iter_close_container(dict, &e);
}
static void opt_bytes(DBusMessageIter *dict, const char *key, int lists, const char **values, int n) {
	DBusMessageIter e, var, a, inner;
	dbus_message_iter_open_container(dict, DBUS_TYPE_DICT_ENTRY, NULL, &e);
	dbus_message_iter_append_basic(&e, DBUS_TYPE_STRING, &key);
	dbus_message_iter_open_container(&e, DBUS_TYPE_VARIANT, lists ? "aay" : "ay", &var);
	if (lists) dbus_message_iter_open_container(&var, DBUS_TYPE_ARRAY, "ay", &a);
	for (int i = 0; i < n; i++) {
		int len = strlen(values[i]) + 1;
		dbus_message_iter_open_container(lists ? &a : &var, DBUS_TYPE_ARRAY, "y", &inner);
		dbus_message_iter_append_fixed_array(&inner, DBUS_TYPE_BYTE, &values[i], len);
		dbus_message_iter_close_container(lists ? &a : &var, &inner);
	}
	if (lists) dbus_message_iter_close_container(&var, &a);
	dbus_message_iter_close_container(&e, &var);
	dbus_message_iter_close_container(dict, &e);
}
// filters a(sa(us)) with one entry, or current_filter (sa(us))
static void opt_filter(DBusMessageIter *dict, const char *key, int list, const char *name, const char *glob) {
	DBusMessageIter e, var, a, s, pats, pat;
	dbus_uint32_t kind = 0;
	dbus_message_iter_open_container(dict, DBUS_TYPE_DICT_ENTRY, NULL, &e);
	dbus_message_iter_append_basic(&e, DBUS_TYPE_STRING, &key);
	dbus_message_iter_open_container(&e, DBUS_TYPE_VARIANT, list ? "a(sa(us))" : "(sa(us))", &var);
	if (list) dbus_message_iter_open_container(&var, DBUS_TYPE_ARRAY, "(sa(us))", &a);
	dbus_message_iter_open_container(list ? &a : &var, DBUS_TYPE_STRUCT, NULL, &s);
	dbus_message_iter_append_basic(&s, DBUS_TYPE_STRING, &name);
	dbus_message_iter_open_container(&s, DBUS_TYPE_ARRAY, "(us)", &pats);
	dbus_message_iter_open_container(&pats, DBUS_TYPE_STRUCT, NULL, &pat);
	dbus_message_iter_append_basic(&pat, DBUS_TYPE_UINT32, &kind);
	dbus_message_iter_append_basic(&pat, DBUS_TYPE_STRING, &glob);
	dbus_message_iter_close_container(&pats, &pat);
	dbus_message_iter_close_container(&s, &pats);
	dbus_message_iter_close_container(list ? &a : &var, &s);
	if (list) dbus_message_iter_close_container(&var, &a);
	dbus_message_iter_close_container(&e, &var);
	dbus_message_iter_close_container(dict, &e);
}
static DBusMessage *start(const char *iface, const char *method, const char *a, const char *b, DBusMessageIter *args, DBusMessageIter *dict) {
	DBusMessage *m = dbus_message_new_method_call(PORTAL, PATH, iface, method);
	dbus_message_iter_init_append(m, args);
	if (a) dbus_message_iter_append_basic(args, DBUS_TYPE_STRING, &a);
	if (b) dbus_message_iter_append_basic(args, DBUS_TYPE_STRING, &b);
	dbus_message_iter_open_container(args, DBUS_TYPE_ARRAY, "{sv}", dict);
	return m;
}
// Sends, waits for the Response of the request the answer names, and prints it with each file's first line.
static void finish(DBusConnection *c, const char *step, DBusMessage *m, DBusMessageIter *args, DBusMessageIter *dict, int close_after) {
	dbus_message_iter_close_container(args, dict);
	DBusMessage *r = call(c, m);
	if (!r || dbus_message_get_type(r) != DBUS_MESSAGE_TYPE_METHOD_RETURN) { printf("answer %s error %s\n", step, err_of(r)); fflush(stdout); return; }
	const char *handle = NULL;
	dbus_message_get_args(r, NULL, DBUS_TYPE_OBJECT_PATH, &handle, DBUS_TYPE_INVALID);
	printf("asked %s\n", step); fflush(stdout);
	if (close_after) {
		sleep(2);
		DBusMessage *x = call(c, dbus_message_new_method_call(PORTAL, handle, "org.freedesktop.portal.Request", "Close"));
		printf("closed %s %s\n", step, err_of(x)); fflush(stdout);
		return;
	}
	time_t from = time(NULL);
	while (time(NULL) - from < 60) {
		if (!dbus_connection_read_write(c, 100)) break;
		DBusMessage *s;
		while ((s = dbus_connection_pop_message(c))) {
			if (!dbus_message_is_signal(s, "org.freedesktop.portal.Request", "Response") || strcmp(dbus_message_get_path(s), handle)) { dbus_message_unref(s); continue; }
			DBusMessageIter it, d, e, v, a;
			dbus_uint32_t code;
			dbus_message_iter_init(s, &it);
			dbus_message_iter_get_basic(&it, &code);
			printf("answer %s %u", step, code);
			dbus_message_iter_next(&it);
			dbus_message_iter_recurse(&it, &d);
			while (dbus_message_iter_get_arg_type(&d) == DBUS_TYPE_DICT_ENTRY) {
				const char *key;
				dbus_message_iter_recurse(&d, &e);
				dbus_message_iter_get_basic(&e, &key);
				dbus_message_iter_next(&e);
				dbus_message_iter_recurse(&e, &v);
				if (!strcmp(key, "uris")) {
					dbus_message_iter_recurse(&v, &a);
					while (dbus_message_iter_get_arg_type(&a) == DBUS_TYPE_STRING) {
						const char *uri; dbus_message_iter_get_basic(&a, &uri);
						printf(" %s", uri);
						if (!strncmp(uri, "file://", 7)) {
							char p[1024], line[128] = ""; int n = 0;
							for (const char *q = uri + 7; *q && n < 1000; q++) {
								unsigned hex;
								if (*q == '%' && sscanf(q + 1, "%2x", &hex) == 1) { p[n++] = hex; q += 2; } else p[n++] = *q;
							}
							p[n] = 0;
							if (!strncmp(step, "save", 4)) {
								FILE *f = fopen(p, "w");
								if (f) { fprintf(f, "written by %s\n", step); printf(" [wrote %d]", fclose(f)); } else printf(" [cannot write]");
							} else {
								FILE *f = fopen(p, "r");
								if (f && fgets(line, sizeof line, f)) line[strcspn(line, "\n")] = 0;
								printf(" [%s]", line);
								if (f) fclose(f);
							}
						}
						dbus_message_iter_next(&a);
					}
				} else printf(" +%s", key);
				dbus_message_iter_next(&d);
			}
			printf("\n"); fflush(stdout);
			dbus_message_unref(s);
			return;
		}
	}
	printf("answer %s none after %ld s\n", step, (long)(time(NULL) - from)); fflush(stdout);
}
static void property(DBusConnection *c, const char *method, const char *sig_note) {
	DBusMessage *m = dbus_message_new_method_call(PORTAL, PATH, "org.freedesktop.portal.NetworkMonitor", method);
	const char *host = "example.org"; dbus_uint32_t port = 80;
	if (!strcmp(method, "CanReach")) dbus_message_append_args(m, DBUS_TYPE_STRING, &host, DBUS_TYPE_UINT32, &port, DBUS_TYPE_INVALID);
	DBusMessage *r = call(c, m);
	printf("net %s %s %ld %s\n", method, r ? dbus_message_get_signature(r) : "-", !strcmp(method, "GetStatus") ? 0 : u_of(r), err_of(r));
	fflush(stdout);
}

int main(void) {
	DBusConnection *c = open_bus();
	dbus_bus_add_match(c, "type='signal',interface='org.freedesktop.portal.Request'", NULL);
	const char *methods[] = { "GetAvailable", "GetMetered", "GetConnectivity", "GetStatus", "CanReach" };
	for (int i = 0; i < 5; i++) property(c, methods[i], "");
	DBusMessageIter a, d; DBusMessage *m;
	int yes = 1;
	const char *chooser = "org.freedesktop.portal.FileChooser", *openuri = "org.freedesktop.portal.OpenURI";

	m = start(chooser, "OpenFile", "", "Open one", &a, &d); finish(c, "open-one", m, &a, &d, 0);
	m = start(chooser, "OpenFile", "", "Open several", &a, &d); opt(&d, "multiple", "b", DBUS_TYPE_BOOLEAN, &yes); opt_filter(&d, "filters", 1, "Text", "*.[Tt][Xx][Tt]"); finish(c, "open-many", m, &a, &d, 0);
	m = start(chooser, "OpenFile", "", "", &a, &d); opt(&d, "directory", "b", DBUS_TYPE_BOOLEAN, &yes); finish(c, "open-dir", m, &a, &d, 0);
	m = start(chooser, "OpenFile", "", "Cancel in the picker", &a, &d); finish(c, "open-cancel", m, &a, &d, 0);
	m = start(chooser, "OpenFile", "", "Cancel on the page", &a, &d); finish(c, "open-refused", m, &a, &d, 0);
	const char *name = "report.txt";
	m = start(chooser, "SaveFile", "", "Save it", &a, &d); opt(&d, "current_name", "s", DBUS_TYPE_STRING, &name); opt_filter(&d, "filters", 1, "Text", "*.txt"); opt_filter(&d, "current_filter", 0, "Text", "*.txt"); finish(c, "save-one", m, &a, &d, 0);
	const char *file = "/tmp/old.name.txt";
	m = start(chooser, "SaveFile", "", "Save as before", &a, &d); opt_bytes(&d, "current_file", 0, &file, 1); opt_filter(&d, "filters", 1, "Any", "*"); finish(c, "save-again", m, &a, &d, 0);
	m = start(chooser, "SaveFile", "", "Save cancelled", &a, &d); finish(c, "save-cancel", m, &a, &d, 0);
	const char *names[] = { "first.bin", "two words.bin" };
	m = start(chooser, "SaveFiles", "", "Save several", &a, &d); opt_bytes(&d, "files", 1, names, 2); finish(c, "save-many", m, &a, &d, 0);
	const char *bad = "../x";
	m = start(chooser, "SaveFiles", "", "", &a, &d); opt_bytes(&d, "files", 1, &bad, 1); finish(c, "save-bad", m, &a, &d, 0);
	m = start(chooser, "OpenFile", "", "Closed by the program", &a, &d); finish(c, "open-closed", m, &a, &d, 1);
	m = start(chooser, "OpenFile", "", "After a closed one", &a, &d); finish(c, "open-after", m, &a, &d, 0);
	const char *token = "not/a/token";
	m = start(chooser, "OpenFile", "", "", &a, &d); opt(&d, "handle_token", "s", DBUS_TYPE_STRING, &token); finish(c, "bad-token", m, &a, &d, 0);
	const char *wrong = "x";
	m = start(chooser, "OpenFile", "", "", &a, &d); opt(&d, "multiple", "s", DBUS_TYPE_STRING, &wrong); finish(c, "bad-option", m, &a, &d, 0);

	m = start(openuri, "OpenURI", "", "https://example.org/a", &a, &d); finish(c, "uri-web", m, &a, &d, 0);
	m = start(openuri, "OpenURI", "", "file:///etc/passwd", &a, &d); finish(c, "uri-file", m, &a, &d, 0);
	m = start(openuri, "OpenURI", "", "https://example.org/a-very-long-address-which-goes-on-and-on-until-it-has-to-be-cut-in-the-question-1234567890", &a, &d); finish(c, "uri-long", m, &a, &d, 0);
	const char *to = "someone@example.org", *subject = "a b & c";
	m = start("org.freedesktop.portal.Email", "ComposeEmail", "", NULL, &a, &d); opt(&d, "address", "s", DBUS_TYPE_STRING, &to); opt(&d, "subject", "s", DBUS_TYPE_STRING, &subject); finish(c, "mail", m, &a, &d, 0);
	printf("done\n");
	return 0;
}
