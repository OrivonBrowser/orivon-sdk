// pkgs: libxml-2.0 expat libpcre2-8 zlib xkbcommon graphene-gobject-1.0 atk dbus-1 wayland-client wayland-server wayland-cursor girepository-2.0
/* libxml2, expat, PCRE2, zlib, xkbcommon, graphene, ATK, D-Bus, and a Wayland compositor inside the program that its own client talks to. */
#include <libxml/parser.h>
#include <libxml/xpath.h>
#include <libxml/xmlschemas.h>
#include <libxml/HTMLparser.h>
#include <expat.h>
#define PCRE2_CODE_UNIT_WIDTH 8
#include <pcre2.h>
#include <zlib.h>
#include <xkbcommon/xkbcommon.h>
#include <xkbcommon/xkbcommon-compose.h>
#include <graphene.h>
#include <atk/atk.h>
#include <dbus/dbus.h>
#include <wayland-server.h>
#include <wayland-client.h>
#include <sys/socket.h>
#include <unistd.h>
#include <poll.h>
#include <locale.h>
#include "p.h"
static void xml (void) {
	const char *doc = "<?xml version='1.0' encoding='ISO-8859-1'?><a><b n='1'>caf\xe9</b><b n='2'>two</b></a>";
	xmlDocPtr d = xmlReadMemory (doc, strlen (doc), "d.xml", NULL, 0); P ("xml.parse.latin1", "%d", d != NULL); if (!d) return;
	xmlXPathContextPtr c = xmlXPathNewContext (d); xmlXPathObjectPtr o = xmlXPathEvalExpression ((xmlChar *) "string(//b[@n='1'])", c); P ("xml.xpath", "%s", o->stringval);
	xmlChar *out; int n; xmlDocDumpFormatMemoryEnc (d, &out, &n, "UTF-8", 1); P ("xml.dump", "%d", n);
	P ("xml.bad", "%d", xmlReadMemory ("<a><b></a>", 10, "x", NULL, XML_PARSE_NOERROR | XML_PARSE_NOWARNING) == NULL);
	const char *xsd = "<xs:schema xmlns:xs='http://www.w3.org/2001/XMLSchema'><xs:element name='n' type='xs:int'/></xs:schema>";
	xmlSchemaParserCtxtPtr sp = xmlSchemaNewMemParserCtxt (xsd, strlen (xsd)); xmlSchemaPtr sc = xmlSchemaParse (sp); xmlSchemaValidCtxtPtr v = xmlSchemaNewValidCtxt (sc);
	P ("xml.schema", "%d", xmlSchemaValidateDoc (v, xmlReadMemory ("<n>5</n>", 8, "n", NULL, 0)));
	htmlDocPtr h = htmlReadMemory ("<p>x<br>y", 9, "h", NULL, HTML_PARSE_NOERROR); P ("xml.html", "%d", h != NULL);
}
static int elements; static void XMLCALL start (void *u, const char *n, const char **a) { elements++; }
static void expat_probe (void) { XML_Parser p = XML_ParserCreate (NULL); XML_SetStartElementHandler (p, start); const char *d = "<a><b/><c x='1'/></a>"; int r = XML_Parse (p, d, strlen (d), 1); P ("expat.parse", "%d %d", r, elements); XML_ParserReset (p, NULL); r = XML_Parse (p, "<a>", 3, 1); P ("expat.error", "%d %d", r, XML_GetErrorCode (p)); }
static void pcre (void) {
	int e; PCRE2_SIZE off; pcre2_code *re = pcre2_compile ((PCRE2_SPTR) "(\\p{Lu}\\p{Ll}+) (?i)dvo\xc5\x99\xc3\xa1k", PCRE2_ZERO_TERMINATED, PCRE2_UTF | PCRE2_UCP, &e, &off, NULL);
	pcre2_match_data *m = pcre2_match_data_create_from_pattern (re, NULL); P ("pcre2.utf", "%d", pcre2_match (re, (PCRE2_SPTR) "Anton\xc3\xadn DVO\xc5\x98\xc3\x81K", PCRE2_ZERO_TERMINATED, 0, 0, m, NULL));
	uint32_t jit = 0; pcre2_config (PCRE2_CONFIG_JIT, &jit); int j = pcre2_jit_compile (re, PCRE2_JIT_COMPLETE); P ("pcre2.jit", "%u %d", jit, j);
}
static void z (void) {
	unsigned char in[4000], c[5000], out[4000]; for (int i = 0; i < 4000; i++) in[i] = i % 17; uLongf n = sizeof c, m = sizeof out;
	int a = compress2 (c, &n, in, sizeof in, 9), b = uncompress (out, &m, c, n); P ("zlib.roundtrip", "%d %d %lu %d", a, b, n, !memcmp (in, out, 4000));
	gzFile g = gzopen ("/tmp/z.gz", "wb"); gzputs (g, "line\n"); gzclose (g); g = gzopen ("/tmp/z.gz", "rb"); char l[16]; P ("zlib.gz", "%s", gzgets (g, l, sizeof l) ? l : "-"); P ("zlib.crc", "%08lx", crc32 (0, in, 100));
}
static void xkb (void) {
	struct xkb_context *c = xkb_context_new (XKB_CONTEXT_NO_FLAGS); P ("xkb.context", "%d %d", c != NULL, xkb_context_num_include_paths (c) > 0);
	const char *layouts[] = { "us", "cz", "de", "fr", "ru", "gr", "il", "ara", "jp", "us,ru", "nosuch" };
	for (int i = 0; i < 11; i++) {
		struct xkb_rule_names n = { "evdev", "pc105", layouts[i], "", "" }; struct xkb_keymap *k = xkb_keymap_new_from_names (c, &n, 0); char id[32]; snprintf (id, sizeof id, "xkb.layout.%s", layouts[i]);
		if (!k) { P (id, "none"); continue; }
		struct xkb_state *s = xkb_state_new (k); xkb_keysym_t a = xkb_state_key_get_one_sym (s, 16 + 8), b = xkb_state_key_get_one_sym (s, 2 + 8); char an[32], bn[32]; xkb_keysym_get_name (a, an, 32); xkb_keysym_get_name (b, bn, 32);
		P (id, "%s %s layouts=%d", an, bn, xkb_keymap_num_layouts (k));
	}
	const char *rules[] = { "evdev", "base" };
	for (int i = 0; i < 2; i++) { struct xkb_rule_names n = { rules[i], "pc105", "us", "", "ctrl:nocaps" }; char id[32]; snprintf (id, sizeof id, "xkb.rules.%s", rules[i]); P (id, "%d", xkb_keymap_new_from_names (c, &n, 0) != NULL); }
	struct xkb_compose_table *t = xkb_compose_table_new_from_locale (c, "en_US.UTF-8", 0); P ("xkb.compose.table", "%d", t != NULL);
	if (t) { struct xkb_compose_state *s = xkb_compose_state_new (t, 0); xkb_compose_state_feed (s, XKB_KEY_dead_acute); xkb_compose_state_feed (s, XKB_KEY_e); char u[8] = ""; xkb_compose_state_get_utf8 (s, u, sizeof u); P ("xkb.compose.dead", "%s", u); }
}
static void graph (void) {
	graphene_matrix_t m; graphene_matrix_init_translate (&m, &GRAPHENE_POINT3D_INIT (1, 2, 3)); graphene_point_t p = GRAPHENE_POINT_INIT (4, 5), q; graphene_matrix_transform_point (&m, &p, &q);
	graphene_rect_t a = GRAPHENE_RECT_INIT (0, 0, 10, 10), b = GRAPHENE_RECT_INIT (5, 5, 10, 10), i; graphene_rect_intersection (&a, &b, &i);
	P ("graphene.math", "%.1f %.1f %.1f %.1f", q.x, q.y, i.size.width, i.origin.x);
}
static void atk (void) { AtkObject *o = g_object_new (ATK_TYPE_OBJECT, NULL); atk_object_set_name (o, "n"); atk_object_set_role (o, ATK_ROLE_PUSH_BUTTON); P ("atk.object", "%s %s", atk_object_get_name (o), atk_role_get_name (atk_object_get_role (o))); }
static void dbus (void) {
	DBusError e; dbus_error_init (&e); DBusConnection *c = dbus_bus_get (DBUS_BUS_SESSION, &e); P ("dbus.session", "%d %d", c != NULL, c && dbus_bus_get_unique_name (c)[0] == ':'); if (!c) return;
	P ("dbus.request-name", "%d", dbus_bus_request_name (c, "org.probe.Libs", 0, &e)); P ("dbus.has-owner", "%d", dbus_bus_name_has_owner (c, "org.probe.Libs", &e));
	DBusMessage *m = dbus_message_new_method_call ("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "ListNames"), *r = dbus_connection_send_with_reply_and_block (c, m, 5000, &e); P ("dbus.call", "%d", r != NULL);
	m = dbus_message_new_method_call ("org.probe.Nobody", "/", "a.b", "C"); r = dbus_connection_send_with_reply_and_block (c, m, 2000, &e); P ("dbus.error", "%d %s", r != NULL, dbus_error_is_set (&e) ? e.name : "-");
}
static int synced, globals, bound;
static void bind_out (struct wl_client *c, void *d, uint32_t v, uint32_t id) { bound++; struct wl_resource *r = wl_resource_create (c, &wl_output_interface, 1, id); wl_output_send_geometry (r, 0, 0, 1, 1, 0, "probe", "out", 0); }
static void on_global (void *d, struct wl_registry *r, uint32_t n, const char *i, uint32_t v) { globals++; if (!strcmp (i, "wl_output")) *(struct wl_output **) d = wl_registry_bind (r, n, &wl_output_interface, 1); }
static void on_remove (void *d, struct wl_registry *r, uint32_t n) {}
static const struct wl_registry_listener rl = { on_global, on_remove };
static void on_geo (void *d, struct wl_output *o, int32_t x, int32_t y, int32_t pw, int32_t ph, int32_t sp, const char *make, const char *model, int32_t t) { P ("wayland.server.event", "%s %s", make, model); synced = 1; }
static const struct wl_output_listener ol = { .geometry = on_geo };
static void wayland (void) {
	int fds[2]; P ("wayland.socketpair", "%d", socketpair (AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0, fds));
	struct wl_display *s = wl_display_create (); wl_global_create (s, &wl_output_interface, 1, NULL, bind_out); P ("wayland.server.shm", "%d", wl_display_init_shm (s));
	struct wl_client *sc = wl_client_create (s, fds[0]); struct wl_display *c = wl_display_connect_to_fd (fds[1]); P ("wayland.server.client", "%d %d", sc != NULL, c != NULL);
	struct wl_output *out = NULL; struct wl_registry *reg = wl_display_get_registry (c); wl_registry_add_listener (reg, &rl, &out); int added = 0;
	for (int i = 0; i < 50 && !synced; i++) {
		wl_display_flush (c); wl_event_loop_dispatch (wl_display_get_event_loop (s), 20); wl_display_flush_clients (s);
		struct pollfd p = { fds[1], POLLIN, 0 }; if (poll (&p, 1, 20) > 0) wl_display_dispatch (c);
		if (out && !added) { wl_output_add_listener (out, &ol, NULL); added = 1; }
	}
	P ("wayland.server.roundtrip", "%d %d %d", globals, bound, synced);
}
int main (void) {
	setlocale (LC_ALL, ""); xml (); expat_probe (); pcre (); z (); xkb (); graph (); atk (); wayland (); dbus (); P ("end.data", "ok"); return 0;
}
