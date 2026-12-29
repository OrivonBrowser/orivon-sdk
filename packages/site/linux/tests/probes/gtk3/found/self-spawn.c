/* self.c: a program starts itself again by the name it was started under (argv[0]), as g_test_trap_subprocess and many
 * programs do, and by /proc/self/exe. The first fails in a tab: argv[0] is a bare file name and no folder of PATH
 * holds it. */
#include <glib.h>
#include <stdio.h>
#include <string.h>

static void again (const char *id, char *how) {
  char *args[] = { how, "child", NULL }, *out = NULL;
  int status = -1;
  GError *e = NULL;
  gboolean ran = g_spawn_sync (NULL, args, NULL, G_SPAWN_SEARCH_PATH, NULL, NULL, &out, NULL, &status, &e);
  printf ("%s %s %s\n", ran && out && !strcmp (out, "child\n") ? "ok" : "not ok", id, ran ? "" : e->message);
}

int main (int argc, char **argv) {
  if (argc > 1) { puts ("child"); return 0; }
  printf ("argv0 %s\n", argv[0]);
  again ("self-by-argv0", argv[0]);
  again ("self-by-proc-exe", "/proc/self/exe");
  printf ("done\n");
  return 0;
}
