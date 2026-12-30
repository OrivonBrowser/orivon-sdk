/* SDL 3 window, event, clipboard and keyboard behaviour: one line a check, "CHK <id> <value>", judged beside Linux. */
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <stdio.h>
#define OUT(id, ...) do { printf("CHK %s ", id); printf(__VA_ARGS__); printf("\n"); fflush(stdout); } while (0)
static SDL_Window *w;
static SDL_Renderer *r;
static int seen[0x3000];
static void paint(Uint8 R, Uint8 G, Uint8 B) { if (r) { SDL_SetRenderDrawColor(r, R, G, B, 255); SDL_RenderClear(r); SDL_RenderPresent(r); } }
static void pump(int ms) {
  Uint64 end = SDL_GetTicks() + (Uint64)ms; SDL_Event e;
  do { while (SDL_PollEvent(&e)) if (e.type < 0x3000) seen[e.type]++; paint(20, 80, 140); SDL_Delay(16); } while (SDL_GetTicks() < end);
}
static void size(const char *id) {
  int a, b, pw, ph; SDL_GetWindowSize(w, &a, &b); SDL_GetWindowSizeInPixels(w, &pw, &ph);
  SDL_WindowFlags f = SDL_GetWindowFlags(w);
  OUT(id, "size=%dx%d pixels=%dx%d full=%d max=%d min=%d", a, b, pw, ph, !!(f & SDL_WINDOW_FULLSCREEN), !!(f & SDL_WINDOW_MAXIMIZED), !!(f & SDL_WINDOW_MINIMIZED));
}
static void said(const char *id, bool ok) { OUT(id, "%s %s", ok ? "true" : "false", ok ? "" : SDL_GetError()); SDL_ClearError(); }
int main(int argc, char **argv) {
  if (!SDL_Init(SDL_INIT_VIDEO | SDL_INIT_EVENTS)) { OUT("init", "failed %s", SDL_GetError()); return 1; }
  OUT("driver", "%s", SDL_GetCurrentVideoDriver());
  w = SDL_CreateWindow("probe", 320, 240, SDL_WINDOW_RESIZABLE);
  r = SDL_CreateRenderer(w, NULL);
  OUT("renderer", "%s", r ? SDL_GetRendererName(r) : SDL_GetError());
  pump(400); size("create");
  said("set-size", SDL_SetWindowSize(w, 400, 300)); pump(200); size("after-size");
  said("set-min", SDL_SetWindowMinimumSize(w, 200, 150)); said("set-max", SDL_SetWindowMaximumSize(w, 500, 400));
  SDL_SetWindowSize(w, 50, 50); pump(200); size("below-min");
  SDL_SetWindowSize(w, 900, 700); pump(200); size("above-max");
  said("min-over-max", SDL_SetWindowMinimumSize(w, 800, 600));
  said("negative-min", SDL_SetWindowMinimumSize(w, -1, -1));
  said("zero-size", SDL_SetWindowSize(w, 0, 0));
  SDL_SetWindowMinimumSize(w, 0, 0); SDL_SetWindowMaximumSize(w, 0, 0); SDL_SetWindowSize(w, 320, 240); pump(200);
  said("aspect", SDL_SetWindowAspectRatio(w, 2.0f, 2.0f)); SDL_SetWindowSize(w, 400, 100); pump(200); size("aspect-size"); SDL_SetWindowAspectRatio(w, 0, 0); SDL_SetWindowSize(w, 320, 240); pump(100);
  said("opacity", SDL_SetWindowOpacity(w, 0.5f)); OUT("opacity-get", "%.2f", SDL_GetWindowOpacity(w)); SDL_SetWindowOpacity(w, 1.0f);
  said("borderless", SDL_SetWindowBordered(w, false)); pump(100); OUT("borderless-flag", "%d", !!(SDL_GetWindowFlags(w) & SDL_WINDOW_BORDERLESS)); SDL_SetWindowBordered(w, true);
  said("not-resizable", SDL_SetWindowResizable(w, false)); OUT("resizable-flag", "%d", !!(SDL_GetWindowFlags(w) & SDL_WINDOW_RESIZABLE)); SDL_SetWindowResizable(w, true);
  said("on-top", SDL_SetWindowAlwaysOnTop(w, true));
  said("title", SDL_SetWindowTitle(w, "h\xc3\xa9llo title")); OUT("title-get", "%s", SDL_GetWindowTitle(w));
  SDL_Surface *icon = SDL_CreateSurface(32, 32, SDL_PIXELFORMAT_RGBA32); SDL_FillSurfaceRect(icon, NULL, 0xff0000ff);
  said("icon", SDL_SetWindowIcon(w, icon)); SDL_DestroySurface(icon);
  said("flash", SDL_FlashWindow(w, SDL_FLASH_UNTIL_FOCUSED)); said("flash-cancel", SDL_FlashWindow(w, SDL_FLASH_CANCEL));
  said("fullscreen", SDL_SetWindowFullscreen(w, true)); SDL_SyncWindow(w); pump(500); size("fullscreen-size");
  said("fullscreen-twice", SDL_SetWindowFullscreen(w, true)); pump(100);
  said("unfullscreen", SDL_SetWindowFullscreen(w, false)); SDL_SyncWindow(w); pump(500); size("unfullscreen-size");
  said("maximize", SDL_MaximizeWindow(w)); SDL_SyncWindow(w); pump(500); size("maximized");
  said("restore", SDL_RestoreWindow(w)); SDL_SyncWindow(w); pump(500); size("restored");
  said("minimize", SDL_MinimizeWindow(w)); pump(300); size("minimized"); said("restore-min", SDL_RestoreWindow(w)); pump(300); size("after-minimize");
  said("hide", SDL_HideWindow(w)); pump(200); OUT("hidden-flag", "%d", !!(SDL_GetWindowFlags(w) & SDL_WINDOW_HIDDEN));
  said("show", SDL_ShowWindow(w)); said("raise", SDL_RaiseWindow(w)); pump(400); OUT("shown-flag", "%d", !!(SDL_GetWindowFlags(w) & SDL_WINDOW_HIDDEN));
  { int x = -5, y = -5; SDL_SetWindowPosition(w, 10, 10); SDL_GetWindowPosition(w, &x, &y); OUT("position", "%d,%d", x, y); }
  OUT("scale", "%.2f density=%.2f", SDL_GetWindowDisplayScale(w), SDL_GetWindowPixelDensity(w));
  { int n = 0; SDL_DisplayID *d = SDL_GetDisplays(&n); const SDL_DisplayMode *m = n ? SDL_GetCurrentDisplayMode(d[0]) : NULL; OUT("displays", "%d %s", n, m && m->w > 0 && m->h > 0 ? "with-mode" : "no-mode"); if (m) OUT("refresh", "%d", m->refresh_rate > 20); SDL_free(d); }
  /* shaped window */
  { SDL_Window *s = SDL_CreateWindow("shape", 100, 100, SDL_WINDOW_TRANSPARENT | SDL_WINDOW_BORDERLESS); SDL_Surface *m = SDL_CreateSurface(100, 100, SDL_PIXELFORMAT_RGBA32); SDL_FillSurfaceRect(m, NULL, 0xffffffff); said("shape", SDL_SetWindowShape(s, m)); said("shape-null", SDL_SetWindowShape(s, NULL)); SDL_DestroySurface(m); SDL_DestroyWindow(s); }
  /* popups, tooltip, modal child */
  { SDL_Window *p = SDL_CreatePopupWindow(w, 20, 20, 80, 60, SDL_WINDOW_POPUP_MENU); OUT("popup-menu", "%s", p ? "made" : SDL_GetError()); pump(300);
    if (p) { int a, b; SDL_GetWindowSize(p, &a, &b); OUT("popup-size", "%dx%d", a, b); SDL_DestroyWindow(p); }
    SDL_Window *t = SDL_CreatePopupWindow(w, 30, 30, 60, 20, SDL_WINDOW_TOOLTIP); OUT("tooltip", "%s", t ? "made" : SDL_GetError()); pump(200); if (t) SDL_DestroyWindow(t);
    SDL_Window *m = SDL_CreateWindow("modal", 120, 90, 0); said("parent", SDL_SetWindowParent(m, w)); said("modal", SDL_SetWindowModal(m, true)); pump(300); said("unmodal", SDL_SetWindowModal(m, false)); SDL_DestroyWindow(m); pump(200); }
  { SDL_Window *p = SDL_CreatePopupWindow(w, 0, 0, 40, 40, SDL_WINDOW_POPUP_MENU); SDL_DestroyWindow(w); w = NULL; r = NULL; OUT("destroy-parent-with-popup", "%s", "survived"); (void)p;
    w = SDL_CreateWindow("probe", 320, 240, SDL_WINDOW_RESIZABLE); r = SDL_CreateRenderer(w, NULL); pump(400); size("second-window"); }
  /* grabs, relative mode, warp, cursor */
  said("mouse-grab", SDL_SetWindowMouseGrab(w, true)); OUT("mouse-grab-get", "%d", SDL_GetWindowMouseGrab(w)); SDL_SetWindowMouseGrab(w, false);
  said("kbd-grab", SDL_SetWindowKeyboardGrab(w, true)); OUT("kbd-grab-get", "%d", SDL_GetWindowKeyboardGrab(w)); SDL_SetWindowKeyboardGrab(w, false);
  { SDL_Rect rc = { 10, 10, 50, 50 }; said("mouse-rect", SDL_SetWindowMouseRect(w, &rc)); SDL_SetWindowMouseRect(w, NULL); }
  said("relative-on", SDL_SetWindowRelativeMouseMode(w, true)); OUT("relative-get", "%d", SDL_GetWindowRelativeMouseMode(w)); pump(200); said("relative-off", SDL_SetWindowRelativeMouseMode(w, false));
  SDL_WarpMouseInWindow(w, 100, 100); pump(100);
  said("warp-global", SDL_WarpMouseGlobal(10, 10));
  { int bad = 0; for (int i = 0; i < SDL_SYSTEM_CURSOR_COUNT; i++) { SDL_Cursor *c = SDL_CreateSystemCursor((SDL_SystemCursor)i); if (!c || !SDL_SetCursor(c)) bad++; pump(20); SDL_DestroyCursor(c); } OUT("system-cursors", "bad=%d", bad); }
  { SDL_Surface *s = SDL_CreateSurface(16, 16, SDL_PIXELFORMAT_RGBA32); SDL_FillSurfaceRect(s, NULL, 0xff00ff00); SDL_Cursor *c = SDL_CreateColorCursor(s, 1, 1); said("color-cursor", c && SDL_SetCursor(c)); said("cursor-hide", SDL_HideCursor()); said("cursor-show", SDL_ShowCursor()); SDL_DestroyCursor(c); SDL_DestroySurface(s); }
  /* clipboard and primary selection, within the program */
  said("clip-set", SDL_SetClipboardText("clip \xe2\x9c\x93 text")); pump(200); { char *t = SDL_GetClipboardText(); OUT("clip-get", "%s has=%d", t, SDL_HasClipboardText()); SDL_free(t); }
  said("primary-set", SDL_SetPrimarySelectionText("primary text")); pump(200); { char *t = SDL_GetPrimarySelectionText(); OUT("primary-get", "%s", t); SDL_free(t); }
  { char *big = SDL_malloc(1 << 20); SDL_memset(big, 'a', (1 << 20) - 1); big[(1 << 20) - 1] = 0; said("clip-big", SDL_SetClipboardText(big)); pump(200); char *t = SDL_GetClipboardText(); OUT("clip-big-len", "%zu", SDL_strlen(t)); SDL_free(t); SDL_free(big); }
  said("clip-empty", SDL_SetClipboardText("")); OUT("clip-empty-has", "%d", SDL_HasClipboardText());
  /* text input */
  said("text-start", SDL_StartTextInput(w)); OUT("text-active", "%d", SDL_TextInputActive(w)); { SDL_Rect a = { 1, 1, 20, 20 }; said("text-area", SDL_SetTextInputArea(w, &a, 0)); } OUT("screen-keyboard", "%d", SDL_HasScreenKeyboardSupport()); said("text-stop", SDL_StopTextInput(w));
  /* key names */
  { static const SDL_Scancode k[] = { SDL_SCANCODE_A, SDL_SCANCODE_Z, SDL_SCANCODE_1, SDL_SCANCODE_RETURN, SDL_SCANCODE_ESCAPE, SDL_SCANCODE_F12, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_RALT, SDL_SCANCODE_KP_5, SDL_SCANCODE_GRAVE, SDL_SCANCODE_MINUS };
    for (int i = 0; i < (int)SDL_arraysize(k); i++) { char id[32]; SDL_snprintf(id, sizeof id, "key-%d", k[i]); OUT(id, "%s|%s", SDL_GetScancodeName(k[i]), SDL_GetKeyName(SDL_GetKeyFromScancode(k[i], SDL_KMOD_NONE, false))); } }
  { bool none = false; int n = 0; SDL_KeyboardID *ks = SDL_GetKeyboards(&n); OUT("keyboards", "%d", n > 0); SDL_free(ks); SDL_MouseID *ms = SDL_GetMice(&n); OUT("mice", "%d", n > 0); SDL_free(ms); (void)none; }
  OUT("events", "shown=%d resized=%d fs-enter=%d fs-leave=%d maximized=%d restored=%d exposed=%d", seen[SDL_EVENT_WINDOW_SHOWN] > 0, seen[SDL_EVENT_WINDOW_RESIZED] > 0, seen[SDL_EVENT_WINDOW_ENTER_FULLSCREEN] > 0, seen[SDL_EVENT_WINDOW_LEAVE_FULLSCREEN] > 0, seen[SDL_EVENT_WINDOW_MAXIMIZED] > 0, seen[SDL_EVENT_WINDOW_RESTORED] > 0, seen[SDL_EVENT_WINDOW_EXPOSED] > 0);
  paint(20, 80, 140); OUT("done", "1"); pump(1500); SDL_Quit(); OUT("quit", "1"); return 0;
}
