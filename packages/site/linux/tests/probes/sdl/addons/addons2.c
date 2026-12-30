/* SDL_image, SDL_mixer and SDL_ttf of the sdl2 set: every format they can be asked for, from files in the program's folder. */
#include <SDL.h>
#include <SDL_image.h>
#include <SDL_mixer.h>
#include <SDL_ttf.h>
#include <stdio.h>
#define OUT(id, ...) do { printf("CHK %s ", id); printf(__VA_ARGS__); printf("\n"); fflush(stdout); } while (0)
static unsigned sum(SDL_Surface *s) {
  SDL_Surface *c = SDL_ConvertSurfaceFormat(s, SDL_PIXELFORMAT_RGBA32, 0); unsigned h = 2166136261u;
  for (int y = 0; y < c->h; y++) for (int x = 0; x < c->w * 4; x++) h = (h ^ ((Uint8 *)c->pixels)[y * c->pitch + x]) * 16777619u;
  SDL_FreeSurface(c); return h;
}
int main(int argc, char **argv) {
  SDL_SetHint(SDL_HINT_AUDIODRIVER, "dummy");
  if (SDL_Init(SDL_INIT_AUDIO)) { OUT("init", "%s", SDL_GetError()); return 1; }
  static const char *const pics[] = { "sample.avif", "sample.bmp", "sample.cur", "sample.ico", "sample.jpg", "sample.jxl", "sample.pcx", "sample.png", "sample.pnm", "sample.qoi", "sample.tga", "sample.tif", "sample.webp", "sample.xcf", "sample.xpm", "svg.svg", "palette.gif", "nothing.png" };
  OUT("img-init", "%x", IMG_Init(IMG_INIT_JPG | IMG_INIT_PNG | IMG_INIT_TIF | IMG_INIT_WEBP | IMG_INIT_JXL | IMG_INIT_AVIF));
  for (int i = 0; i < (int)SDL_arraysize(pics); i++) {
    char id[48]; SDL_snprintf(id, sizeof id, "img-%s", pics[i]); SDL_Surface *s = IMG_Load(pics[i]);
    if (s) { OUT(id, "%dx%d %08x", s->w, s->h, sum(s)); SDL_FreeSurface(s); } else OUT(id, "none %s", IMG_GetError());
  }
  { SDL_Surface *s = IMG_Load("sample.png"); if (s) { SDL_ClearError(); int a = IMG_SavePNG(s, "out.png"); OUT("img-savepng", "%d %s", a, SDL_GetError()); SDL_ClearError(); a = IMG_SaveJPG(s, "out.jpg", 90); OUT("img-savejpg", "%d %s", a, SDL_GetError()); OUT("img-format", "%s", SDL_GetPixelFormatName(s->format->format)); SDL_Surface *b = IMG_Load("out.png"); OUT("img-resaved", "%s", b && sum(b) == sum(s) ? "same" : "differs"); SDL_FreeSurface(b); SDL_FreeSurface(s); } }
  OUT("mix-init", "%x", Mix_Init(MIX_INIT_FLAC | MIX_INIT_MOD | MIX_INIT_MP3 | MIX_INIT_OGG | MIX_INIT_MID | MIX_INIT_OPUS | MIX_INIT_WAVPACK));
  if (Mix_OpenAudio(44100, AUDIO_S16SYS, 2, 1024)) OUT("mix-open", "%s", Mix_GetError());
  static const char *const songs[] = { "a.wav", "a.ogg", "a.mp3", "a.flac", "a.opus", "a.mid", "nothing.wav" };
  for (int i = 0; i < (int)SDL_arraysize(songs); i++) {
    char id[48]; SDL_snprintf(id, sizeof id, "mix-chunk-%s", songs[i]); Mix_Chunk *c = Mix_LoadWAV(songs[i]);
    if (c) { OUT(id, "%u", c->alen); Mix_FreeChunk(c); } else OUT(id, "none %s", Mix_GetError());
    SDL_snprintf(id, sizeof id, "mix-music-%s", songs[i]); Mix_Music *m = Mix_LoadMUS(songs[i]);
    if (m) { int r = Mix_PlayMusic(m, 1); SDL_Delay(100); OUT(id, "type=%d play=%d playing=%d duration=%.1f", Mix_GetMusicType(m), r, Mix_PlayingMusic(), Mix_MusicDuration(m)); Mix_HaltMusic(); Mix_FreeMusic(m); } else OUT(id, "none %s", Mix_GetError());
  }
  if (TTF_Init()) OUT("ttf-init", "%s", TTF_GetError());
  TTF_Font *f = TTF_OpenFont("f.ttf", 24); OUT("ttf-open", "%s", f ? TTF_FontFaceFamilyName(f) : TTF_GetError());
  if (f) {
    static const char *const words[] = { "Hello", "h\xc3\xa9llo \xc5\xb5", "" };
    for (int i = 0; i < 3; i++) { char id[32]; int a = 0, b = 0; SDL_snprintf(id, sizeof id, "ttf-text-%d", i); TTF_SizeUTF8(f, words[i], &a, &b); SDL_Color c = { 255, 255, 255, 255 }; SDL_Surface *s = TTF_RenderUTF8_Blended(f, words[i], c); if (s) { OUT(id, "%dx%d %dx%d %08x", a, b, s->w, s->h, sum(s)); SDL_FreeSurface(s); } else OUT(id, "%dx%d none %s", a, b, TTF_GetError()); }
    TTF_SetFontStyle(f, TTF_STYLE_BOLD | TTF_STYLE_ITALIC); TTF_SetFontOutline(f, 2); { SDL_Color c = { 255, 0, 0, 255 }, bg = { 0, 0, 0, 255 }; SDL_Surface *s = TTF_RenderUTF8_Shaded_Wrapped(f, "a long line that wraps over more than one", c, bg, 100); if (s) { OUT("ttf-wrapped", "%dx%d", s->w, s->h); SDL_FreeSurface(s); } else OUT("ttf-wrapped", "%s", TTF_GetError()); }
    TTF_CloseFont(f);
  }
  TTF_Quit(); Mix_CloseAudio(); Mix_Quit(); IMG_Quit(); SDL_Quit(); OUT("quit", "1"); SDL_Delay(8000); return 0;
}
