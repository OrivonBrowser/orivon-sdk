/* How long a line on stderr, a line by SDL_Log, a test assertion's line and SDL_Delay(100) take: SDL's testtimer
 * times a delay with some such lines inside it. On Linux each takes well under a millisecond. */
#include <SDL3/SDL.h>
#include <SDL3/SDL_test.h>
#include <stdio.h>
int main(void) {
  for (int i = 0; i < 8; i++) {
    Uint64 a = SDL_GetTicks(); fputs("line one\n", stderr); Uint64 b = SDL_GetTicks(); SDL_Log("line two"); Uint64 c = SDL_GetTicks();
    SDLTest_AssertPass("line three"); Uint64 d = SDL_GetTicks(); SDL_Delay(100); Uint64 e = SDL_GetTicks();
    printf("CHK turn%d stderr %d log %d assert %d delay %d\n", i, (int)(b - a), (int)(c - b), (int)(d - c), (int)(e - d)); fflush(stdout);
  }
  puts("CHK done 1"); return 0;
}
