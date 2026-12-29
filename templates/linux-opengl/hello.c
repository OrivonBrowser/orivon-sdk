/* A triangle drawn with OpenGL ES 2 through EGL on a Wayland window. It turns with the pointer and is drawn only when
   something changed; Escape or the close button ends it. The same source builds for Linux and for the web. */
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include <linux/input-event-codes.h>
#include <wayland-client.h>
#include <wayland-egl.h>
#include <EGL/egl.h>
#include <GLES2/gl2.h>
#include "xdg-shell-client-protocol.h"

static struct wl_compositor *compositor;
static struct wl_seat *seat;
static struct xdg_wm_base *wm;
static struct wl_egl_window *egl_window;
static EGLDisplay egl;
static EGLSurface egl_surface;
static GLint angle_uniform;
static int width = 640, height = 480, running = 1, dirty;
static float angle;

static void draw(void)
{
  glViewport(0, 0, width, height);
  glClearColor(0.12f, 0.12f, 0.18f, 1);
  glClear(GL_COLOR_BUFFER_BIT);
  glUniform1f(angle_uniform, angle);
  glDrawArrays(GL_TRIANGLES, 0, 3);
  eglSwapBuffers(egl, egl_surface);
  dirty = 0;
}

static GLuint shader(GLenum type, const char *source)
{
  GLuint id = glCreateShader(type);
  glShaderSource(id, 1, &source, NULL);
  glCompileShader(id);
  return id;
}

static void scene(void)
{
  static const GLfloat corners[] = { 0, 0.7f, 1, 0.6f, 0.2f, -0.6f, -0.4f, 0.9f, 0.7f, 0.2f, 0.6f, -0.4f, 0.3f, 0.6f, 1 };
  GLuint program = glCreateProgram();
  glAttachShader(program, shader(GL_VERTEX_SHADER,
    "attribute vec2 at; attribute vec3 rgb; uniform float angle; varying vec3 colour;"
    "void main() { float c = cos(angle), s = sin(angle); gl_Position = vec4(mat2(c, s, -s, c) * at, 0, 1); colour = rgb; }"));
  glAttachShader(program, shader(GL_FRAGMENT_SHADER, "precision mediump float; varying vec3 colour; void main() { gl_FragColor = vec4(colour, 1); }"));
  glBindAttribLocation(program, 0, "at");
  glBindAttribLocation(program, 1, "rgb");
  glLinkProgram(program);
  GLint linked;
  glGetProgramiv(program, GL_LINK_STATUS, &linked);
  if (!linked) { fprintf(stderr, "the shaders did not link\n"); running = 0; return; }
  glUseProgram(program);
  angle_uniform = glGetUniformLocation(program, "angle");
  GLuint buffer;
  glGenBuffers(1, &buffer);
  glBindBuffer(GL_ARRAY_BUFFER, buffer);
  glBufferData(GL_ARRAY_BUFFER, sizeof corners, corners, GL_STATIC_DRAW);
  glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 5 * sizeof(GLfloat), 0);
  glVertexAttribPointer(1, 3, GL_FLOAT, GL_FALSE, 5 * sizeof(GLfloat), (void *)(2 * sizeof(GLfloat)));
  glEnableVertexAttribArray(0);
  glEnableVertexAttribArray(1);
}

static void enter(void *d, struct wl_pointer *p, uint32_t serial, struct wl_surface *s, wl_fixed_t x, wl_fixed_t y) {}
static void leave(void *d, struct wl_pointer *p, uint32_t serial, struct wl_surface *s) {}
static void motion(void *d, struct wl_pointer *p, uint32_t time, wl_fixed_t x, wl_fixed_t y)
{
  angle = (float)wl_fixed_to_double(x) / width * 6.28f;
  dirty = 1;
}
static void button(void *d, struct wl_pointer *p, uint32_t serial, uint32_t time, uint32_t b, uint32_t state) {}
static void axis(void *d, struct wl_pointer *p, uint32_t time, uint32_t a, wl_fixed_t value) {}
static void frame(void *d, struct wl_pointer *p) {}
static void source(void *d, struct wl_pointer *p, uint32_t s) {}
static void stop(void *d, struct wl_pointer *p, uint32_t time, uint32_t a) {}
static void discrete(void *d, struct wl_pointer *p, uint32_t a, int32_t steps) {}
static const struct wl_pointer_listener pointer_listener = { enter, leave, motion, button, axis, frame, source, stop, discrete };

static void keymap(void *d, struct wl_keyboard *k, uint32_t format, int32_t fd, uint32_t size) { close(fd); }
static void focus(void *d, struct wl_keyboard *k, uint32_t serial, struct wl_surface *s, struct wl_array *keys) {}
static void unfocus(void *d, struct wl_keyboard *k, uint32_t serial, struct wl_surface *s) {}
static void key(void *d, struct wl_keyboard *k, uint32_t serial, uint32_t time, uint32_t code, uint32_t state)
{
  if (state == WL_KEYBOARD_KEY_STATE_PRESSED && code == KEY_ESC) running = 0;
}
static void modifiers(void *d, struct wl_keyboard *k, uint32_t serial, uint32_t a, uint32_t b, uint32_t c, uint32_t group) {}
static void repeat(void *d, struct wl_keyboard *k, int32_t rate, int32_t delay) {}
static const struct wl_keyboard_listener keyboard_listener = { keymap, focus, unfocus, key, modifiers, repeat };

static void capabilities(void *d, struct wl_seat *s, uint32_t has)
{
  static int pointer, keyboard;
  if (!pointer && (has & WL_SEAT_CAPABILITY_POINTER)) { pointer = 1; wl_pointer_add_listener(wl_seat_get_pointer(s), &pointer_listener, NULL); }
  if (!keyboard && (has & WL_SEAT_CAPABILITY_KEYBOARD)) { keyboard = 1; wl_keyboard_add_listener(wl_seat_get_keyboard(s), &keyboard_listener, NULL); }
}
static void seat_name(void *d, struct wl_seat *s, const char *name) {}
static const struct wl_seat_listener seat_listener = { capabilities, seat_name };

static void ping(void *d, struct xdg_wm_base *base, uint32_t serial) { xdg_wm_base_pong(base, serial); }
static const struct xdg_wm_base_listener wm_listener = { ping };
static void configure(void *d, struct xdg_surface *s, uint32_t serial)
{
  xdg_surface_ack_configure(s, serial);
  wl_egl_window_resize(egl_window, width, height, 0, 0);
  dirty = 1;
}
static const struct xdg_surface_listener surface_listener = { configure };
static void top_configure(void *d, struct xdg_toplevel *t, int32_t w, int32_t h, struct wl_array *states)
{
  if (w > 0 && h > 0) { width = w; height = h; }
}
static void top_close(void *d, struct xdg_toplevel *t) { running = 0; }
static const struct xdg_toplevel_listener top_listener = { top_configure, top_close };

static void global(void *d, struct wl_registry *registry, uint32_t name, const char *interface, uint32_t version)
{
  if (!strcmp(interface, wl_compositor_interface.name)) compositor = wl_registry_bind(registry, name, &wl_compositor_interface, 4);
  else if (!strcmp(interface, wl_seat_interface.name)) seat = wl_registry_bind(registry, name, &wl_seat_interface, version < 5 ? version : 5);
  else if (!strcmp(interface, xdg_wm_base_interface.name)) wm = wl_registry_bind(registry, name, &xdg_wm_base_interface, 1);
}
static void global_remove(void *d, struct wl_registry *registry, uint32_t name) {}
static const struct wl_registry_listener registry_listener = { global, global_remove };

int main(void)
{
  struct wl_display *display = wl_display_connect(NULL);
  if (!display) { fprintf(stderr, "no Wayland display\n"); return 1; }
  wl_registry_add_listener(wl_display_get_registry(display), &registry_listener, NULL);
  wl_display_roundtrip(display);
  if (!compositor || !wm) { fprintf(stderr, "the display lacks a global\n"); return 1; }
  xdg_wm_base_add_listener(wm, &wm_listener, NULL);
  if (seat) wl_seat_add_listener(seat, &seat_listener, NULL);

  struct wl_surface *surface = wl_compositor_create_surface(compositor);
  struct xdg_surface *xdg = xdg_wm_base_get_xdg_surface(wm, surface);
  xdg_surface_add_listener(xdg, &surface_listener, NULL);
  struct xdg_toplevel *toplevel = xdg_surface_get_toplevel(xdg);
  xdg_toplevel_add_listener(toplevel, &top_listener, NULL);
  xdg_toplevel_set_title(toplevel, "Hello");

  egl = eglGetDisplay((EGLNativeDisplayType)display);
  static const EGLint wanted[] = { EGL_SURFACE_TYPE, EGL_WINDOW_BIT, EGL_RENDERABLE_TYPE, EGL_OPENGL_ES2_BIT, EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_NONE };
  static const EGLint context_wanted[] = { EGL_CONTEXT_CLIENT_VERSION, 2, EGL_NONE };
  EGLConfig config;
  EGLint found = 0;
  if (!eglInitialize(egl, NULL, NULL) || !eglChooseConfig(egl, wanted, &config, 1, &found) || found == 0) { fprintf(stderr, "no EGL configuration\n"); return 1; }
  EGLContext context = eglCreateContext(egl, config, EGL_NO_CONTEXT, context_wanted);
  egl_window = wl_egl_window_create(surface, width, height);
  egl_surface = eglCreateWindowSurface(egl, config, (EGLNativeWindowType)egl_window, NULL);
  if (!context || !egl_surface || !eglMakeCurrent(egl, egl_surface, egl_surface, context)) { fprintf(stderr, "no OpenGL ES context\n"); return 1; }
  scene();
  wl_surface_commit(surface);
  /* Every event that changed something is followed by one frame; eglSwapBuffers waits for the compositor. */
  while (running && wl_display_dispatch(display) >= 0)
    if (dirty) draw();
  eglDestroySurface(egl, egl_surface);
  wl_egl_window_destroy(egl_window);
  eglTerminate(egl);
  wl_display_disconnect(display);
  return 0;
}
