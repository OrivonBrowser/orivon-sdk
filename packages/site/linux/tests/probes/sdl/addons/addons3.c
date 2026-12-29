/* Every public function of SDL_image, SDL_mixer and SDL_ttf of the sdl2 set, with arguments that mean something.
 * The line of each says what came back; Linux says what should. Wants f.ttf beside it. */
#include <SDL.h>
#include <SDL_image.h>
#include <SDL_mixer.h>
#include <SDL_ttf.h>
#include <stdio.h>
#include <string.h>
#define OUT(id, ...) do { printf("CHK %s ", id); printf(__VA_ARGS__); printf("\n"); fflush(stdout); } while (0)
#define I(id, e) OUT(#id, "%ld", (long)(e))
#define S(id, e) do { const char *s_ = (e); OUT(#id, "%s", s_ ? s_ : "null"); } while (0)
#define PIC(id, e) do { SDL_Surface *p_ = (e); if (p_) { OUT(#id, "%dx%d %08x", p_->w, p_->h, sum(p_)); SDL_FreeSurface(p_); } else OUT(#id, "none"); } while (0)
#define V(id, e) do { e; OUT(#id, "v"); } while (0)
static unsigned sum(SDL_Surface *s) {
  SDL_Surface *c = SDL_ConvertSurfaceFormat(s, SDL_PIXELFORMAT_RGBA32, 0); unsigned h = 2166136261u;
  if (!c) return 0;
  for (int y = 0; y < c->h; y++) for (int x = 0; x < c->w * 4; x++) h = (h ^ ((Uint8 *)c->pixels)[y * c->pitch + x]) * 16777619u;
  SDL_FreeSurface(c); return h;
}
static const char *const xpm[] = { "2 2 2 1", "a c #ff0000", "b c #00ff00", "ab", "ba" };
static const char svg[] = "<svg xmlns='http://www.w3.org/2000/svg' width='8' height='8'><rect width='8' height='4' fill='#00f'/></svg>";
static const unsigned char gif[] = { 'G','I','F','8','9','a', 2,0, 1,0, 0x80, 0,0, 255,0,0, 0,0,255, 0x21,0xf9,4,0,10,0,0,0, 0x2c, 0,0,0,0, 2,0,1,0, 0, 2, 2, 0x44,0x0a, 0, 0x21,0xf9,4,0,10,0,0,0, 0x2c, 0,0,0,0, 2,0,1,0, 0, 2, 2, 0x44,0x0a, 0, 0x3b };
static SDL_RWops *mem(const void *p, int n) { return SDL_RWFromConstMem(p, n); }
static unsigned char wav[44 + 8820 * 2];
static void make_wav(void) {
  int data = sizeof wav - 44; memcpy(wav, "RIFF\0\0\0\0WAVEfmt \x10\0\0\0\1\0\1\0\x44\xac\0\0\x88\x58\1\0\2\0\x10\0data", 40);
  *(Uint32 *)(wav + 4) = 36 + data; *(Uint32 *)(wav + 40) = data;
  for (int i = 0; i < data / 2; i++) ((Sint16 *)(wav + 44))[i] = (i / 50) % 2 ? 3000 : -3000;
}
static void images(SDL_Renderer *r) {
  I(IMG_Linked_Version, IMG_Linked_Version()->minor); I(IMG_Init, IMG_Init(IMG_INIT_PNG | IMG_INIT_JPG));
  SDL_Surface *p = SDL_CreateRGBSurfaceWithFormat(0, 8, 8, 32, SDL_PIXELFORMAT_RGBA32); SDL_FillRect(p, NULL, SDL_MapRGBA(p->format, 10, 200, 30, 255));
  I(IMG_SavePNG, IMG_SavePNG(p, "g.png")); I(IMG_SaveJPG, IMG_SaveJPG(p, "g.jpg", 90));
  static unsigned char png[4096], jpg[4096]; SDL_RWops *w = SDL_RWFromMem(png, sizeof png); I(IMG_SavePNG_RW, IMG_SavePNG_RW(p, w, 0)); int np = (int)SDL_RWtell(w); SDL_RWclose(w);
  w = SDL_RWFromMem(jpg, sizeof jpg); I(IMG_SaveJPG_RW, IMG_SaveJPG_RW(p, w, 0, 80)); int nj = (int)SDL_RWtell(w); SDL_RWclose(w);
  PIC(IMG_Load, IMG_Load("g.png")); PIC(IMG_Load_RW, IMG_Load_RW(mem(jpg, nj), 1)); PIC(IMG_LoadTyped_RW, IMG_LoadTyped_RW(mem(png, np), 1, "PNG"));
  I(IMG_LoadTexture, IMG_LoadTexture(r, "g.png") != NULL); I(IMG_LoadTexture_RW, IMG_LoadTexture_RW(r, mem(png, np), 1) != NULL);
  I(IMG_LoadTextureTyped_RW, IMG_LoadTextureTyped_RW(r, mem(jpg, nj), 1, "JPG") != NULL);
#define IS(k) I(IMG_is##k##_png, IMG_is##k(mem(png, np)))
  IS(AVIF); IS(ICO); IS(CUR); IS(BMP); IS(GIF); IS(JPG); IS(JXL); IS(LBM); IS(PCX); IS(PNG); IS(PNM); IS(SVG); IS(QOI); IS(TIF); IS(XCF); IS(XPM); IS(XV); IS(WEBP);
  /* each loader on a PNG: refused, except its own */
#define L(k) PIC(IMG_Load##k##_RW, IMG_Load##k##_RW(mem(png, np)))
  L(AVIF); L(ICO); L(CUR); L(BMP); L(GIF); L(JPG); L(JXL); L(LBM); L(PCX); L(PNG); L(PNM); L(TGA); L(TIF); L(XCF); L(XPM); L(XV); L(WEBP); L(QOI);
  PIC(IMG_LoadSVG_RW, IMG_LoadSVG_RW(mem(svg, sizeof svg - 1))); PIC(IMG_LoadSizedSVG_RW, IMG_LoadSizedSVG_RW(mem(svg, sizeof svg - 1), 16, 0));
  PIC(IMG_ReadXPMFromArray, IMG_ReadXPMFromArray((char **)xpm)); PIC(IMG_ReadXPMFromArrayToRGB888, IMG_ReadXPMFromArrayToRGB888((char **)xpm));
  PIC(IMG_LoadGIF_RW_own, IMG_LoadGIF_RW(mem(gif, sizeof gif)));
  IMG_Animation *a = IMG_LoadGIFAnimation_RW(mem(gif, sizeof gif)); OUT("IMG_LoadGIFAnimation_RW", "%d %d", a ? a->count : -1, a ? a->delays[0] : -1); IMG_FreeAnimation(a);
  a = IMG_LoadAnimation_RW(mem(gif, sizeof gif), 1); I(IMG_LoadAnimation_RW, a ? a->count : -1); V(IMG_FreeAnimation, IMG_FreeAnimation(a));
  a = IMG_LoadAnimationTyped_RW(mem(gif, sizeof gif), 1, "GIF"); I(IMG_LoadAnimationTyped_RW, a ? a->count : -1); IMG_FreeAnimation(a);
  { SDL_RWops *f = SDL_RWFromFile("g.gif", "wb"); SDL_RWwrite(f, gif, 1, sizeof gif); SDL_RWclose(f); a = IMG_LoadAnimation("g.gif"); I(IMG_LoadAnimation, a ? a->count : -1); IMG_FreeAnimation(a); }
  a = IMG_LoadWEBPAnimation_RW(mem(png, np)); I(IMG_LoadWEBPAnimation_RW, a ? a->count : -1); IMG_FreeAnimation(a);
  SDL_FreeSurface(p); V(IMG_Quit, IMG_Quit());
}
static volatile int mixed, hooked, finished, channel_done, effect_runs, effect_done;
static void post(void *u, Uint8 *s, int n) { (void)u; (void)s; (void)n; mixed++; }
static void hook(void *u, Uint8 *s, int n) { (void)u; memset(s, 0, n); hooked++; }
static void music_end(void) { finished++; }
static void channel_end(int c) { (void)c; channel_done++; }
static void effect(int c, void *s, int n, void *u) { (void)c; (void)s; (void)n; (void)u; effect_runs++; }
static void effect_end(int c, void *u) { (void)c; (void)u; effect_done++; }
static int font_each(const char *path, void *u) { (void)path; (*(int *)u)++; return 1; }
static void mixer(void) {
  make_wav();
  I(Mix_Linked_Version, Mix_Linked_Version()->minor); I(Mix_Init, Mix_Init(MIX_INIT_OGG));
  I(Mix_OpenAudio, Mix_OpenAudio(44100, AUDIO_S16SYS, 1, 512)); V(Mix_CloseAudio, Mix_CloseAudio());
  I(Mix_OpenAudioDevice, Mix_OpenAudioDevice(44100, AUDIO_S16SYS, 1, 512, NULL, 0));
  int hz = 0, ch = 0; Uint16 fmt = 0; int q = Mix_QuerySpec(&hz, &fmt, &ch); OUT("Mix_QuerySpec", "%d %d %x %d", q, hz, fmt, ch);
  V(Mix_PauseAudio, Mix_PauseAudio(0)); I(Mix_AllocateChannels, Mix_AllocateChannels(8));
  { SDL_RWops *f = SDL_RWFromFile("g.wav", "wb"); SDL_RWwrite(f, wav, 1, sizeof wav); SDL_RWclose(f); }
  Mix_Chunk *c = Mix_LoadWAV("g.wav"); I(Mix_LoadWAV, c ? c->alen : 0);
  Mix_Chunk *c2 = Mix_LoadWAV_RW(mem(wav, sizeof wav), 1); I(Mix_LoadWAV_RW, c2 ? c2->alen : 0);
  Mix_Chunk *c3 = Mix_QuickLoad_WAV(wav); I(Mix_QuickLoad_WAV, c3 ? c3->alen : 0);
  Mix_Chunk *c4 = Mix_QuickLoad_RAW(wav + 44, 1000); I(Mix_QuickLoad_RAW, c4 ? c4->alen : 0);
  Mix_Music *m = Mix_LoadMUS("g.wav"); I(Mix_LoadMUS, m != NULL);
  Mix_Music *m2 = Mix_LoadMUS_RW(mem(wav, sizeof wav), 1); I(Mix_LoadMUS_RW, m2 != NULL);
  Mix_Music *m3 = Mix_LoadMUSType_RW(mem(wav, sizeof wav), MUS_WAV, 1); I(Mix_LoadMUSType_RW, m3 != NULL);
  I(Mix_GetNumChunkDecoders, Mix_GetNumChunkDecoders()); S(Mix_GetChunkDecoder, Mix_GetChunkDecoder(0)); I(Mix_HasChunkDecoder, Mix_HasChunkDecoder("WAVE"));
  I(Mix_GetNumMusicDecoders, Mix_GetNumMusicDecoders()); S(Mix_GetMusicDecoder, Mix_GetMusicDecoder(0)); I(Mix_HasMusicDecoder, Mix_HasMusicDecoder("OGG"));
  I(Mix_GetMusicType, Mix_GetMusicType(m)); S(Mix_GetMusicTitle, Mix_GetMusicTitle(m)); S(Mix_GetMusicTitleTag, Mix_GetMusicTitleTag(m));
  S(Mix_GetMusicArtistTag, Mix_GetMusicArtistTag(m)); S(Mix_GetMusicAlbumTag, Mix_GetMusicAlbumTag(m)); S(Mix_GetMusicCopyrightTag, Mix_GetMusicCopyrightTag(m));
  V(Mix_SetPostMix, Mix_SetPostMix(post, NULL)); V(Mix_HookMusicFinished, Mix_HookMusicFinished(music_end)); V(Mix_ChannelFinished, Mix_ChannelFinished(channel_end));
  I(Mix_RegisterEffect, Mix_RegisterEffect(0, effect, effect_end, NULL));
  I(Mix_PlayChannel, Mix_PlayChannel(0, c, 0)); I(Mix_Playing, Mix_Playing(0)); I(Mix_GetChunk, Mix_GetChunk(0) == c);
  SDL_Delay(500); OUT("ran", "mixed=%d effect=%d channel-done=%d effect-done=%d", mixed > 5, effect_runs > 0, channel_done, effect_done);
  Mix_RegisterEffect(1, effect, NULL, NULL); I(Mix_UnregisterEffect, Mix_UnregisterEffect(1, effect)); I(Mix_UnregisterAllEffects, Mix_UnregisterAllEffects(1));
  I(Mix_SetPanning, Mix_SetPanning(1, 255, 0)); I(Mix_SetPosition, Mix_SetPosition(1, 90, 10)); I(Mix_SetDistance, Mix_SetDistance(1, 20)); I(Mix_SetReverseStereo, Mix_SetReverseStereo(MIX_CHANNEL_POST, 1));
  I(Mix_ReserveChannels, Mix_ReserveChannels(2)); I(Mix_GroupChannel, Mix_GroupChannel(2, 7)); I(Mix_GroupChannels, Mix_GroupChannels(3, 5, 7)); I(Mix_GroupCount, Mix_GroupCount(7)); I(Mix_GroupAvailable, Mix_GroupAvailable(7));
  Mix_PlayChannel(3, c, -1); SDL_Delay(20); Mix_PlayChannel(4, c, -1); I(Mix_GroupOldest, Mix_GroupOldest(7)); I(Mix_GroupNewer, Mix_GroupNewer(7));
  I(Mix_Volume, (Mix_Volume(3, 64), Mix_Volume(3, -1))); I(Mix_VolumeChunk, (Mix_VolumeChunk(c, 32), Mix_VolumeChunk(c, -1))); I(Mix_VolumeMusic, (Mix_VolumeMusic(100), Mix_VolumeMusic(-1))); I(Mix_GetMusicVolume, Mix_GetMusicVolume(m)); I(Mix_MasterVolume, (Mix_MasterVolume(90), Mix_MasterVolume(-1)));
  V(Mix_Pause, Mix_Pause(3)); I(Mix_Paused, Mix_Paused(3)); V(Mix_Resume, Mix_Resume(3));
  I(Mix_ExpireChannel, Mix_ExpireChannel(3, 50)); SDL_Delay(200); I(expired, Mix_Playing(3));
  I(Mix_FadingChannel, Mix_FadingChannel(4)); I(Mix_FadeOutChannel, Mix_FadeOutChannel(4, 50)); I(Mix_FadeOutGroup, Mix_FadeOutGroup(7, 50)); I(Mix_HaltGroup, Mix_HaltGroup(7)); I(Mix_HaltChannel, Mix_HaltChannel(-1));
  I(Mix_PlayChannelTimed, Mix_PlayChannelTimed(2, c, -1, 50)); I(Mix_FadeInChannel, Mix_FadeInChannel(3, c2, 0, 50)); I(Mix_FadeInChannelTimed, Mix_FadeInChannelTimed(4, c4, -1, 20, 60)); SDL_Delay(400); I(all_done, Mix_Playing(-1));
  I(Mix_PlayMusic, Mix_PlayMusic(m, 0)); I(Mix_PlayingMusic, Mix_PlayingMusic()); V(Mix_PauseMusic, Mix_PauseMusic()); I(Mix_PausedMusic, Mix_PausedMusic()); V(Mix_ResumeMusic, Mix_ResumeMusic()); V(Mix_RewindMusic, Mix_RewindMusic());
  OUT("Mix_MusicDuration", "%.2f", Mix_MusicDuration(m)); I(Mix_SetMusicPosition, Mix_SetMusicPosition(0.05)); OUT("Mix_GetMusicPosition", "%d", Mix_GetMusicPosition(m) > 0);
  OUT("loop", "%.2f %.2f %.2f", Mix_GetMusicLoopStartTime(m), Mix_GetMusicLoopEndTime(m), Mix_GetMusicLoopLengthTime(m));
  I(Mix_ModMusicJumpToOrder, Mix_ModMusicJumpToOrder(1)); I(Mix_StartTrack, Mix_StartTrack(m, 1)); I(Mix_GetNumTracks, Mix_GetNumTracks(m));
  SDL_Delay(600); I(music_finished, finished);
  I(Mix_FadeInMusic, Mix_FadeInMusic(m, 0, 50)); I(Mix_FadingMusic, Mix_FadingMusic()); I(Mix_FadeOutMusic, (SDL_Delay(100), Mix_FadeOutMusic(50))); SDL_Delay(200);
  I(Mix_FadeInMusicPos, Mix_FadeInMusicPos(m, 0, 20, 0.02)); I(Mix_HaltMusic, Mix_HaltMusic());
  int marker = 3; V(Mix_HookMusic, Mix_HookMusic(hook, &marker)); I(Mix_GetMusicHookData, Mix_GetMusicHookData() == &marker); SDL_Delay(200); I(hooked, hooked > 2); Mix_HookMusic(NULL, NULL);
  I(Mix_SetMusicCMD, Mix_SetMusicCMD("true")); Mix_SetMusicCMD(NULL); V(Mix_SetSynchroValue, Mix_SetSynchroValue(5)); I(Mix_GetSynchroValue, Mix_GetSynchroValue());
  I(Mix_SetSoundFonts, Mix_SetSoundFonts("/nowhere.sf2")); S(Mix_GetSoundFonts, Mix_GetSoundFonts()); int n = 0; I(Mix_EachSoundFont, Mix_EachSoundFont(font_each, &n));
  I(Mix_SetTimidityCfg, Mix_SetTimidityCfg("t.cfg")); S(Mix_GetTimidityCfg, Mix_GetTimidityCfg());
  V(Mix_FreeChunk, (Mix_FreeChunk(c), Mix_FreeChunk(c2), Mix_FreeChunk(c3), Mix_FreeChunk(c4))); V(Mix_FreeMusic, (Mix_FreeMusic(m), Mix_FreeMusic(m2), Mix_FreeMusic(m3)));
  Mix_CloseAudio(); V(Mix_Quit, Mix_Quit());
}
static void ttf(void) {
  I(TTF_Linked_Version, TTF_Linked_Version()->minor);
  int a, b, c, d, e; TTF_GetFreeTypeVersion(&a, &b, &c); OUT("TTF_GetFreeTypeVersion", "%d", a); TTF_GetHarfBuzzVersion(&a, &b, &c); OUT("TTF_GetHarfBuzzVersion", "%d", a);
  V(TTF_ByteSwappedUNICODE, TTF_ByteSwappedUNICODE(SDL_FALSE)); I(TTF_Init, TTF_Init()); I(TTF_WasInit, TTF_WasInit());
  TTF_Font *f = TTF_OpenFont("f.ttf", 20); I(TTF_OpenFont, f != NULL); if (!f) return;
#define O(n, e) do { TTF_Font *g = (e); I(n, g ? TTF_FontHeight(g) : -1); if (g) TTF_CloseFont(g); } while (0)
  O(TTF_OpenFontIndex, TTF_OpenFontIndex("f.ttf", 20, 0)); O(TTF_OpenFontRW, TTF_OpenFontRW(SDL_RWFromFile("f.ttf", "rb"), 1, 20));
  O(TTF_OpenFontIndexRW, TTF_OpenFontIndexRW(SDL_RWFromFile("f.ttf", "rb"), 1, 20, 0)); O(TTF_OpenFontDPI, TTF_OpenFontDPI("f.ttf", 20, 96, 96));
  O(TTF_OpenFontIndexDPI, TTF_OpenFontIndexDPI("f.ttf", 20, 0, 96, 96)); O(TTF_OpenFontDPIRW, TTF_OpenFontDPIRW(SDL_RWFromFile("f.ttf", "rb"), 1, 20, 96, 96));
  O(TTF_OpenFontIndexDPIRW, TTF_OpenFontIndexDPIRW(SDL_RWFromFile("f.ttf", "rb"), 1, 20, 0, 96, 96));
  I(TTF_SetFontSize, TTF_SetFontSize(f, 18)); I(TTF_SetFontSizeDPI, TTF_SetFontSizeDPI(f, 18, 72, 72));
  V(TTF_SetFontStyle, TTF_SetFontStyle(f, TTF_STYLE_BOLD)); I(TTF_GetFontStyle, TTF_GetFontStyle(f)); TTF_SetFontStyle(f, 0);
  V(TTF_SetFontOutline, TTF_SetFontOutline(f, 1)); I(TTF_GetFontOutline, TTF_GetFontOutline(f)); TTF_SetFontOutline(f, 0);
  V(TTF_SetFontHinting, TTF_SetFontHinting(f, TTF_HINTING_LIGHT)); I(TTF_GetFontHinting, TTF_GetFontHinting(f));
  V(TTF_SetFontWrappedAlign, TTF_SetFontWrappedAlign(f, TTF_WRAPPED_ALIGN_CENTER)); I(TTF_GetFontWrappedAlign, TTF_GetFontWrappedAlign(f));
  I(TTF_FontHeight, TTF_FontHeight(f)); I(TTF_FontAscent, TTF_FontAscent(f)); I(TTF_FontDescent, TTF_FontDescent(f)); I(TTF_FontLineSkip, TTF_FontLineSkip(f));
  V(TTF_SetFontLineSkip, TTF_SetFontLineSkip(f, 30)); V(TTF_SetFontKerning, TTF_SetFontKerning(f, 1)); I(TTF_GetFontKerning, TTF_GetFontKerning(f));
  I(TTF_FontFaces, TTF_FontFaces(f)); I(TTF_FontFaceIsFixedWidth, TTF_FontFaceIsFixedWidth(f)); S(TTF_FontFaceFamilyName, TTF_FontFaceFamilyName(f)); S(TTF_FontFaceStyleName, TTF_FontFaceStyleName(f));
  I(TTF_GlyphIsProvided, TTF_GlyphIsProvided(f, 'A') != 0); I(TTF_GlyphIsProvided32, TTF_GlyphIsProvided32(f, 0x1f600) != 0);
  I(TTF_GlyphMetrics, TTF_GlyphMetrics(f, 'A', &a, &b, &c, &d, &e)); OUT("metrics", "%d %d %d %d %d", a, b, c, d, e);
  I(TTF_GlyphMetrics32, TTF_GlyphMetrics32(f, 'g', &a, &b, &c, &d, &e)); OUT("metrics32", "%d %d %d %d %d", a, b, c, d, e);
  static const Uint16 u[] = { 'A', 'V', 'a', 'x', 0 };
  TTF_SizeText(f, "AVax", &a, &b); OUT("TTF_SizeText", "%dx%d", a, b); TTF_SizeUTF8(f, "A\xc3\xa9", &a, &b); OUT("TTF_SizeUTF8", "%dx%d", a, b); TTF_SizeUNICODE(f, u, &a, &b); OUT("TTF_SizeUNICODE", "%dx%d", a, b);
  TTF_MeasureText(f, "AVaxAVax", 50, &a, &b); OUT("TTF_MeasureText", "%d %d", a, b); TTF_MeasureUTF8(f, "AVaxAVax", 50, &a, &b); OUT("TTF_MeasureUTF8", "%d %d", a, b); TTF_MeasureUNICODE(f, u, 30, &a, &b); OUT("TTF_MeasureUNICODE", "%d %d", a, b);
  SDL_Color fg = { 255, 255, 0, 255 }, bg = { 0, 0, 80, 255 };
#define R(kind, t, x, ...) PIC(TTF_Render##t##_##kind, TTF_Render##t##_##kind(f, x, __VA_ARGS__))
#define RW(kind, t, x, ...) PIC(TTF_Render##t##_##kind##_Wrapped, TTF_Render##t##_##kind##_Wrapped(f, x, __VA_ARGS__, 40))
#define ALL(kind, ...) R(kind, Text, "AVax g", __VA_ARGS__); R(kind, UTF8, "A\xc3\xa9", __VA_ARGS__); R(kind, UNICODE, u, __VA_ARGS__); R(kind, Glyph, 'Q', __VA_ARGS__); R(kind, Glyph32, 'R', __VA_ARGS__); \
  RW(kind, Text, "AVax AVax g", __VA_ARGS__); RW(kind, UTF8, "A\xc3\xa9 A\xc3\xa9 A\xc3\xa9", __VA_ARGS__); RW(kind, UNICODE, u, __VA_ARGS__)
  ALL(Solid, fg); ALL(Shaded, fg, bg); ALL(Blended, fg); ALL(LCD, fg, bg);
  I(TTF_GetFontKerningSizeGlyphs, TTF_GetFontKerningSizeGlyphs(f, 'A', 'V')); I(TTF_GetFontKerningSizeGlyphs32, TTF_GetFontKerningSizeGlyphs32(f, 'A', 'V'));
  I(TTF_SetFontSDF, TTF_SetFontSDF(f, SDL_TRUE)); I(TTF_GetFontSDF, TTF_GetFontSDF(f)); TTF_SetFontSDF(f, SDL_FALSE);
  I(TTF_SetFontDirection, TTF_SetFontDirection(f, TTF_DIRECTION_RTL)); I(TTF_SetFontScriptName, TTF_SetFontScriptName(f, "Arab"));
  V(TTF_CloseFont, TTF_CloseFont(f)); V(TTF_Quit, TTF_Quit());
}
int main(int argc, char **argv) {
  SDL_SetHint(SDL_HINT_AUDIODRIVER, "dummy");
  if (SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO)) { OUT("init", "%s", SDL_GetError()); return 1; }
  SDL_Window *w = SDL_CreateWindow("addons", 0, 0, 64, 48, 0); SDL_Renderer *r = SDL_CreateRenderer(w, -1, SDL_RENDERER_SOFTWARE);
  images(r); mixer(); ttf();
  SDL_Quit(); OUT("done", "1"); return 0;
}
