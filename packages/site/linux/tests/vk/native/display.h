/* A display for one window, on this machine's libwayland on both sides: it holds the last frame it was given, and gives it back
 * when the wl_surface goes. */
#include <assert.h>
#include <pthread.h>
#include <string.h>
#include <sys/socket.h>
#include <wayland-client.h>
#include <wayland-server-core.h>

extern const struct wl_interface wl_compositor_interface, wl_surface_interface, wl_buffer_interface, wl_callback_interface, orivon_frames_v1_interface;
struct wl_resource;

/* The display, requests by their number: only what a present sends. */
static struct wl_resource *shown;
static int nothing(const void *i, void *r, uint32_t op, const struct wl_message *m, union wl_argument *a) { (void)i; (void)r; (void)op; (void)m; (void)a; return 0; }
static void gone(struct wl_resource *r) { (void)r; if (shown) wl_resource_post_event(shown, 0 /* wl_buffer.release */); }
static void unshown(struct wl_resource *r) { if (shown == r) shown = 0; }
static int on_surface(const void *i, void *r, uint32_t op, const struct wl_message *m, union wl_argument *a) {
  (void)i; (void)m;
  if (op == 0) wl_resource_destroy(r);
  if (op == 1) shown = (struct wl_resource *)a[0].o;
  if (op == 3) wl_resource_set_dispatcher(wl_resource_create(wl_resource_get_client(r), &wl_callback_interface, 1, a[0].n), nothing, 0, 0, 0);
  return 0;
}
static int on_buffer(const void *i, void *r, uint32_t op, const struct wl_message *m, union wl_argument *a) { (void)i; (void)op; (void)m; (void)a; wl_resource_destroy(r); return 0; }
static int on_global(const void *i, void *r, uint32_t op, const struct wl_message *m, union wl_argument *a) {
  (void)i; (void)m;
  if (op) return 0;
  int frames = wl_resource_instance_of(r, &orivon_frames_v1_interface, 0);
  struct wl_resource *made = wl_resource_create(wl_resource_get_client(r), frames ? &wl_buffer_interface : &wl_surface_interface, frames ? 1 : 4, a[0].n);
  wl_resource_set_dispatcher(made, frames ? on_buffer : on_surface, 0, 0, frames ? unshown : gone);
  return 0;
}
static void bound_to(struct wl_client *client, void *interface, uint32_t version, uint32_t id) {
  wl_resource_set_dispatcher(wl_resource_create(client, interface, (int)version, id), on_global, 0, 0, 0);
}
static void *serve(void *display) { wl_display_run(display); return 0; }

static struct wl_compositor *compositor;
static void global(void *data, struct wl_registry *r, uint32_t name, const char *interface, uint32_t version) {
  (void)data; (void)version;
  if (!strcmp(interface, "wl_compositor")) compositor = wl_registry_bind(r, name, &wl_compositor_interface, 4);
}
static void removed(void *data, struct wl_registry *r, uint32_t name) { (void)data; (void)r; (void)name; }

/* The program's side of a connection to it, and a wl_surface of its own. */
static struct wl_display *open_display(struct wl_surface **window) {
  int ends[2];
  assert(!socketpair(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0, ends));
  struct wl_display *server = wl_display_create();
  wl_global_create(server, &wl_compositor_interface, 4, (void *)&wl_compositor_interface, bound_to);
  wl_global_create(server, &orivon_frames_v1_interface, 1, (void *)&orivon_frames_v1_interface, bound_to);
  wl_client_create(server, ends[0]);
  pthread_t thread;
  pthread_create(&thread, 0, serve, server);

  struct wl_display *display = wl_display_connect_to_fd(ends[1]);
  wl_registry_add_listener(wl_display_get_registry(display), &(struct wl_registry_listener){ global, removed }, 0);
  wl_display_roundtrip(display);
  *window = wl_compositor_create_surface(compositor);
  return display;
}
