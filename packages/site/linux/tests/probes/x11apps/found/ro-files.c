// ro-files.c (run with a folder holding doc.txt): what a program is told about a file its site serves. Linux, on a file it
// cannot write: access says no, the mode has no write bit, or the open for writing succeeds.
#include <errno.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>
int main (void) {
  struct stat s = { 0 };
  stat("doc.txt", &s);
  int may = access("doc.txt", W_OK);
  FILE *f = fopen("doc.txt", "r+");
  printf("%s ro-files mode=%o access=%d open r+=%s\n", (may == 0) == (f != NULL) ? "ok" : "not ok", s.st_mode & 0777, may, f ? "opened" : strerror(errno));
  return 0;
}
