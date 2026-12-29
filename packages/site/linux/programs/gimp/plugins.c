// The file plug-ins as one program, started under each one's name (as busybox is): GIMP runs a plug-in by the path of its file,
// so the site ships this one program at each plug-in's path and it picks the main to run from argv[0].
#include <stdio.h>
#include <string.h>

int plugin_file_png_main (int argc, char **argv);
int plugin_file_jpeg_main (int argc, char **argv);
int plugin_file_tiff_main (int argc, char **argv);
int plugin_file_webp_main (int argc, char **argv);

int
main (int argc, char **argv)
{
  static const struct { const char *name; int (*run) (int, char **); } plugins[] = {
    { "file-png", plugin_file_png_main },
    { "file-jpeg", plugin_file_jpeg_main },
    { "file-tiff", plugin_file_tiff_main },
    { "file-webp", plugin_file_webp_main },
  };
  const char *name = strrchr (argv[0], '/');
  name = name ? name + 1 : argv[0];
  for (size_t i = 0; i < sizeof plugins / sizeof *plugins; i++)
    if (strcmp (name, plugins[i].name) == 0)
      return plugins[i].run (argc, argv);
  fprintf (stderr, "%s: not a plug-in of this program\n", name);
  return 64;
}
