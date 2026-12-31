/* The names of character sets that programs give iconv_open, and what each turns "e-acute, euro, snowman" into. */
#include <errno.h>
#include <iconv.h>
#include <stdio.h>
#include <string.h>
static void to (const char *name) {
  iconv_t c = iconv_open(name, "UTF-8");
  if (c == (iconv_t)-1) { printf("%-24s refused: %s\n", name, strerror(errno)); return; }
  char in[] = "a\xc3\xa9\xe2\x82\xac\xe2\x98\x83z", out[64], *i = in, *o = out; size_t a = strlen(in), b = sizeof out; errno = 0;
  size_t r = iconv(c, &i, &a, &o, &b);
  printf("%-24s %zd (%s):", name, (ssize_t)r, r == (size_t)-1 ? strerror(errno) : "");
  for (char *p = out; p < o; p++) printf(" %02x", (unsigned char)*p);
  puts(""); iconv_close(c);
}
int main (void) {
  const char *names[] = { "CP850", "850", "IBM850", "850//TRANSLIT//IGNORE", "ASCII//TRANSLIT", "ISO-8859-1//TRANSLIT", "ISO-8859-1//IGNORE", "LATIN1", "L1", "CP1252", "WINDOWS-1252", "UTF-8//IGNORE", "UTF-16LE", "UCS-2", "WCHAR_T", "SHIFT_JIS", "" };
  for (unsigned i = 0; i < sizeof names / sizeof *names; i++) to(names[i]);
  return 0;
}
