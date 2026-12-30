// How long the first connection takes (Xwayland starts then), and what keymaps it compiled, as hex.
#include "x.h"
#include <sys/time.h>
#include <dirent.h>
static double now(void) { struct timeval t; gettimeofday(&t, 0); return t.tv_sec + t.tv_usec / 1e6; }
int main(void) {
  double t = now(); open_display(); printf("# display after %.2f s\n", now() - t);
  const char *dir = getenv("ORIVON_XKM_SAVE");
  DIR *s = dir ? opendir(dir) : 0; struct dirent *e;
  while (s && (e = readdir(s))) if (strstr(e->d_name, ".xkm")) {
    char p[512]; snprintf(p, sizeof p, "%s/%s", dir, e->d_name); FILE *f = fopen(p, "rb"); if (!f) continue;
    printf("KEYMAP %s ", e->d_name); int c; while ((c = fgetc(f)) != EOF) printf("%02x", c); puts("");
  }
  printf("# failed 0\n"); return 0;
}
