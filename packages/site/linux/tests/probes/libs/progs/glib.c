// pkgs: glib-2.0 gobject-2.0 gio-2.0 gio-unix-2.0 gthread-2.0 gmodule-2.0
/* GLib: the main loop, threads, GIO files, streams, sockets, GSettings, GVariant, GResource, subprocess and the rest of utilities. */
#include <glib.h>
#include <gio/gio.h>
#include <glib/gstdio.h>
#include <gio/gunixsocketaddress.h>
#include <unistd.h>
#include "p.h"

static int ticks, idles;
static gboolean tick (gpointer loop) { if (++ticks == 5) { g_main_loop_quit (loop); return G_SOURCE_REMOVE; } return G_SOURCE_CONTINUE; }
static gboolean idle_cb (gpointer d) { idles++; return G_SOURCE_REMOVE; }

static void loop_probe (void) {
	GMainLoop *loop = g_main_loop_new (NULL, FALSE);
	g_idle_add (idle_cb, NULL); g_timeout_add (10, tick, loop);
	gint64 t0 = g_get_monotonic_time (); g_main_loop_run (loop);
	P ("glib.loop.timeout", "ticks=%d idles=%d waited=%d", ticks, idles, (g_get_monotonic_time () - t0) > 40000);
	g_main_loop_unref (loop);
}

static gint sum; static GMutex m;
static void work (gpointer d, gpointer u) { g_mutex_lock (&m); sum += GPOINTER_TO_INT (d); g_mutex_unlock (&m); }
static gpointer pusher (gpointer q) { for (int i = 1; i <= 100; i++) g_async_queue_push (q, GINT_TO_POINTER (i)); return NULL; }
static GPrivate priv = G_PRIVATE_INIT (g_free);
static gpointer tls (gpointer d) { char *s = g_strdup ("x"); g_private_set (&priv, s); return g_private_get (&priv); }
static void thread_probe (void) {
	GThreadPool *p = g_thread_pool_new (work, NULL, 4, FALSE, NULL);
	for (int i = 1; i <= 100; i++) g_thread_pool_push (p, GINT_TO_POINTER (i), NULL);
	g_thread_pool_free (p, FALSE, TRUE);
	P ("glib.thread.pool", "%d", sum);
	GAsyncQueue *q = g_async_queue_new (); GThread *t = g_thread_new ("push", pusher, q); int got = 0;
	for (int i = 0; i < 100; i++) got += GPOINTER_TO_INT (g_async_queue_pop (q));
	g_thread_join (t); P ("glib.thread.queue", "%d", got);
	P ("glib.thread.timedpop", "%d", g_async_queue_timeout_pop (q, 20000) == NULL);
	g_thread_join (g_thread_new ("tls", tls, NULL)); P ("glib.thread.private", "ok");
	P ("glib.thread.nproc", "%d", g_get_num_processors () >= 1);
}

typedef struct { GMainLoop *loop; char *text; gsize len; } A;
static void read_done (GObject *o, GAsyncResult *r, gpointer d) {
	A *a = d; GError *e = NULL;
	g_file_load_contents_finish (G_FILE (o), r, &a->text, &a->len, NULL, &e);
	g_main_loop_quit (a->loop);
}
static int mon_events;
static void changed (GFileMonitor *m, GFile *f, GFile *o, GFileMonitorEvent ev, gpointer loop) { mon_events++; if (ev == G_FILE_MONITOR_EVENT_CREATED || ev == G_FILE_MONITOR_EVENT_CHANGES_DONE_HINT) g_main_loop_quit (loop); }
static gboolean give_up (gpointer loop) { g_main_loop_quit (loop); return G_SOURCE_REMOVE; }

static void file_probe (void) {
	GError *e = NULL; char *dir = g_dir_make_tmp ("probe-XXXXXX", &e);
	P ("gio.file.tmpdir", "%d", dir != NULL);
	char *path = g_build_filename (dir, "a.txt", NULL); GFile *f = g_file_new_for_path (path);
	P ("gio.file.replace", "%d", g_file_replace_contents (f, "hello\n", 6, NULL, FALSE, G_FILE_CREATE_NONE, NULL, NULL, &e));
	A a = { g_main_loop_new (NULL, FALSE) };
	g_file_load_contents_async (f, NULL, read_done, &a); g_main_loop_run (a.loop);
	P ("gio.file.async-read", "%zu %d", a.len, a.text && !strcmp (a.text, "hello\n"));
	GFileInfo *i = g_file_query_info (f, "standard::*,unix::mode,time::modified", 0, NULL, &e);
	P ("gio.file.info", "%s %lld %s", i ? g_file_info_get_display_name (i) : "-", i ? (long long) g_file_info_get_size (i) : -1, i ? g_file_info_get_content_type (i) : "-");
	GFileOutputStream *o = g_file_append_to (f, 0, NULL, &e);
	g_output_stream_write_all (G_OUTPUT_STREAM (o), "more\n", 5, NULL, NULL, NULL); g_output_stream_close (G_OUTPUT_STREAM (o), NULL, NULL);
	GFileInputStream *in = g_file_read (f, NULL, &e); GDataInputStream *d = g_data_input_stream_new (G_INPUT_STREAM (in));
	char *line; int lines = 0; while ((line = g_data_input_stream_read_line (d, NULL, NULL, NULL))) { lines++; g_free (line); }
	P ("gio.stream.data-lines", "%d", lines);
	GFile *c = g_file_new_build_filename (dir, "b.txt", NULL);
	P ("gio.file.copy", "%d", g_file_copy (f, c, 0, NULL, NULL, NULL, &e));
	P ("gio.file.move", "%d", g_file_move (c, g_file_new_build_filename (dir, "c.txt", NULL), 0, NULL, NULL, NULL, &e));
	GFileEnumerator *en = g_file_enumerate_children (g_file_new_for_path (dir), "standard::name", 0, NULL, &e); int n = 0; GFileInfo *x;
	while ((x = g_file_enumerator_next_file (en, NULL, NULL))) n++;
	P ("gio.file.enumerate", "%d", n);
	P ("gio.file.symlink", "%d", g_file_make_symbolic_link (g_file_new_build_filename (dir, "l", NULL), "a.txt", NULL, &e)); g_clear_error (&e);
	P ("gio.file.trash", "%d", g_file_trash (g_file_new_build_filename (dir, "c.txt", NULL), NULL, &e)); if (e) fprintf (stderr, "trash: %s; home %s\n", e->message, g_get_home_dir ()); g_clear_error (&e);
	P ("gio.file.delete", "%d", g_file_delete (f, NULL, &e));
	GMainLoop *loop = g_main_loop_new (NULL, FALSE);
	GFileMonitor *mo = g_file_monitor_directory (g_file_new_for_path (dir), 0, NULL, &e);
	P ("gio.file.monitor-made", "%d", mo != NULL);
	if (mo) { g_signal_connect (mo, "changed", G_CALLBACK (changed), loop); g_file_set_contents (g_build_filename (dir, "new", NULL), "x", 1, NULL);
		g_timeout_add (8000, give_up, loop); g_main_loop_run (loop); P ("gio.file.monitor-event", "%d", mon_events > 0); }
	GIOStream *ios; GFile *tmp = g_file_new_tmp ("t-XXXXXX", (GFileIOStream **) &ios, &e); P ("gio.file.tmp", "%d", tmp != NULL);
	GMappedFile *mf = g_mapped_file_new (g_build_filename (dir, "new", NULL), FALSE, &e); P ("glib.mapped", "%zu", mf ? g_mapped_file_get_length (mf) : 0);
}

static void stream_probe (void) {
	GError *e = NULL; const char *text = "the quick brown fox jumps over the lazy dog the quick brown fox";
	GOutputStream *mem = g_memory_output_stream_new_resizable ();
	GOutputStream *z = g_converter_output_stream_new (mem, G_CONVERTER (g_zlib_compressor_new (G_ZLIB_COMPRESSOR_FORMAT_GZIP, 9)));
	g_output_stream_write_all (z, text, strlen (text), NULL, NULL, &e); g_output_stream_close (z, NULL, &e);
	gsize n = g_memory_output_stream_get_data_size (G_MEMORY_OUTPUT_STREAM (mem)); void *data = g_memory_output_stream_get_data (G_MEMORY_OUTPUT_STREAM (mem));
	GInputStream *in = g_converter_input_stream_new (g_memory_input_stream_new_from_data (data, n, NULL), G_CONVERTER (g_zlib_decompressor_new (G_ZLIB_COMPRESSOR_FORMAT_GZIP)));
	char back[256] = ""; gsize got = 0; g_input_stream_read_all (in, back, sizeof back - 1, &got, NULL, &e);
	P ("gio.stream.gzip", "%zu %zu %d", n, got, !strcmp (back, text));
	GInputStream *cs = g_converter_input_stream_new (g_memory_input_stream_new_from_data ("caf\xe9", 4, NULL), G_CONVERTER (g_charset_converter_new ("UTF-8", "ISO-8859-1", &e)));
	char b2[16] = ""; g_input_stream_read_all (cs, b2, 15, &got, NULL, &e); P ("gio.stream.charset", "%s %s", b2, e ? e->message : "-");
}

static gboolean serve (GSocketService *s, GSocketConnection *c, GObject *src, gpointer d) {
	char b[64]; gssize n = g_input_stream_read (g_io_stream_get_input_stream (G_IO_STREAM (c)), b, sizeof b, NULL, NULL);
	if (n > 0) g_output_stream_write_all (g_io_stream_get_output_stream (G_IO_STREAM (c)), b, n, NULL, NULL, NULL);
	return TRUE;
}
typedef struct { GSocketConnectable *to; const char *id; GMainLoop *loop; } C;
static gpointer client (gpointer d) {
	C *c = d; GError *e = NULL; GSocketClient *cl = g_socket_client_new ();
	GSocketConnection *co = g_socket_client_connect (cl, c->to, NULL, &e);
	char b[64] = "";
	if (co) { g_output_stream_write_all (g_io_stream_get_output_stream (G_IO_STREAM (co)), "ping", 4, NULL, NULL, NULL);
		gsize n = 0; g_input_stream_read_all (g_io_stream_get_input_stream (G_IO_STREAM (co)), b, 4, &n, NULL, NULL); }
	P (c->id, "%s %s", b, e ? "error" : "-"); if (e) fprintf (stderr, "%s: %s\n", c->id, e->message);
	g_main_loop_quit (c->loop); return NULL;
}
static void socket_round (const char *id, GSocketAddress *at) {
	GError *e = NULL; GSocketService *s = g_socket_service_new (); GSocketAddress *got = NULL;
	if (!g_socket_listener_add_address (G_SOCKET_LISTENER (s), at, G_SOCKET_TYPE_STREAM, G_SOCKET_PROTOCOL_DEFAULT, NULL, &got, &e)) { P (id, "no-listen"); fprintf (stderr, "%s: %s\n", id, e->message); return; }
	g_signal_connect (s, "incoming", G_CALLBACK (serve), NULL);
	C c = { G_SOCKET_CONNECTABLE (got), id, g_main_loop_new (NULL, FALSE) };
	GThread *t = g_thread_new ("c", client, &c); g_timeout_add (10000, give_up, c.loop); g_main_loop_run (c.loop); g_thread_join (t);
	g_socket_service_stop (s);
}
static void socket_probe (void) {
	socket_round ("gio.socket.tcp", g_inet_socket_address_new_from_string ("127.0.0.1", 0));
	unlink ("/tmp/probe.sock"); socket_round ("gio.socket.unix", g_unix_socket_address_new ("/tmp/probe.sock"));
	GResolver *r = g_resolver_get_default (); GError *e = NULL;
	GList *l = g_resolver_lookup_by_name (r, "localhost", NULL, &e); P ("gio.resolver.localhost", "%d", l != NULL);
	GNetworkMonitor *n = g_network_monitor_get_default (); P ("gio.netmonitor", "%d", n != NULL);
	GSocket *u = g_socket_new (G_SOCKET_FAMILY_IPV4, G_SOCKET_TYPE_DATAGRAM, G_SOCKET_PROTOCOL_UDP, &e);
	P ("gio.socket.udp-bind", "%d", u && g_socket_bind (u, g_inet_socket_address_new_from_string ("127.0.0.1", 0), FALSE, &e));
}

static void variant_probe (void) {
	GError *e = NULL;
	GVariant *v = g_variant_parse (NULL, "{'a': <1>, 'b': <('x', [1.5, 2.0])>, 'c': <@ms nothing>, 'd': <uint64 18446744073709551615>}", NULL, NULL, &e);
	g_variant_ref_sink (v); char *s = g_variant_print (v, TRUE); P ("glib.variant.print", "%s", s);
	gsize n = g_variant_get_size (v); guchar *raw = g_memdup2 (g_variant_get_data (v), n);
	guint h = 0; for (gsize i = 0; i < n; i++) h = h * 31 + raw[i];
	P ("glib.variant.serialised", "%zu %08x", n, h);
	GVariant *back = g_variant_new_from_data (G_VARIANT_TYPE ("a{sv}"), raw, n, FALSE, NULL, NULL);
	P ("glib.variant.roundtrip", "%d", g_variant_equal (v, back));
}

static void settings_probe (void) {
	g_setenv ("GSETTINGS_BACKEND", "memory", TRUE);
	GSettingsSchemaSource *def = g_settings_schema_source_get_default ();
	GError *e = NULL; const char *dir = g_getenv ("PROBE_SCHEMAS");
	GSettingsSchemaSource *src = g_settings_schema_source_new_from_directory (dir ? dir : "/probe/schemas", def, FALSE, &e);
	P ("gio.settings.source", "%d", src != NULL); if (!src) return;
	GSettingsSchema *sc = g_settings_schema_source_lookup (src, "org.probe.libs", FALSE);
	GSettings *s = g_settings_new_full (sc, NULL, NULL);
	P ("gio.settings.default", "%d %s", g_settings_get_int (s, "count"), g_settings_get_string (s, "name"));
	g_settings_set_int (s, "count", 7); P ("gio.settings.set", "%d", g_settings_get_int (s, "count"));
	P ("gio.settings.range", "%d", g_settings_set_value (s, "count", g_variant_new_int32 (1000000)) ? 1 : 0);
	g_settings_reset (s, "count"); P ("gio.settings.reset", "%d", g_settings_get_int (s, "count"));
}

static void resource_probe (void) {
	const char *file = g_getenv ("PROBE_GRESOURCE"); GError *e = NULL;
	GResource *r = g_resource_load (file ? file : "/probe/probe.gresource", &e);
	P ("gio.resource.load", "%d", r != NULL); if (!r) return;
	g_resources_register (r);
	GBytes *b = g_resources_lookup_data ("/org/probe/hello.txt", 0, &e);
	P ("gio.resource.lookup", "%zu %.5s", b ? g_bytes_get_size (b) : 0, b ? (const char *) g_bytes_get_data (b, NULL) : "");
	GFile *f = g_file_new_for_uri ("resource:///org/probe/hello.txt"); char *t; gsize n;
	P ("gio.resource.uri", "%d", g_file_load_contents (f, NULL, &t, &n, NULL, &e));
}

static void spawn_probe (void) {
	GError *e = NULL; char *out = NULL, *err = NULL; int status = 0;
	gboolean ok = g_spawn_command_line_sync ("sh -c 'echo out; echo err >&2; exit 3'", &out, &err, &status, &e);
	P ("glib.spawn.sync", "%d %s %s %d", ok, ok ? g_strstrip (out) : "-", ok ? g_strstrip (err) : "-", ok ? !g_spawn_check_wait_status (status, NULL) : -1);
	if (e) { fprintf (stderr, "spawn: %s\n", e->message); g_clear_error (&e); }
	GSubprocess *p = g_subprocess_new (G_SUBPROCESS_FLAGS_STDIN_PIPE | G_SUBPROCESS_FLAGS_STDOUT_PIPE, &e, "cat", NULL);
	out = NULL; if (p) g_subprocess_communicate_utf8 (p, "through cat", NULL, &out, NULL, &e);
	P ("gio.subprocess.communicate", "%s %d", out ? out : "-", p && g_subprocess_get_successful (p));
	if (e) { fprintf (stderr, "subprocess: %s\n", e->message); g_clear_error (&e); }
	ok = g_spawn_command_line_sync ("no-such-program-here", NULL, NULL, NULL, &e);
	P ("glib.spawn.noent", "%d %d", ok, g_error_matches (e, G_SPAWN_ERROR, G_SPAWN_ERROR_NOENT)); g_clear_error (&e);
}

static void misc_probe (void) {
	GError *e = NULL;
	GRegex *r = g_regex_new ("(?<y>\\d{4})-(\\d\\d)", G_REGEX_OPTIMIZE, 0, &e); GMatchInfo *mi;
	g_regex_match (r, "on 2026-12 and 1999-01", 0, &mi); P ("glib.regex", "%s %s", g_match_info_fetch_named (mi, "y"), g_regex_replace (r, "2026-12", -1, 0, "\\2/\\g<y>", 0, NULL));
	GKeyFile *k = g_key_file_new (); g_key_file_load_from_data (k, "[g]\nk=1;2;3;\nn[cs]=ahoj\nn=hi\n", -1, G_KEY_FILE_KEEP_TRANSLATIONS, &e); gsize n; g_key_file_get_integer_list (k, "g", "k", &n, &e);
	P ("glib.keyfile", "%zu %s", n, g_key_file_get_locale_string (k, "g", "n", "cs", NULL));
	P ("glib.checksum", "%s", g_compute_checksum_for_string (G_CHECKSUM_SHA256, "abc", -1));
	P ("glib.hmac", "%s", g_compute_hmac_for_string (G_CHECKSUM_SHA1, (guchar *) "k", 1, "abc", -1));
	P ("glib.base64", "%s", g_base64_encode ((guchar *) "hello", 5));
	gsize rd, wr; char *l1 = g_convert ("caf\xc3\xa9", -1, "ISO-8859-1", "UTF-8", &rd, &wr, &e); P ("glib.convert.latin1", "%zu %02x", wr, l1 ? (guchar) l1[3] : 0);
	char *sj = g_convert ("\xe6\x97\xa5", -1, "SHIFT_JIS", "UTF-8", &rd, &wr, &e); P ("glib.convert.sjis", "%zu %02x%02x", sj ? wr : 0, sj ? (guchar) sj[0] : 0, sj ? (guchar) sj[1] : 0); g_clear_error (&e);
	char *u16 = g_convert ("A", 1, "UTF-16", "UTF-8", &rd, &wr, &e); P ("glib.convert.utf16", "%zu", u16 ? wr : 0); g_clear_error (&e);
	GDateTime *t = g_date_time_new_from_unix_utc (1700000000); P ("glib.datetime", "%s", g_date_time_format (t, "%Y-%m-%d %H:%M:%S %A %B"));
	GTimeZone *tz = g_time_zone_new_identifier ("Europe/Prague"); P ("glib.timezone.named", "%d %d", tz != NULL, tz ? (int) g_time_zone_get_offset (tz, g_time_zone_find_interval (tz, G_TIME_TYPE_UNIVERSAL, 1700000000)) : -1);
	P ("glib.utf8", "%ld %s %s", g_utf8_strlen ("Příliš", -1), g_utf8_strup ("straße ǆ", -1), g_utf8_normalize ("e\xcc\x81", -1, G_NORMALIZE_NFC));
	P ("glib.collate", "%d", g_utf8_collate ("a", "b") < 0);
	P ("glib.userdirs", "%d %d %d", g_get_home_dir () != NULL, g_get_user_config_dir () != NULL, g_get_user_data_dir () != NULL);
	P ("glib.uri", "%s", g_uri_escape_string ("a b/č", NULL, FALSE));
	P ("gio.content-type", "%s %s", g_content_type_guess ("x.png", NULL, 0, NULL), g_content_type_guess (NULL, (guchar *) "\x89PNG\r\n\x1a\n\0\0\0\rIHDR", 16, NULL));
	GBookmarkFile *bm = g_bookmark_file_new (); g_bookmark_file_set_title (bm, "file:///a", "t"); P ("glib.bookmarks", "%d", g_bookmark_file_to_data (bm, NULL, NULL) != NULL);
	GList *apps = g_app_info_get_all (); P ("gio.appinfo", "%d", g_list_length (apps) >= 0);
}

int main (void) {
	loop_probe (); thread_probe (); file_probe (); stream_probe (); variant_probe (); settings_probe (); resource_probe (); misc_probe (); spawn_probe (); socket_probe ();
	return 0;
}
