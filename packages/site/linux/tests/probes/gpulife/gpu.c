// A program that draws with OpenGL ES in a window and computes with Vulkan, and says what it is told when the card is
// lost, refused or full. Words: gl vk hidden compile contexts=N groups=N texoom vkoom frames=N fork quiet every=N wait=ms
#define _GNU_SOURCE
#include <EGL/egl.h>
#include <GLES3/gl3.h>
#include <GLES2/gl2ext.h>
#include <vulkan/vulkan.h>
#include <wayland-client.h>
#include <wayland-egl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include <sys/wait.h>
#include "xdg-shell-client-protocol.h"

static int argc_;
static char **argv_;
static int has(const char *w) { for (int i = 1; i < argc_; i++) if (!strcmp(argv_[i], w)) return 1; return 0; }
static int num(const char *w, int d) { size_t n = strlen(w); for (int i = 1; i < argc_; i++) if (!strncmp(argv_[i], w, n) && argv_[i][n] == '=') return atoi(argv_[i] + n + 1); return d; }
// With the word `who` every line says which program said it.
static int who;
#define SAY(...) do { if (who) printf("p%d ", getpid()); printf(__VA_ARGS__); putchar('\n'); fflush(stdout); } while (0)

static struct wl_compositor *compositor;
static struct xdg_wm_base *wm;
static int configured, closed, width = 320, height = 240;
static void ping(void *d, struct xdg_wm_base *w, uint32_t s) { xdg_wm_base_pong(w, s); }
static const struct xdg_wm_base_listener wm_l = { ping };
static void global(void *d, struct wl_registry *r, uint32_t n, const char *i, uint32_t v) {
  if (!strcmp(i, "wl_compositor")) compositor = wl_registry_bind(r, n, &wl_compositor_interface, 3);
  if (!strcmp(i, "xdg_wm_base")) { wm = wl_registry_bind(r, n, &xdg_wm_base_interface, 1); xdg_wm_base_add_listener(wm, &wm_l, 0); }
}
static void gone(void *d, struct wl_registry *r, uint32_t n) {}
static const struct wl_registry_listener reg_l = { global, gone };
static void sconf(void *d, struct xdg_surface *s, uint32_t serial) { xdg_surface_ack_configure(s, serial); configured = 1; }
static const struct xdg_surface_listener surf_l = { sconf };
static struct wl_egl_window *egl_window;
static void tconf(void *d, struct xdg_toplevel *t, int32_t w, int32_t h, struct wl_array *a) {
  if (w > 0 && h > 0) { width = w; height = h; if (egl_window) wl_egl_window_resize(egl_window, w, h, 0, 0); }
}
static void tclose(void *d, struct xdg_toplevel *t) { closed = 1; }
static const struct xdg_toplevel_listener top_l = { tconf, tclose };

static EGLDisplay dpy;
static EGLSurface surface;
static EGLContext context;
static EGLConfig config;
static struct wl_display *display;
static GLuint program;
static PFNGLGETGRAPHICSRESETSTATUSEXTPROC reset_status;

static GLuint build(int salt) {
  char fs[512];
  snprintf(fs, sizeof fs, "precision mediump float; uniform float t; void main(){ float a = %d.0; for (int i = 0; i < 16; i++) a = fract(a * 1.37 + t); gl_FragColor = vec4(t, 0.5, a * 0.001, 1.0); }", salt);
  const char *vs = "attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }";
  const char *src = fs;
  GLuint v = glCreateShader(GL_VERTEX_SHADER), f = glCreateShader(GL_FRAGMENT_SHADER), p = glCreateProgram();
  glShaderSource(v, 1, &vs, 0); glCompileShader(v);
  glShaderSource(f, 1, &src, 0); glCompileShader(f);
  glAttachShader(p, v); glAttachShader(p, f); glBindAttribLocation(p, 0, "p"); glLinkProgram(p);
  GLint ok = 0; glGetProgramiv(p, GL_LINK_STATUS, &ok);
  glDeleteShader(v); glDeleteShader(f);
  if (!ok) SAY("gl link fail salt %d error 0x%x", salt, glGetError());
  return ok ? p : 0;
}

static int gl_start(void) {
  display = wl_display_connect(0);
  if (!display) { SAY("gl init fail wl_display_connect"); return 0; }
  struct wl_registry *reg = wl_display_get_registry(display);
  wl_registry_add_listener(reg, &reg_l, 0);
  wl_display_roundtrip(display);
  struct wl_surface *ws = wl_compositor_create_surface(compositor);
  struct xdg_surface *xs = xdg_wm_base_get_xdg_surface(wm, ws);
  xdg_surface_add_listener(xs, &surf_l, 0);
  struct xdg_toplevel *top = xdg_surface_get_toplevel(xs);
  xdg_toplevel_add_listener(top, &top_l, 0);
  xdg_toplevel_set_title(top, "gpu probe");
  wl_surface_commit(ws);
  while (!configured) if (wl_display_dispatch(display) < 0) return 0;
  dpy = eglGetDisplay((EGLNativeDisplayType)display);
  EGLint major, minor, n = 0;
  if (!eglInitialize(dpy, &major, &minor)) { SAY("gl init fail eglInitialize 0x%x", eglGetError()); return 0; }
  const EGLint want[] = { EGL_SURFACE_TYPE, EGL_WINDOW_BIT, EGL_RED_SIZE, 8, EGL_RENDERABLE_TYPE, EGL_OPENGL_ES2_BIT, EGL_NONE };
  if (!eglChooseConfig(dpy, want, &config, 1, &n) || !n) { SAY("gl init fail eglChooseConfig 0x%x", eglGetError()); return 0; }
  const EGLint two[] = { EGL_CONTEXT_CLIENT_VERSION, 2, EGL_NONE };
  context = eglCreateContext(dpy, config, EGL_NO_CONTEXT, two);
  if (!context) { SAY("gl init fail eglCreateContext 0x%x", eglGetError()); return 0; }
  egl_window = wl_egl_window_create(ws, width, height);
  surface = eglCreateWindowSurface(dpy, config, (EGLNativeWindowType)egl_window, 0);
  if (!surface) { SAY("gl init fail eglCreateWindowSurface 0x%x", eglGetError()); return 0; }
  if (!eglMakeCurrent(dpy, surface, surface, context)) { SAY("gl init fail eglMakeCurrent 0x%x", eglGetError()); return 0; }
  program = build(1);
  if (!program) return 0;
  reset_status = (PFNGLGETGRAPHICSRESETSTATUSEXTPROC)eglGetProcAddress("glGetGraphicsResetStatusEXT");
  glClearColor(1, 0, 0, 1); glClear(GL_COLOR_BUFFER_BIT);
  unsigned char px[4] = {0}; glReadPixels(0, 0, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, px);
  SAY("gl init ok %s pixel %d %d %d", (const char *)glGetString(GL_RENDERER), px[0], px[1], px[2]);
  return 1;
}

/* One frame; 0 once the context is lost or the window is gone. */
static int gl_frame(int frame) {
  static const float tri[] = { -0.8f, -0.8f, 0.8f, -0.8f, 0, 0.8f };
  if (has("compile")) { if (program) glDeleteProgram(program); program = build(frame + 2); }
  glViewport(0, 0, width, height);
  glClearColor(0, (frame % 100) / 100.0f, 1, 1);
  glClear(GL_COLOR_BUFFER_BIT);
  glUseProgram(program);
  glUniform1f(glGetUniformLocation(program, "t"), 1.0f);
  glVertexAttribPointer(0, 2, GL_FLOAT, 0, 0, tri);
  glEnableVertexAttribArray(0);
  glDrawArrays(GL_TRIANGLES, 0, 3);
  GLenum e = glGetError();
  EGLBoolean ok = eglSwapBuffers(dpy, surface);
  EGLint ee = ok ? EGL_SUCCESS : eglGetError();
  if (!ok || e) {
    SAY("gl frame %d swap %d egl 0x%x gl 0x%x reset 0x%x", frame, ok, ee, e, reset_status ? reset_status() : 0);
    static int bad;
    if (ee == EGL_CONTEXT_LOST || ++bad > 3) {
      SAY("gl after loss current %d error 0x%x", eglMakeCurrent(dpy, surface, surface, context), eglGetError());
      return 0;
    }
  }
  return 1;
}

static VkInstance instance;
static VkPhysicalDevice physical;
static VkDevice device;
static VkQueue queue;
static VkCommandPool pool;
static VkCommandBuffer cmd;
static VkFence fence;
static VkBuffer buffer;
static VkDeviceMemory memory;
static uint32_t *mapped, host_type;

#define VK(call) do { VkResult r_ = (call); if (r_ != VK_SUCCESS) { SAY("vk fail %s result %d", #call, r_); return 0; } } while (0)

static int vk_start(void) {
  VkApplicationInfo app = { VK_STRUCTURE_TYPE_APPLICATION_INFO, 0, "gpu probe", 1, 0, 0, VK_API_VERSION_1_1 };
  VkInstanceCreateInfo ic = { VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO, 0, 0, &app };
  VK(vkCreateInstance(&ic, 0, &instance));
  uint32_t n = 1;
  VkResult r = vkEnumeratePhysicalDevices(instance, &n, &physical);
  if ((r != VK_SUCCESS && r != VK_INCOMPLETE) || !n) { SAY("vk init fail no device (result %d count %u)", r, n); return 0; }
  float one = 1;
  VkDeviceQueueCreateInfo q = { VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO, 0, 0, 0, 1, &one };
  VkDeviceCreateInfo dc = { VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO, 0, 0, 1, &q };
  VK(vkCreateDevice(physical, &dc, 0, &device));
  vkGetDeviceQueue(device, 0, 0, &queue);
  VkCommandPoolCreateInfo pc = { VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO, 0, VK_COMMAND_POOL_CREATE_RESET_COMMAND_BUFFER_BIT, 0 };
  VK(vkCreateCommandPool(device, &pc, 0, &pool));
  VkCommandBufferAllocateInfo ai = { VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO, 0, pool, VK_COMMAND_BUFFER_LEVEL_PRIMARY, 1 };
  VK(vkAllocateCommandBuffers(device, &ai, &cmd));
  VkFenceCreateInfo fc = { VK_STRUCTURE_TYPE_FENCE_CREATE_INFO };
  VK(vkCreateFence(device, &fc, 0, &fence));
  VkBufferCreateInfo bc = { VK_STRUCTURE_TYPE_BUFFER_CREATE_INFO, 0, 0, 65536, VK_BUFFER_USAGE_TRANSFER_DST_BIT };
  VK(vkCreateBuffer(device, &bc, 0, &buffer));
  VkMemoryRequirements req; vkGetBufferMemoryRequirements(device, buffer, &req);
  VkPhysicalDeviceMemoryProperties mp; vkGetPhysicalDeviceMemoryProperties(physical, &mp);
  for (host_type = 0; host_type < mp.memoryTypeCount; host_type++)
    if ((req.memoryTypeBits >> host_type & 1) && (mp.memoryTypes[host_type].propertyFlags & VK_MEMORY_PROPERTY_HOST_COHERENT_BIT)) break;
  VkMemoryAllocateInfo ma = { VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, 0, req.size, host_type };
  VK(vkAllocateMemory(device, &ma, 0, &memory));
  VK(vkBindBufferMemory(device, buffer, memory, 0));
  VK(vkMapMemory(device, memory, 0, VK_WHOLE_SIZE, 0, (void **)&mapped));
  VkPhysicalDeviceProperties p; vkGetPhysicalDeviceProperties(physical, &p);
  SAY("vk init ok %s", p.deviceName);
  return 1;
}

static int vk_frame(int frame) {
  VkCommandBufferBeginInfo bi = { VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO };
  VK(vkResetCommandBuffer(cmd, 0));
  VK(vkBeginCommandBuffer(cmd, &bi));
  vkCmdFillBuffer(cmd, buffer, 0, VK_WHOLE_SIZE, frame);
  VkMemoryBarrier b = { VK_STRUCTURE_TYPE_MEMORY_BARRIER, 0, VK_ACCESS_TRANSFER_WRITE_BIT, VK_ACCESS_HOST_READ_BIT };
  vkCmdPipelineBarrier(cmd, VK_PIPELINE_STAGE_TRANSFER_BIT, VK_PIPELINE_STAGE_HOST_BIT, 0, 1, &b, 0, 0, 0, 0);
  VK(vkEndCommandBuffer(cmd));
  VkSubmitInfo si = { VK_STRUCTURE_TYPE_SUBMIT_INFO, 0, 0, 0, 0, 1, &cmd };
  VK(vkResetFences(device, 1, &fence));
  VK(vkQueueSubmit(queue, 1, &si, fence));
  VK(vkWaitForFences(device, 1, &fence, 1, 10000000000ull));
  if (mapped[100] != (uint32_t)frame) { SAY("vk frame %d wrong value %u", frame, mapped[100]); return 0; }
  return 1;
}

static void contexts(int count, int share) {
  const EGLint two[] = { EGL_CONTEXT_CLIENT_VERSION, 2, EGL_NONE };
  EGLContext made[64]; int n = 0;
  for (; n < count && n < 64; n++) {
    made[n] = eglCreateContext(dpy, config, share ? context : EGL_NO_CONTEXT, two);
    if (!made[n]) { SAY("gl %s %d refused 0x%x", share ? "context" : "group", n + 1, eglGetError()); break; }
    if (!eglMakeCurrent(dpy, surface, surface, made[n])) { SAY("gl %s %d not current 0x%x", share ? "context" : "group", n + 1, eglGetError()); eglDestroyContext(dpy, made[n]); break; }
    glClear(GL_COLOR_BUFFER_BIT);
    if (glGetError()) { SAY("gl %s %d clear failed", share ? "context" : "group", n + 1); break; }
  }
  SAY("gl %s made %d", share ? "contexts" : "groups", n);
  eglMakeCurrent(dpy, surface, surface, context);
  for (int i = 0; i < n; i++) eglDestroyContext(dpy, made[i]);
  EGLContext again = eglCreateContext(dpy, config, share ? context : EGL_NO_CONTEXT, two);
  SAY("gl one more after destroying: %s", again && eglMakeCurrent(dpy, surface, surface, again) ? "ok" : "refused");
  eglMakeCurrent(dpy, surface, surface, context);
  if (again) eglDestroyContext(dpy, again);
}

static void texoom(void) {
  for (int round = 0; round < 2; round++) {
    static GLuint t[1024]; int n = 0; GLenum e = 0;
    for (; n < 160 && !e; n++) {
      glGenTextures(1, &t[n]); glBindTexture(GL_TEXTURE_2D, t[n]);
      glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, 4096, 4096, 0, GL_RGBA, GL_UNSIGNED_BYTE, 0);
      e = glGetError();
    }
    SAY("gl texoom round %d textures %d of 64MiB error 0x%x", round, e ? n - 1 : n, e);
    glDeleteTextures(n, t);
    SAY("gl after delete error 0x%x", glGetError());
  }
}

static void vkoom(void) {
  for (int round = 0; round < 2; round++) {
    static VkDeviceMemory m[1024]; int n = 0; VkResult r = VK_SUCCESS;
    VkMemoryAllocateInfo ma = { VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, 0, 256u << 20, 0 };
    for (; n < 64 && r == VK_SUCCESS; n++) r = vkAllocateMemory(device, &ma, 0, &m[n]);
    if (r != VK_SUCCESS) n--;
    SAY("vk oom round %d memories %d of 256MiB result %d", round, n, r);
    for (int i = 0; i < n; i++) vkFreeMemory(device, m[i], 0);
  }
}

static long ms(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1000 + t.tv_nsec / 1000000; }

int main(int argc, char **argv) {
  argc_ = argc; argv_ = argv;
  setvbuf(stdout, 0, _IOLBF, 0);
  int gl = has("gl"), vk = has("vk");
  who = has("who");
  int limit = num("frames", 1000000000), every = num("every", 50), wait = num("wait", 20);
  if (has("fork")) {
    pid_t child = fork();
    if (child < 0) { SAY("fork failed"); return 1; }
    if (child) { int st = 0; waitpid(child, &st, 0); SAY("child ended status %d", WEXITSTATUS(st)); return 0; }
    SAY("in the child");
  }
  if (gl) gl = gl_start();
  if (vk) vk = vk_start();
  if (gl && num("contexts", 0)) contexts(num("contexts", 0), 1);
  if (gl && num("groups", 0)) contexts(num("groups", 0), 0);
  if (gl && has("texoom")) texoom();
  if (vk && has("vkoom")) vkoom();
  int frame = 0;
  long said = ms();
  while (!closed && frame < limit && (gl || vk)) {
    frame++;
    if (gl && !gl_frame(frame)) { gl = 0; SAY("gl stopped at frame %d", frame); }
    if (vk && !vk_frame(frame)) { vk = 0; SAY("vk stopped at frame %d", frame); }
    if (frame % every == 0 || ms() - said > 2000) { said = ms(); SAY("alive %d gl %d vk %d", frame, gl, vk); }
    if (display && !gl) wl_display_roundtrip(display);
    usleep(wait * 1000);
  }
  SAY("end frame %d", frame);
  return 0;
}
