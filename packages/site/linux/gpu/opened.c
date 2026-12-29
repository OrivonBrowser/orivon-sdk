/* A program's own loader (GLFW, glad, SDL, volk) opens libGL.so.1 and its neighbours by name and asks for functions:
 * it is answered with what is linked into the program. This dlopen, dlsym and dlclose stand before the C library's,
 * so they need no link flag; a program that defines its own keeps its own.
 * Built into libEGL, and with ORIVON_DESKTOP_GL into libGL, each naming its own functions (opened-names.h). */
#include <dlfcn.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <wasi/api_wasix.h>
#include "opened-names.h"

void __dl_seterr(const char *format, ...);
void *__orivon_dlsym_next(void *handle, const char *name);

typedef void (*proc)(void);
struct symbol { const char *name; proc at; };
struct library { const char *stem; const struct symbol *symbols; proc (*lookup)(const char *); };

#define DECLARE(name) extern void name();
#define ENTRY(name) { #name, (proc)name },
OPENED_EGL(DECLARE) OPENED_WL_CLIENT(DECLARE) OPENED_WL_CURSOR(DECLARE) OPENED_WL_EGL(DECLARE) OPENED_XKB(DECLARE)
static const struct symbol egl[] = { OPENED_EGL(ENTRY) { 0, 0 } };
static const struct symbol client[] = { OPENED_WL_CLIENT(ENTRY) { 0, 0 } };
static const struct symbol cursor[] = { OPENED_WL_CURSOR(ENTRY) { 0, 0 } };
static const struct symbol window[] = { OPENED_WL_EGL(ENTRY) { 0, 0 } };
static const struct symbol keys[] = { OPENED_XKB(ENTRY) { 0, 0 } };

#ifdef ORIVON_DESKTOP_GL
void (*orivon_libgl_proc(const char *name))(void);
/* glad and GLEW ask libGL for glXGetProcAddressARB before anything else. */
static proc glx_proc(const unsigned char *name) { return orivon_libgl_proc((const char *)name); }
static proc gl(const char *name) {
  if (!strcmp(name, "glXGetProcAddress") || !strcmp(name, "glXGetProcAddressARB")) return (proc)glx_proc;
  return strncmp(name, "gl", 2) ? NULL : orivon_libgl_proc(name);
}
#define GL_SYMBOLS NULL, gl
static const struct library libraries[] = {
  { "libGL", GL_SYMBOLS }, { "libOpenGL", GL_SYMBOLS }, { "libGLX", GL_SYMBOLS }, { "libGLESv2", GL_SYMBOLS },
#else
OPENED_GLES(DECLARE)
static const struct symbol es[] = { OPENED_GLES(ENTRY) { 0, 0 } };
static const struct library libraries[] = {
  { "libGLESv2", es, NULL },
#endif
  { "libEGL", egl, NULL }, { "libwayland-client", client, NULL }, { "libwayland-cursor", cursor, NULL },
  { "libwayland-egl", window, NULL }, { "libxkbcommon", keys, NULL },
};
#define COUNT (sizeof libraries / sizeof *libraries)

/* libEGL.so, libEGL.so.1 and /usr/lib/libEGL.so.1.1.0 name libEGL; libEGL_mesa.so does not. */
static const struct library *named(const char *path) {
  const char *slash = strrchr(path, '/'), *base = slash ? slash + 1 : path;
  for (size_t i = 0; i < COUNT; i++) {
    size_t n = strlen(libraries[i].stem);
    if (!strncmp(base, libraries[i].stem, n) && !strncmp(base + n, ".so", 3) && (base[n + 3] == 0 || base[n + 3] == '.'))
      return &libraries[i];
  }
  return NULL;
}
static int ours(const void *handle) {
  return (uintptr_t)handle >= (uintptr_t)libraries && (uintptr_t)handle < (uintptr_t)(libraries + COUNT);
}
static proc find(const struct library *library, const char *name) {
  if (library->lookup) return library->lookup(name);
  for (const struct symbol *s = library->symbols; s->name; s++)
    if (!strcmp(s->name, name)) return s->at;
  return NULL;
}

/* Any other name, the program itself (NULL) and what was opened so go to the host, as the C library's own do. */
static void failed(const char *said, int error) {
  if (said[0]) __dl_seterr("%s", said);
  else __dl_seterr("dlopen failed with error %s", strerror(error));
}

void *dlopen(const char *path, int mode) {
  const struct library *library = path ? named(path) : NULL;
  if (library) return (void *)library;
  __wasi_dl_handle_t handle = 0;
  char said[256] = { 0 };
  int error = __wasi_dlopen(path, mode, (uint8_t *)said, sizeof said, getenv("LD_LIBRARY_PATH"), &handle);
  if (!error) return (void *)(uintptr_t)handle;
  failed(said, error);
  return NULL;
}

void *dlsym(void *restrict handle, const char *restrict name) {
  proc found = NULL;
  if (ours(handle)) found = find(handle, name);
  /* RTLD_DEFAULT: every library of a program on Linux is searched. */
  else if (handle == RTLD_DEFAULT)
    for (size_t i = 0; i < COUNT && !found; i++) found = find(&libraries[i], name);
  if (found) return (void *)found;
  if (ours(handle)) {
    __dl_seterr("undefined symbol: %s", name);
    return NULL;
  }
  if ((uintptr_t)handle > 65536) return __orivon_dlsym_next(handle, name);
  __wasi_size_t address = 0;
  char said[256] = { 0 };
  int error = __wasi_dlsym((__wasi_dl_handle_t)(uintptr_t)handle, name, (uint8_t *)said, sizeof said, &address);
  if (!error) return (void *)(uintptr_t)address;
  failed(said, error);
  return NULL;
}

int dlclose(void *handle) {
  if (ours(handle)) return 0;
  int error = __wasi_dl_invalid_handle((__wasi_dl_handle_t)(uintptr_t)handle);
  if (!error) return 0;
  failed("", error);
  return 1;
}
