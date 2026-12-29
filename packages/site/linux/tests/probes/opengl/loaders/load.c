/* What a program's own loader does: opens libraries by name, asks for functions, calls them.
 * Linked with: pkg-config gl (desktop, -DDESKTOP) or egl glesv2. One line a check: ok <id>, or not ok <id> <seen>. */
#include <dlfcn.h>
#include <stdio.h>
#include <string.h>
#include <EGL/egl.h>

static void check(const char *id, int good, const char *seen) {
  if (good) printf("ok %s\n", id); else printf("not ok %s %s\n", id, seen ? seen : "-");
}

static const struct { const char *id, *library, *symbol; } asked[] = {
  { "egl.1", "libEGL.so.1", "eglGetDisplay" }, { "egl.0", "libEGL.so", "eglGetProcAddress" },
  { "egl.init", "libEGL.so.1", "eglInitialize" }, { "egl.query", "libEGL.so.1", "eglQueryString" },
  { "egl.platform", "libEGL.so.1", "eglGetPlatformDisplay" }, { "egl.swap", "libEGL.so.1", "eglSwapInterval" },
#ifdef DESKTOP
  { "gl.1", "libGL.so.1", "glClear" }, { "gl.0", "libGL.so", "glBegin" }, { "gl.glvnd", "libOpenGL.so.0", "glDrawArrays" },
  { "gl.glx", "libGL.so.1", "glXGetProcAddressARB" }, { "gl.glx2", "libGL.so.1", "glXGetProcAddress" },
  { "gl.shader", "libGL.so.1", "glCreateShader" },
#else
  { "gles.2", "libGLESv2.so.2", "glClear" }, { "gles.0", "libGLESv2.so", "glDrawArrays" },
  { "gles.3", "libGLESv2.so.2", "glDrawArraysInstanced" },
#endif
  { "wl.connect", "libwayland-client.so.0", "wl_display_connect" }, { "wl.marshal", "libwayland-client.so.0", "wl_proxy_marshal_flags" },
  { "wl.roundtrip", "libwayland-client.so", "wl_display_roundtrip" }, { "wl.listener", "libwayland-client.so.0", "wl_proxy_add_listener" },
  { "wl.queue", "libwayland-client.so.0", "wl_display_create_queue" },
  { "cursor.load", "libwayland-cursor.so.0", "wl_cursor_theme_load" }, { "cursor.get", "libwayland-cursor.so.0", "wl_cursor_theme_get_cursor" },
  { "cursor.buffer", "libwayland-cursor.so.0", "wl_cursor_image_get_buffer" }, { "cursor.destroy", "libwayland-cursor.so.0", "wl_cursor_theme_destroy" },
  { "wlegl.create", "libwayland-egl.so.1", "wl_egl_window_create" }, { "wlegl.resize", "libwayland-egl.so.1", "wl_egl_window_resize" },
  { "wlegl.destroy", "libwayland-egl.so.1", "wl_egl_window_destroy" },
  { "xkb.context", "libxkbcommon.so.0", "xkb_context_new" }, { "xkb.keymap", "libxkbcommon.so.0", "xkb_keymap_new_from_string" },
  { "xkb.state", "libxkbcommon.so.0", "xkb_state_new" }, { "xkb.compose", "libxkbcommon.so.0", "xkb_compose_table_new_from_locale" },
  { "xkb.mods", "libxkbcommon.so.0", "xkb_state_mod_index_is_active" },
  { "path.full", "/usr/lib/x86_64-linux-gnu/libEGL.so.1", "eglGetDisplay" },
};

int main(void) {
  for (size_t i = 0; i < sizeof asked / sizeof *asked; i++) {
    void *h = dlopen(asked[i].library, RTLD_LAZY | RTLD_LOCAL);
    void *f = h ? dlsym(h, asked[i].symbol) : NULL;
    check(asked[i].id, f != NULL, h ? dlerror() : "dlopen");
  }
  /* The function found is the function. */
  void *egl = dlopen("libEGL.so.1", RTLD_NOW | RTLD_GLOBAL);
  EGLDisplay (*get)(EGLNativeDisplayType) = egl ? (EGLDisplay (*)(EGLNativeDisplayType))dlsym(egl, "eglGetDisplay") : NULL;
  EGLBoolean (*init)(EGLDisplay, EGLint *, EGLint *) = egl ? (EGLBoolean (*)(EGLDisplay, EGLint *, EGLint *))dlsym(egl, "eglInitialize") : NULL;
  EGLint major = 0, minor = 0;
  check("call.egl", get && init && init(get(EGL_DEFAULT_DISPLAY), &major, &minor) && major == 1, "no 1.x display");
  void *(*connect_)(const char *);
  void *wl = dlopen("libwayland-client.so.0", RTLD_NOW);
  connect_ = wl ? (void *(*)(const char *))dlsym(wl, "wl_display_connect") : NULL;
  check("call.wayland", connect_ && connect_(NULL) != NULL, "wl_display_connect failed");
  void *xkb = dlopen("libxkbcommon.so.0", RTLD_NOW);
  void *(*context)(int) = xkb ? (void *(*)(int))dlsym(xkb, "xkb_context_new") : NULL;
  check("call.xkb", context && context(0) != NULL, "no context");

  dlerror();
  void *no = dlopen("libnothing.so.1", RTLD_NOW);
  const char *why = dlerror();
  check("none.open", !no && why, no ? "opened" : "no dlerror");
  check("none.cleared", dlerror() == NULL, "dlerror twice says something");
  check("none.close_name", !dlopen("libEGL_mesa_nothing.so", RTLD_NOW), "opened");
  void *f = egl ? dlsym(egl, "eglNothingAtAll") : NULL;
  why = dlerror();
  check("sym.unknown", !f && why, f ? "found" : "no dlerror");
  check("sym.other_library", egl && !dlsym(egl, "wl_display_connect"), "found a Wayland function in libEGL");
  check("noload", dlopen("libEGL.so.1", RTLD_NOW | RTLD_NOLOAD) != NULL, "NULL");
  check("twice", dlopen("libEGL.so.1", RTLD_NOW) == egl, "another handle");
  check("close", egl && dlclose(egl) == 0 && dlclose(egl) == 0, "not 0");
  check("after_close", egl && dlsym(egl, "eglGetDisplay") != NULL, "gone after dlclose with another open");
  check("default", dlsym(RTLD_DEFAULT, "eglGetDisplay") != NULL, "NULL");
  /* The program itself, as without this dlopen: GTK asks for it (g_module_open (NULL)). */
  void *self = dlopen(NULL, RTLD_NOW);
  check("self.open", self != NULL, "NULL");
  check("self.close", self && dlclose(self) == 0, "not 0");
  dlerror();
  return 0;
}
