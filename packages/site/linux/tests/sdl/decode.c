// What SDL_image, SDL_mixer and SDL_ttf read and draw, as sizes and checksums: the Linux build and the wasm build must print the
// same. Arguments: a font, then pictures and sounds.
#include <SDL.h>
#include <SDL_image.h>
#include <SDL_mixer.h>
#include <SDL_ttf.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static Uint32 sum(const void *p, size_t n) {
  const Uint8 *b = p; Uint32 h = 2166136261u;
  while (n--) h = (h ^ *b++) * 16777619u;
  return h;
}
static const char *base(const char *p) { const char *s = strrchr(p, '/'); return s ? s + 1 : p; }
static void surface(const char *name, SDL_Surface *s) {
  if (!s) { printf("%s: %s\n", name, SDL_GetError()); return; }
  SDL_Surface *c = SDL_ConvertSurfaceFormat(s, SDL_PIXELFORMAT_ARGB8888, 0);
  printf("%s: %dx%d %08x\n", name, c->w, c->h, sum(c->pixels, (size_t)c->pitch * c->h));
  SDL_FreeSurface(c); SDL_FreeSurface(s);
}
int main(int argc, char **argv) {
  setvbuf(stdout, NULL, _IONBF, 0);
  if (argc < 2 || SDL_Init(SDL_INIT_AUDIO) || TTF_Init()) { printf("start: %s\n", SDL_GetError()); return 1; }
  if (Mix_OpenAudio(48000, AUDIO_S16SYS, 2, 1024)) { printf("audio: %s\n", Mix_GetError()); return 1; }
  TTF_Font *font = TTF_OpenFont(argv[1], 24);
  SDL_Color ink = { 10, 20, 30, 255 };
  surface("text", font ? TTF_RenderUTF8_Blended(font, "Sphinx of black quartz, judge my vow: 0123456789", ink) : NULL);
  for (int i = 2; i < argc; i++) {
    const char *dot = strrchr(argv[i], '.');
    if (dot && (!strcmp(dot, ".wav") || !strcmp(dot, ".ogg") || !strcmp(dot, ".mp3") || !strcmp(dot, ".flac"))) {
      Mix_Chunk *c = Mix_LoadWAV(argv[i]);
      if (c) printf("%s: %u bytes %08x\n", base(argv[i]), (unsigned)c->alen, sum(c->abuf, c->alen)); else printf("%s: %s\n", base(argv[i]), Mix_GetError());
      // DUMP=<folder> keeps the decoded samples, to say how far two builds are apart where their checksums differ.
      if (c && getenv("DUMP")) {
        char path[512]; snprintf(path, sizeof path, "%s/%s.raw", getenv("DUMP"), base(argv[i]));
        FILE *f = fopen(path, "wb"); if (f) { fwrite(c->abuf, 1, c->alen, f); fclose(f); }
      }
      Mix_FreeChunk(c);
    } else surface(base(argv[i]), IMG_Load(argv[i]));
  }
  if (font) TTF_CloseFont(font);
  Mix_CloseAudio(); TTF_Quit(); SDL_Quit();
  return 0;
}
