/* SDL 3 renderers, Vulkan and the GPU API: which there are, and what each draws, read back by pixel. */
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <SDL3/SDL_vulkan.h>
#include <stdio.h>
#define OUT(id, ...) do { printf("CHK %s ", id); printf(__VA_ARGS__); printf("\n"); fflush(stdout); } while (0)
static void draw(SDL_Renderer *r, const char *name) {
  char id[64]; SDL_snprintf(id, sizeof id, "draw-%s", name);
  SDL_SetRenderDrawColor(r, 10, 200, 30, 255); SDL_RenderClear(r);
  SDL_SetRenderDrawColor(r, 250, 0, 0, 255); SDL_FRect f = { 10, 10, 20, 20 }; SDL_RenderFillRect(r, &f);
  SDL_Texture *t = SDL_CreateTexture(r, SDL_PIXELFORMAT_RGBA32, SDL_TEXTUREACCESS_STATIC, 2, 2);
  Uint32 px[4] = { 0xffff0000, 0xffff0000, 0xffff0000, 0xffff0000 }; SDL_UpdateTexture(t, NULL, px, 8);
  SDL_FRect d = { 40, 10, 20, 20 }; SDL_RenderTexture(r, t, NULL, &d); SDL_DestroyTexture(t);
  SDL_Surface *s = SDL_RenderReadPixels(r, NULL); if (!s) { OUT(id, "noread %s", SDL_GetError()); return; }
  Uint8 a[4], b[4], c[4]; SDL_ReadSurfacePixel(s, 2, 2, &a[0], &a[1], &a[2], &a[3]); SDL_ReadSurfacePixel(s, 15, 15, &b[0], &b[1], &b[2], &b[3]); SDL_ReadSurfacePixel(s, 45, 15, &c[0], &c[1], &c[2], &c[3]);
  SDL_DestroySurface(s); OUT(id, "%d,%d,%d %d,%d,%d %d,%d,%d", a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  SDL_RenderPresent(r);
}
int main(int argc, char **argv) {
  if (!SDL_Init(SDL_INIT_VIDEO)) { OUT("init", "failed %s", SDL_GetError()); return 1; }
  int n = SDL_GetNumRenderDrivers(); char all[256] = ""; for (int i = 0; i < n; i++) { SDL_strlcat(all, SDL_GetRenderDriver(i), sizeof all); SDL_strlcat(all, " ", sizeof all); }
  OUT("render-drivers", "%s", all);
  { int v = SDL_GetNumVideoDrivers(); char s[128] = ""; for (int i = 0; i < v; i++) { SDL_strlcat(s, SDL_GetVideoDriver(i), sizeof s); SDL_strlcat(s, " ", sizeof s); } OUT("video-drivers", "%s", s); }
  /* "vulkan" last among the renderers: a driver that fails a draw ends the connection for all that follows. */
  static const char *const names[] = { "software", "opengl", "opengles2", "opengles", "gpu", "nosuch", "vulkan" };
  for (int i = 0; i < (int)SDL_arraysize(names); i++) {
    SDL_Window *w = SDL_CreateWindow(names[i], 100, 80, 0); SDL_Renderer *r = SDL_CreateRenderer(w, names[i]); char id[64]; SDL_snprintf(id, sizeof id, "renderer-%s", names[i]);
    if (r) { OUT(id, "made %s", SDL_GetRendererName(r)); draw(r, names[i]); draw(r, names[i]); SDL_DestroyRenderer(r); } else { OUT(id, "none %s", SDL_GetError()); }
    SDL_DestroyWindow(w); SDL_Delay(50);
  }
  { bool ok = SDL_Vulkan_LoadLibrary(NULL); OUT("vulkan-load", "%s", ok ? "ok" : SDL_GetError()); if (ok) SDL_Vulkan_UnloadLibrary(); }
  { SDL_Window *w = SDL_CreateWindow("vk", 100, 80, SDL_WINDOW_VULKAN); OUT("vulkan-window", "%s", w ? "made" : SDL_GetError()); if (w) SDL_DestroyWindow(w); }
  { SDL_GPUDevice *d = SDL_CreateGPUDevice(SDL_GPU_SHADERFORMAT_SPIRV, false, NULL); OUT("gpu-device", "%s", d ? SDL_GetGPUDeviceDriver(d) : SDL_GetError()); if (d) SDL_DestroyGPUDevice(d); }
  /* OpenGL contexts: ES 2 and 3, and a desktop one, which this build of SDL may not have. */
  static const int want[][3] = { { SDL_GL_CONTEXT_PROFILE_ES, 2, 0 }, { SDL_GL_CONTEXT_PROFILE_ES, 3, 0 }, { SDL_GL_CONTEXT_PROFILE_CORE, 3, 3 }, { 0, 2, 1 } };
  for (int i = 0; i < 4; i++) {
    SDL_GL_ResetAttributes(); SDL_GL_SetAttribute(SDL_GL_CONTEXT_PROFILE_MASK, want[i][0]); SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION, want[i][1]); SDL_GL_SetAttribute(SDL_GL_CONTEXT_MINOR_VERSION, want[i][2]);
    SDL_Window *w = SDL_CreateWindow("gl", 100, 80, SDL_WINDOW_OPENGL); SDL_GLContext c = w ? SDL_GL_CreateContext(w) : NULL; char id[32]; SDL_snprintf(id, sizeof id, "gl-%d-%d%d", want[i][0], want[i][1], want[i][2]);
    if (c) { const unsigned char *(*gs)(unsigned) = (const unsigned char *(*)(unsigned))SDL_GL_GetProcAddress("glGetString"); OUT(id, "made %s", gs ? (const char *)gs(0x1F02) : "noproc"); SDL_GL_DestroyContext(c); } else OUT(id, "none %s", SDL_GetError());
    if (w) SDL_DestroyWindow(w);
  }
  OUT("done", "1"); SDL_Quit(); OUT("quit", "1"); return 0;
}
