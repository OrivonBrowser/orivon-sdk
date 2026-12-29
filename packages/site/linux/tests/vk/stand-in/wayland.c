// Just enough of libwayland-client for gpu/vk/wsi.c: a registry with orivon_frames_v1, a frame callback
// that is done at the next dispatch, and a line on stderr for each surface commit.
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <wayland-client.h>

struct wl_proxy { const struct wl_interface *interface; void (**listener)(void); void *data; uint32_t token[2]; };

const struct wl_interface wl_registry_interface = { "wl_registry", 1, 0, 0, 0, 0 };
const struct wl_interface wl_buffer_interface = { "wl_buffer", 1, 0, 0, 0, 0 };
const struct wl_interface wl_callback_interface = { "wl_callback", 1, 0, 0, 0, 0 };
const struct wl_interface wl_surface_interface = { "wl_surface", 4, 0, 0, 0, 0 };

void wl_list_init(struct wl_list *l) { l->prev = l->next = l; }
void wl_list_insert(struct wl_list *l, struct wl_list *e) { e->prev = l; e->next = l->next; l->next = e; e->next->prev = e; }
void wl_list_remove(struct wl_list *e) { e->prev->next = e->next; e->next->prev = e->prev; e->next = e->prev = 0; }

static struct wl_proxy *registry, *callback, *attached;

static struct wl_proxy *proxy(const struct wl_interface *interface) {
  struct wl_proxy *p = calloc(1, sizeof *p);
  p->interface = interface;
  return p;
}
struct wl_proxy *wl_proxy_marshal_flags(struct wl_proxy *p, uint32_t opcode, const struct wl_interface *made, uint32_t version, uint32_t flags, ...) {
  (void)version;
  va_list ap;
  va_start(ap, flags);
  struct wl_proxy *out = 0;
  if (made) {
    out = proxy(made);
    if (made == &wl_buffer_interface) {
      (void)va_arg(ap, void *);
      out->token[0] = va_arg(ap, uint32_t);
      out->token[1] = va_arg(ap, uint32_t);
    }
    if (made == &wl_registry_interface) registry = out;
    if (made == &wl_callback_interface) callback = out;
  } else if (p->interface == &wl_surface_interface && opcode == WL_SURFACE_ATTACH) {
    attached = va_arg(ap, struct wl_proxy *);
  } else if (p->interface == &wl_surface_interface && opcode == WL_SURFACE_COMMIT && attached) {
    fprintf(stderr, "commit %u\n", attached->token[1]);
  }
  va_end(ap);
  if (flags & WL_MARSHAL_FLAG_DESTROY) free(p);
  return out;
}
int wl_proxy_add_listener(struct wl_proxy *p, void (**listener)(void), void *data) { p->listener = listener; p->data = data; return 0; }
uint32_t wl_proxy_get_version(struct wl_proxy *p) { return (uint32_t)p->interface->version; }
void wl_proxy_destroy(struct wl_proxy *p) { if (p == callback) callback = 0; free(p); }
void *wl_proxy_create_wrapper(void *p) { struct wl_proxy *w = proxy(0); *w = *(struct wl_proxy *)p; return w; }
void wl_proxy_wrapper_destroy(void *p) { free(p); }
void wl_proxy_set_queue(struct wl_proxy *p, struct wl_event_queue *q) { (void)p; (void)q; }
struct wl_event_queue *wl_display_create_queue(struct wl_display *d) { (void)d; return malloc(1); }
void wl_event_queue_destroy(struct wl_event_queue *q) { free(q); }
int wl_display_roundtrip_queue(struct wl_display *d, struct wl_event_queue *q) {
  (void)d; (void)q;
  const struct wl_registry_listener *l = (const void *)registry->listener;
  l->global(registry->data, (struct wl_registry *)registry, 1, "orivon_frames_v1", 1);
  return 0;
}
/* Events are always there to dispatch: nothing is ever read from a socket. */
int wl_display_dispatch_queue_pending(struct wl_display *d, struct wl_event_queue *q) {
  (void)d; (void)q;
  struct wl_proxy *c = callback;
  if (!c) return 0;
  callback = 0;
  ((const struct wl_callback_listener *)c->listener)->done(c->data, (struct wl_callback *)c, 0);
  return 1;
}
int wl_display_prepare_read_queue(struct wl_display *d, struct wl_event_queue *q) { (void)d; (void)q; return -1; }
int wl_display_get_fd(struct wl_display *d) { (void)d; return -1; }
int wl_display_read_events(struct wl_display *d) { (void)d; return 0; }
void wl_display_cancel_read(struct wl_display *d) { (void)d; }
int wl_display_flush(struct wl_display *d) { (void)d; return 0; }

/* What a program would make with its compositor. */
struct wl_display *orivon_test_display(void) { return (struct wl_display *)proxy(0); }
struct wl_surface *orivon_test_surface(void) { return (struct wl_surface *)proxy(&wl_surface_interface); }
