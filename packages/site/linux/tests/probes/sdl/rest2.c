/* The SDL 2 functions the calls program cannot make: those that wait, take a va_list or want a real thing first. */
#include <SDL.h>
#include <SDL_syswm.h>
#include <stdarg.h>
#include <stdio.h>
#define OUT(id, ...) do { printf("CHK %s ", id); printf(__VA_ARGS__); printf("\n"); fflush(stdout); } while (0)
static SDL_sem *sem; static SDL_mutex *lock; static SDL_cond *cond; static int ready;
static int worker(void *u) { SDL_Delay(50); SDL_LockMutex(lock); ready = 1; SDL_CondSignal(cond); SDL_UnlockMutex(lock); SDL_SemPost(sem); SDL_Event e = { 0 }; e.type = SDL_USEREVENT; SDL_Delay(50); SDL_PushEvent(&e); return (int)(intptr_t)u; }
static void va(const char *fmt, ...) {
  va_list a; char t[64] = ""; char *p = NULL;
  va_start(a, fmt); int n = SDL_vsnprintf(t, sizeof t, fmt, a); va_end(a); OUT("SDL_vsnprintf", "%d %s", n, t);
  va_start(a, fmt); n = SDL_vasprintf(&p, fmt, a); va_end(a); OUT("SDL_vasprintf", "%d %s", n, p); SDL_free(p);
  va_start(a, fmt); SDL_LogMessageV(SDL_LOG_CATEGORY_APPLICATION, SDL_LOG_PRIORITY_ERROR, fmt, a); va_end(a); OUT("SDL_LogMessageV", "v");
}
static void scan(const char *s, const char *fmt, ...) { va_list a; va_start(a, fmt); int n = SDL_vsscanf(s, fmt, a); va_end(a); OUT("SDL_vsscanf", "%d", n); }
static int keep(void *u, SDL_Event *e) { return e->type != SDL_USEREVENT + 1; }
int main(int argc, char **argv) {
  if (SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO | SDL_INIT_SENSOR)) { OUT("init", "failed %s", SDL_GetError()); return 1; }
  va("%d and %s", 42, "so"); { int x, y; scan("12 34", "%d %d", &x, &y); }
  sem = SDL_CreateSemaphore(0); lock = SDL_CreateMutex(); cond = SDL_CreateCond();
  OUT("SDL_SemWaitTimeout", "%d", SDL_SemWaitTimeout(sem, 20));
  SDL_Thread *t = SDL_CreateThread(worker, "one", (void *)5); OUT("SDL_CreateThread", "%d %s", t != NULL, SDL_GetThreadName(t));
  SDL_LockMutex(lock); while (!ready) SDL_CondWait(cond, lock); OUT("SDL_CondWait", "%d", ready); SDL_UnlockMutex(lock);
  OUT("SDL_SemWait", "%d", SDL_SemWait(sem));
  { SDL_Event e; int got = 0; for (int i = 0; i < 100 && SDL_WaitEventTimeout(&e, 100); i++) if (e.type == SDL_USEREVENT) { got = 1; break; } OUT("SDL_WaitEventTimeout", "%d", got); }
  int status = 0; SDL_WaitThread(t, &status); OUT("SDL_WaitThread", "%d", status);
  ready = 0; t = SDL_CreateThreadWithStackSize(worker, "two", 1 << 20, (void *)9); OUT("SDL_CreateThreadWithStackSize", "%d", t != NULL); SDL_WaitThread(t, &status); OUT("thread-two", "%d", status);
  { SDL_Event e; SDL_FlushEvents(0, 0xffffffff); SDL_zero(e); e.type = SDL_USEREVENT + 1; SDL_PushEvent(&e); e.type = SDL_USEREVENT + 2; SDL_PushEvent(&e);
    SDL_FilterEvents(keep, NULL); OUT("SDL_FilterEvents", "%d %d", SDL_HasEvent(SDL_USEREVENT + 1), SDL_HasEvent(SDL_USEREVENT + 2)); OUT("SDL_WaitEvent", "%d", SDL_WaitEvent(&e)); }
  SDL_hid_init(); { SDL_hid_device_info *d = SDL_hid_enumerate(0, 0); OUT("SDL_hid_enumerate", "%d", d != NULL); SDL_hid_free_enumeration(d); OUT("SDL_hid_free_enumeration", "v"); } SDL_hid_exit();
  { void *so = SDL_LoadObject("libm.so.6"); OUT("SDL_LoadObject", "%d", so != NULL); void *f = so ? SDL_LoadFunction(so, "cos") : NULL; OUT("SDL_LoadFunction", "%d", f != NULL); if (so) SDL_UnloadObject(so); }
  { const SDL_MessageBoxButtonData b = { 0, 1, "Fine" }; const SDL_MessageBoxData d = { SDL_MESSAGEBOX_ERROR, NULL, "title", "words of the box", 1, &b, NULL }; int hit = -2, r = SDL_ShowMessageBox(&d, &hit); OUT("SDL_ShowMessageBox", "%d %d %s", r, hit, r ? SDL_GetError() : ""); }
  { const SDL_AssertData *x = SDL_GetAssertionReport(); OUT("SDL_GetAssertionReport", "%d", x == NULL); static SDL_AssertData d = { 1, 0, "c", 0, 0, 0, 0 }; OUT("SDL_ReportAssertion", "%d", (int)SDL_ReportAssertion(&d, "fn", "file.c", 3)); }
  { Uint8 buf[8] = { 0 }; SDL_RWops *io = SDL_RWFromMem(buf, 8); OUT("SDL_WriteU8", "%d", (int)SDL_WriteU8(io, 7)); OUT("SDL_RWtell", "%d", (int)SDL_RWtell(io)); OUT("SDL_RWsize", "%d", (int)SDL_RWsize(io)); SDL_RWclose(io); }
  { char *p = SDL_malloc(4); strcpy(p, "abc"); p = SDL_realloc(p, 100); OUT("SDL_realloc", "%s", p); SDL_free(p); }
  { char in[] = "h\xc3\xa9"; char out[16] = ""; const char *i = in; char *o = out; size_t il = 3, ol = 16; SDL_iconv_t c = SDL_iconv_open("ISO-8859-1", "UTF-8"); size_t r = SDL_iconv(c, &i, &il, &o, &ol); OUT("SDL_iconv", "%d %d %x", (int)r, (int)ol, (unsigned char)out[1]); OUT("SDL_iconv_close", "%d", SDL_iconv_close(c)); }
  { SDL_Window *w = SDL_CreateWindow("x", 0, 0, 64, 48, 0); SDL_Renderer *r = SDL_CreateRenderer(w, -1, SDL_RENDERER_SOFTWARE); OUT("SDL_RenderFlush", "%d", SDL_RenderFlush(r));
    SDL_SysWMinfo i; SDL_VERSION(&i.version); SDL_bool ok = SDL_GetWindowWMInfo(w, &i); OUT("SDL_GetWindowWMInfo", "%d %d", ok, ok ? i.subsystem : -1); }
  { SDL_SensorClose(NULL); OUT("SDL_SensorClose", "v"); SDL_FreeWAV(NULL); OUT("SDL_FreeWAV", "v"); }
  OUT("done", "1"); SDL_Quit(); return 0;
}
