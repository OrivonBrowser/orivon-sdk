/* A program that does nothing but sleep: every judge of a program has to fail it. */
#include <unistd.h>

int main (void) {
  for (;;) sleep (3600);
}
