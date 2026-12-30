// What Exiv2 refuses reaches a C program as gexiv2's error, never as the program's end. Arguments: the folder of
// the files odd-metadata.py writes. Prints one line a check; the same source on Linux prints the same lines.
#include <gexiv2/gexiv2.h>
#include <glib/gstdio.h>
#include <stdio.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>

static const char *dir;

static void opened(const char *name)
{
  g_autofree char *path = g_build_filename(dir, name, NULL);
  GExiv2Metadata *m = gexiv2_metadata_new();
  GError *error = NULL;
  gboolean ok = gexiv2_metadata_open_path(m, path, &error);
  gchar **exif = ok ? gexiv2_metadata_get_exif_tags(m) : NULL;
  gchar **xmp = ok ? gexiv2_metadata_get_xmp_tags(m) : NULL;
  printf("open %s: %d exif %u xmp %u %s\n", name, ok, exif ? g_strv_length(exif) : 0,
         xmp ? g_strv_length(xmp) : 0, error ? error->message : "-");
  g_strfreev(exif);
  g_strfreev(xmp);
  g_clear_error(&error);
  g_object_unref(m);
}

static void tags(const char *when)
{
  GExiv2Metadata *m = gexiv2_metadata_new();
  g_autofree char *path = g_build_filename(dir, "good.jpg", NULL);
  GError *error = NULL;
  gexiv2_metadata_open_path(m, path, &error);
  const char *names[] = { "Exif.Image.Make", "Exif.Nope.Nope", "Xmp.nope.x", "Iptc.Nope.x", "nonsense", "" };
  for (guint i = 0; i < G_N_ELEMENTS(names); i++) {
    GError *e = NULL;
    g_autofree gchar *value = gexiv2_metadata_try_get_tag_string(m, names[i], &e);
    gboolean set = gexiv2_metadata_try_set_tag_string(m, names[i], "abc", NULL);
    printf("tag %s '%s': %s set %d %s\n", when, names[i], value ? value : "(none)", set, e ? e->message : "-");
    g_clear_error(&e);
  }
  GError *e = NULL;
  g_autofree char *nowhere = g_build_filename(dir, "no", "such", "file.jpg", NULL);
  gboolean saved = gexiv2_metadata_save_file(m, nowhere, &e);
  printf("save %s nowhere: %d %d\n", when, saved, e != NULL);
  g_clear_error(&e);
  for (int i = 0; i < 2; i++) {
    gboolean done = gexiv2_metadata_try_register_xmp_namespace("http://example.org/probe/1.0/", "probe", &e);
    printf("namespace %s %d: %d %s\n", when, i, done, e ? e->message : "-");
    g_clear_error(&e);
  }
  g_clear_error(&error);
  g_object_unref(m);
}

int main(int argc, char **argv)
{
  setvbuf(stdout, NULL, _IOLBF, 0);
  dir = argc > 1 ? argv[1] : ".";
  gexiv2_initialize();
  gexiv2_log_set_level(GEXIV2_LOG_LEVEL_MUTE);
  const char *files[] = { "good.jpg", "badxmp.png", "badexif.png", "badexif.jpg", "badicc.png", "empty.jpg",
                          "text.png", "cut.jpg", "missing.png" };
  for (guint i = 0; i < G_N_ELEMENTS(files); i++) opened(files[i]);
  tags("first");
  // Thousands of throws: what a failed one leaves on the stack or the heap adds up.
  for (int i = 0; i < 3000; i++) {
    GExiv2Metadata *m = gexiv2_metadata_new();
    GError *error = NULL;
    g_autofree char *path = g_build_filename(dir, "text.png", NULL);
    gexiv2_metadata_open_path(m, path, &error);
    g_clear_error(&error);
    g_object_unref(m);
  }
  opened("good.jpg");
  // A plug-in's process: the same in a child.
  fflush(stdout);
  pid_t child = fork();
  if (child == 0) {
    opened("badxmp.png");
    opened("badexif.png");
    opened("text.png");
    fflush(stdout);
    _exit(0);
  }
  int status = 0;
  waitpid(child, &status, 0);
  printf("child ended %d\n", WIFEXITED(status) ? WEXITSTATUS(status) : -1);
  tags("after");
  return 0;
}
