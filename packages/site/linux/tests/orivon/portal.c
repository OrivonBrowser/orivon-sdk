// A program that asks the portal's file chooser for a folder, for places to save several files and for several files,
// and works on what it was given with the ordinary calls. It says each step on stderr. GIO only, no window.
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <gio/gio.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

static GDBusConnection *bus;
static GMainLoop *loop;
static guint code;
static GVariant *results;

static void say (const char *what, const char *detail) { g_printerr ("portal: %s %s\n", what, detail); }

static void answered (GDBusConnection *c, const char *sender, const char *path, const char *iface, const char *name, GVariant *params, gpointer data) {
  g_variant_get (params, "(u@a{sv})", &code, &results);
  g_main_loop_quit (loop);
}

// Calls a method of the chooser and waits for the answer on the request's own path.
static void ask (const char *method, GVariantBuilder *options) {
  static int n;
  char token[16], *path, *sender = g_strdup (g_dbus_connection_get_unique_name (bus) + 1);
  for (char *p = sender; *p; p++) if (*p == '.') *p = '_';
  snprintf (token, sizeof token, "t%d", ++n);
  path = g_strdup_printf ("/org/freedesktop/portal/desktop/request/%s/%s", sender, token);
  guint sub = g_dbus_connection_signal_subscribe (bus, NULL, "org.freedesktop.portal.Request", "Response", path, NULL, G_DBUS_SIGNAL_FLAGS_NONE, answered, NULL, NULL);
  g_variant_builder_add (options, "{sv}", "handle_token", g_variant_new_string (token));
  GError *error = NULL;
  GVariant *reply = g_dbus_connection_call_sync (bus, "org.freedesktop.portal.Desktop", "/org/freedesktop/portal/desktop", "org.freedesktop.portal.FileChooser", method,
    g_variant_new ("(ss@a{sv})", "", method, g_variant_builder_end (options)), G_VARIANT_TYPE ("(o)"), G_DBUS_CALL_FLAGS_NONE, -1, NULL, &error);
  if (!reply) { say ("call failed", error->message); code = 99; g_clear_error (&error); } else { g_variant_unref (reply); g_main_loop_run (loop); }
  g_dbus_connection_signal_unsubscribe (bus, sub);
  g_free (path); g_free (sender);
  g_printerr ("portal: %s answered %u\n", method, code);
}

static char **uris (void) {
  char **list = NULL;
  if (code != 0 || !g_variant_lookup (results, "uris", "^as", &list)) return NULL;
  return list;
}

static void content (const char *path, const char *label) {
  char *text = NULL;
  GError *error = NULL;
  if (g_file_get_contents (path, &text, NULL, &error)) { g_printerr ("portal: %s reads %s\n", label, g_strstrip (text)); g_free (text); }
  else { say (label, error->message); g_clear_error (&error); }
}

static void put (const char *path, const char *text) {
  int fd = open (path, O_WRONLY | O_CREAT | O_TRUNC, 0644);
  if (fd < 0 || write (fd, text, strlen (text)) != (ssize_t) strlen (text) || close (fd) < 0) g_printerr ("portal: put %s: %s\n", path, strerror (errno));
}

static int by_name (const void *a, const void *b) { return strcmp (*(char *const *) a, *(char *const *) b); }

static void listing (const char *dir, const char *label) {
  GDir *d = g_dir_open (dir, 0, NULL);
  GPtrArray *names = g_ptr_array_new_with_free_func (g_free);
  for (const char *n; d && (n = g_dir_read_name (d));) g_ptr_array_add (names, g_strdup (n));
  if (d) g_dir_close (d);
  g_ptr_array_sort (names, by_name);
  g_ptr_array_add (names, NULL);
  char *joined = g_strjoinv ("|", (char **) names->pdata);
  say (label, joined);
  g_free (joined); g_ptr_array_unref (names);
}

static void folder (void) {
  GVariantBuilder b;
  g_variant_builder_init (&b, G_VARIANT_TYPE_VARDICT);
  g_variant_builder_add (&b, "{sv}", "directory", g_variant_new_boolean (TRUE));
  GVariantBuilder choice, values;
  g_variant_builder_init (&choice, G_VARIANT_TYPE ("a(ssa(ss)s)"));
  g_variant_builder_init (&values, G_VARIANT_TYPE ("a(ss)"));
  g_variant_builder_add (&values, "(ss)", "utf8", "UTF-8");
  g_variant_builder_add (&choice, "(ss@a(ss)s)", "enc", "Encoding", g_variant_builder_end (&values), "utf8");
  g_variant_builder_add (&b, "{sv}", "choices", g_variant_builder_end (&choice));
  ask ("OpenFile", &b);
  char **list = uris ();
  if (!list) return;
  GVariant *choices = g_variant_lookup_value (results, "choices", G_VARIANT_TYPE ("a(ss)"));
  if (choices) { char *t = g_variant_print (choices, FALSE); say ("choices", t); g_free (t); }
  char *dir = g_filename_from_uri (list[0], NULL, NULL);
  say ("folder", dir);
  listing (dir, "lists");
  char *a = g_build_filename (dir, "a.txt", NULL), *n = g_build_filename (dir, "new.txt", NULL), *m = g_build_filename (dir, "moved.txt", NULL),
    *s = g_build_filename (dir, "sub", NULL), *in = g_build_filename (s, "inner.txt", NULL), *tmp = g_build_filename (dir, "a.txt.tmp", NULL);
  content (a, "a");
  put (n, "new one\n");
  if (rename (n, m) != 0) say ("rename failed", strerror (errno));
  if (mkdir (s, 0755) != 0) say ("mkdir failed", strerror (errno));
  put (in, "inside\n");
  put (tmp, "safe save\n");
  if (rename (tmp, a) != 0) say ("replace failed", strerror (errno));
  content (a, "a");
  struct stat st;
  if (stat (m, &st) == 0) g_printerr ("portal: moved size %ld\n", (long) st.st_size);
  char *gone = g_build_filename (dir, "gone.txt", NULL);
  if (unlink (gone) != 0) say ("unlink failed", strerror (errno));
  if (unlink (gone) != 0) say ("unlink twice", strerror (errno));
  listing (dir, "lists");
}

static void many (void) {
  GVariantBuilder b, names;
  g_variant_builder_init (&b, G_VARIANT_TYPE_VARDICT);
  g_variant_builder_init (&names, G_VARIANT_TYPE ("aay"));
  g_variant_builder_add (&names, "^ay", "one.bin");
  g_variant_builder_add (&names, "^ay", "two words #%.bin");
  g_variant_builder_add (&b, "{sv}", "files", g_variant_builder_end (&names));
  ask ("SaveFiles", &b);
  char **list = uris ();
  for (int i = 0; list && list[i]; i++) {
    char *path = g_filename_from_uri (list[i], NULL, NULL);
    say ("save to", strrchr (path, '/') + 1);
    put (path, i ? "second\n" : "first\n");
    g_free (path);
  }
}

static void several (void) {
  GVariantBuilder b;
  g_variant_builder_init (&b, G_VARIANT_TYPE_VARDICT);
  g_variant_builder_add (&b, "{sv}", "multiple", g_variant_new_boolean (TRUE));
  ask ("OpenFile", &b);
  char **list = uris ();
  for (int i = 0; list && list[i]; i++) {
    char *path = g_filename_from_uri (list[i], NULL, NULL);
    content (path, strrchr (path, '/') + 1);
    g_free (path);
  }
  g_variant_builder_init (&b, G_VARIANT_TYPE_VARDICT);
  ask ("OpenFile", &b);
}

int main (void) {
  bus = g_bus_get_sync (G_BUS_TYPE_SESSION, NULL, NULL);
  if (!bus) { say ("no bus", ""); return 1; }
  loop = g_main_loop_new (NULL, FALSE);
  folder ();
  many ();
  several ();
  say ("done", "");
  return 0;
}
