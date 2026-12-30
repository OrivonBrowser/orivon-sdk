/* A limit of docs/safety.md is reached, passed by one, and reached again once all was given back. */
#include <stdio.h>
#include <stdlib.h>
static void judge (const char *id, const char *what, int first, int second, int least, int most) {
  if (first >= least && first <= most && second == first) printf ("ok %s %s: %d, and %d after giving back\n", id, what, first, second);
  else printf ("not ok %s %s: %d the first time, %d after giving back (%d to %d expected)\n", id, what, first, second, least, most);
}
