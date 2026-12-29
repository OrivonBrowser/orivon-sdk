// A title set the way older programs set it (XmbSetWMName, so WM_NAME in COMPOUND_TEXT where Latin-1 cannot hold it):
// the title bars of the two floating windows must read as written.
#include "x.h"
#include <X11/Xlocale.h>

int main(void) {
  setlocale(LC_ALL, "");
  open_display();
  const char *titles[] = { "Zürich – файл Ελλάδα", "a € 日本語 한글 😀" };
  for (int i = 0; i < 2; i++) {
    Window w = make(100, 100 + 200 * i, 500, 100, "");
    XSizeHints h = { .flags = USPosition | PMinSize | PMaxSize, .x = 100, .y = 100 + 200 * i, .min_width = 500, .min_height = 100, .max_width = 500, .max_height = 100 };
    XSetWMNormalHints(d, w, &h);
    XmbSetWMProperties(d, w, titles[i], titles[i], 0, 0, 0, 0, 0);
    XSetWMNormalHints(d, w, &h);
    XMapWindow(d, w);
  }
  settle_ms(1500);
  puts("# ready"); fflush(stdout);
  sleep(20);
  puts("# failed 0");
  return 0;
}
