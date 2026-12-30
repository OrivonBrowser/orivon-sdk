/* The SDL 3 functions the calls program cannot make: those that wait, take a va_list or want a real thing first. */
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <stdarg.h>
#include <stdio.h>
#define OUT(id, ...) do { printf("CHK %s ", id); printf(__VA_ARGS__); printf("\n"); fflush(stdout); } while (0)
static SDL_Semaphore *sem; static SDL_Mutex *lock; static SDL_Condition *cond; static int ready;
static int worker(void *u) { SDL_Delay(50); SDL_LockMutex(lock); ready = 1; SDL_SignalCondition(cond); SDL_UnlockMutex(lock); SDL_SignalSemaphore(sem); SDL_Event e = { 0 }; e.type = SDL_EVENT_USER; SDL_Delay(50); SDL_PushEvent(&e); return (int)(intptr_t)u; }
static void va(const char *fmt, ...) {
  va_list a; char t[64] = ""; char *p = NULL; wchar_t w[32];
  va_start(a, fmt); int n = SDL_vsnprintf(t, sizeof t, fmt, a); va_end(a); OUT("SDL_vsnprintf", "%d %s", n, t);
  va_start(a, fmt); n = SDL_vasprintf(&p, fmt, a); va_end(a); OUT("SDL_vasprintf", "%d %s", n, p); SDL_free(p);
  va_start(a, fmt); bool ok = SDL_SetErrorV(fmt, a); va_end(a); OUT("SDL_SetErrorV", "%d %s", ok, SDL_GetError());
  va_start(a, fmt); SDL_LogMessageV(SDL_LOG_CATEGORY_APPLICATION, SDL_LOG_PRIORITY_ERROR, fmt, a); va_end(a); OUT("SDL_LogMessageV", "v");
  SDL_IOStream *io = SDL_IOFromDynamicMem(); va_start(a, fmt); size_t z = SDL_IOvprintf(io, fmt, a); va_end(a); OUT("SDL_IOvprintf", "%zu", z); SDL_CloseIO(io);
  va_start(a, fmt); n = SDL_vswprintf(w, 32, L"%d-%ls", a); va_end(a); OUT("SDL_vswprintf", "%d", n);
}
static void scan(const char *s, const char *fmt, ...) { va_list a; va_start(a, fmt); int n = SDL_vsscanf(s, fmt, a); va_end(a); OUT("SDL_vsscanf", "%d", n); }
static bool keep(void *u, SDL_Event *e) { return e->type != SDL_EVENT_USER + 1; }
static int ran(int argc, char **argv) { OUT("SDL_RunApp", "%d", argc); return 7; }
int main(int argc, char **argv) {
  if (!SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO)) { OUT("init", "failed %s", SDL_GetError()); return 1; }
  va("%d and %s", 42, "so"); { int x, y; scan("12 34", "%d %d", &x, &y); }
  sem = SDL_CreateSemaphore(0); lock = SDL_CreateMutex(); cond = SDL_CreateCondition();
  OUT("SDL_WaitSemaphoreTimeout", "%d", SDL_WaitSemaphoreTimeout(sem, 20));
  SDL_Thread *t = SDL_CreateThread(worker, "one", (void *)5); OUT("SDL_CreateThread", "%d %s", t != NULL, SDL_GetThreadName(t));
  SDL_LockMutex(lock); while (!ready) SDL_WaitCondition(cond, lock); OUT("SDL_WaitCondition", "%d", ready); OUT("SDL_WaitConditionTimeout", "%d", SDL_WaitConditionTimeout(cond, lock, 20)); SDL_UnlockMutex(lock);
  OUT("SDL_WaitSemaphoreTimeout-signalled", "%d", SDL_WaitSemaphoreTimeout(sem, 2000));
  { SDL_Event e; bool got = false; for (int i = 0; i < 100 && SDL_WaitEventTimeout(&e, 100); i++) if (e.type == SDL_EVENT_USER) { got = true; break; } OUT("SDL_WaitEventTimeout", "%d", got); }
  int status = 0; SDL_WaitThread(t, &status); OUT("SDL_WaitThread", "%d", status);
  { SDL_PropertiesID p = SDL_CreateProperties(); SDL_SetPointerProperty(p, SDL_PROP_THREAD_CREATE_ENTRY_FUNCTION_POINTER, (void *)worker); SDL_SetStringProperty(p, SDL_PROP_THREAD_CREATE_NAME_STRING, "two");
    SDL_SetPointerProperty(p, SDL_PROP_THREAD_CREATE_USERDATA_POINTER, (void *)9); SDL_SetNumberProperty(p, SDL_PROP_THREAD_CREATE_STACKSIZE_NUMBER, 1 << 20); ready = 0;
    t = SDL_CreateThreadWithProperties(p); OUT("SDL_CreateThreadWithProperties", "%d %s", t != NULL, t ? "" : SDL_GetError()); status = 0; SDL_WaitThread(t, &status); OUT("thread-two", "%d", status); SDL_DestroyProperties(p); }
  { SDL_Event e; SDL_FlushEvents(0, 0xffffffff); e.type = SDL_EVENT_USER + 1; SDL_PushEvent(&e); e.type = SDL_EVENT_USER + 2; SDL_PushEvent(&e);
    SDL_FilterEvents(keep, NULL); OUT("SDL_FilterEvents", "%d %d", SDL_HasEvent(SDL_EVENT_USER + 1), SDL_HasEvent(SDL_EVENT_USER + 2)); OUT("SDL_WaitEvent", "%d", SDL_WaitEvent(&e)); }
  SDL_hid_init(); { struct SDL_hid_device_info *d = SDL_hid_enumerate(0, 0); OUT("SDL_hid_enumerate", "%d", d != NULL); SDL_hid_free_enumeration(d); OUT("SDL_hid_free_enumeration", "v"); } SDL_hid_exit();
  { SDL_SharedObject *so = SDL_LoadObject("libm.so.6"); OUT("SDL_LoadObject", "%d", so != NULL); SDL_FunctionPointer f = so ? SDL_LoadFunction(so, "cos") : NULL; OUT("SDL_LoadFunction", "%d", f != NULL); if (so) SDL_UnloadObject(so); }
  { const SDL_MessageBoxButtonData b = { 0, 1, "Fine" }; const SDL_MessageBoxData d = { SDL_MESSAGEBOX_ERROR, NULL, "title", "words of the box", 1, &b, NULL }; int hit = -2; bool ok = SDL_ShowMessageBox(&d, &hit); OUT("SDL_ShowMessageBox", "%d %d %s", ok, hit, ok ? "" : SDL_GetError()); }
  { SDL_AsyncIOQueue *q = SDL_CreateAsyncIOQueue(); SDL_AsyncIO *io = SDL_AsyncIOFromFile("aio.bin", "w+"); OUT("SDL_AsyncIOFromFile", "%d %s", io != NULL, io ? "" : SDL_GetError());
    if (io) { static char out[8] = "abcdefg", in[8]; SDL_AsyncIOOutcome o;
      OUT("SDL_WriteAsyncIO", "%d", SDL_WriteAsyncIO(io, out, 0, 8, q, NULL)); if (SDL_WaitAsyncIOResult(q, &o, 2000)) OUT("written", "%d %d", (int)o.result, (int)o.bytes_transferred);
      OUT("SDL_GetAsyncIOSize", "%d", (int)SDL_GetAsyncIOSize(io));
      OUT("SDL_ReadAsyncIO", "%d", SDL_ReadAsyncIO(io, in, 2, 6, q, NULL)); if (SDL_WaitAsyncIOResult(q, &o, 2000)) OUT("read", "%d %s", (int)o.bytes_transferred, in);
      OUT("SDL_CloseAsyncIO", "%d", SDL_CloseAsyncIO(io, true, q, NULL)); if (SDL_WaitAsyncIOResult(q, &o, 2000)) OUT("closed", "%d", (int)o.result); }
    SDL_DestroyAsyncIOQueue(q); }
  { SDL_AudioSpec s = { SDL_AUDIO_S16, 2, 8000 }; SDL_AudioStream *a = SDL_CreateAudioStream(&s, &s); int map[2] = { 1, 0 }, n = 0;
    SDL_SetAudioStreamInputChannelMap(a, map, 2); SDL_SetAudioStreamOutputChannelMap(a, map, 2); int *m = SDL_GetAudioStreamInputChannelMap(a, &n); OUT("SDL_GetAudioStreamInputChannelMap", "%d %d", n, m ? m[0] : -1); SDL_free(m);
    m = SDL_GetAudioStreamOutputChannelMap(a, &n); OUT("SDL_GetAudioStreamOutputChannelMap", "%d %d", n, m ? m[0] : -1); SDL_free(m); SDL_DestroyAudioStream(a); }
  { const char *args[] = { "no-such-program", NULL }; SDL_Process *p = SDL_CreateProcess(args, false); OUT("SDL_CreateProcess", "%d", p != NULL); if (p) { int code = 0; bool done = SDL_WaitProcess(p, true, &code); OUT("SDL_WaitProcess", "%d %d", done, code); SDL_DestroyProcess(p); } }
  { SDL_Surface *a = SDL_CreateSurface(2, 2, SDL_PIXELFORMAT_XRGB8888), *b = SDL_CreateSurface(4, 4, SDL_PIXELFORMAT_XRGB8888); SDL_FillSurfaceRect(a, NULL, 0x123456); SDL_Rect from = { 0, 0, 2, 2 }, to = { 0, 0, 4, 4 };
    OUT("SDL_BlitSurfaceUncheckedScaled", "%d %06x", SDL_BlitSurfaceUncheckedScaled(a, &from, b, &to, SDL_SCALEMODE_NEAREST), ((Uint32 *)b->pixels)[15] & 0xffffff); SDL_DestroySurface(a); SDL_DestroySurface(b); }
  { SDL_Tray *tray = SDL_CreateTray(NULL, "tip"); OUT("SDL_CreateTray", "%d", tray != NULL); if (tray) { SDL_TrayMenu *m = SDL_CreateTrayMenu(tray); SDL_TrayEntry *e = SDL_InsertTrayEntryAt(m, -1, "one", SDL_TRAYENTRY_CHECKBOX); OUT("SDL_InsertTrayEntryAt", "%d", e != NULL);
      SDL_SetTrayEntryLabel(e, "two"); OUT("SDL_GetTrayEntryLabel", "%s", SDL_GetTrayEntryLabel(e)); SDL_SetTrayEntryEnabled(e, false); OUT("SDL_GetTrayEntryEnabled", "%d", SDL_GetTrayEntryEnabled(e)); SDL_RemoveTrayEntry(e); SDL_DestroyTray(tray); } }
  SDL_SetMainReady(); OUT("SDL_SetMainReady", "v"); { static char *a[] = { "x", NULL }; int r = SDL_RunApp(1, a, ran, NULL); OUT("SDL_RunApp-result", "%d", r); }
  OUT("done", "1"); SDL_Quit(); return 0;
}
