/* Windows: VK_KHR_wayland_surface and the swapchain. A frame is drawn by the card into an image the
 * display holds, and shown as a buffer of orivon_frames_v1 that names it. */
#include <errno.h>
#include <poll.h>
#include <wayland-client.h>
#include "ovk.h"
#include "orivon-frames-v1-client.h"

#define MAX_IMAGES 8

struct ovk_surface {
  struct wl_display *display;
  struct wl_surface *surface;
  struct wl_event_queue *queue;
  struct orivon_frames_v1 *frames;
  struct wl_callback *frame[2]; /* of the presents not yet shown, the older first */
  struct wl_list shown; /* struct shown: the frames the display has not given back */
};
struct shown { struct wl_list link; struct wl_buffer *buffer; };
struct ovk_swapchain {
  uint32_t id, n, next, width, height, held; /* a bit an image the program has and has not presented */
  struct ovk_surface *surface;
  VkPresentModeKHR mode;
  struct ovk_image *images[MAX_IMAGES];
};

static void buffer_release(void *data, struct wl_buffer *buffer) {
  struct shown *f = data;
  wl_list_remove(&f->link);
  free(f);
  wl_buffer_destroy(buffer);
}
/* libwayland ends the program when an event comes for a queue that is gone: nothing may be left on it. */
static void forget_frames(struct ovk_surface *s) {
  struct shown *f, *next;
  wl_list_for_each_safe(f, next, &s->shown, link) buffer_release(f, f->buffer);
  for (int k = 0; k < 2; k++)
    if (s->frame[k]) wl_callback_destroy(s->frame[k]), s->frame[k] = 0;
}

static const VkFormat formats[] = { VK_FORMAT_B8G8R8A8_UNORM, VK_FORMAT_B8G8R8A8_SRGB, VK_FORMAT_R8G8B8A8_UNORM, VK_FORMAT_R8G8B8A8_SRGB };
static const VkPresentModeKHR modes[] = { VK_PRESENT_MODE_FIFO_KHR, VK_PRESENT_MODE_MAILBOX_KHR };

static void global(void *data, struct wl_registry *registry, uint32_t name, const char *interface, uint32_t version) {
  (void)version;
  struct ovk_surface *s = data;
  if (!strcmp(interface, "orivon_frames_v1")) s->frames = wl_registry_bind(registry, name, &orivon_frames_v1_interface, 1);
}
static void global_remove(void *data, struct wl_registry *registry, uint32_t name) { (void)data; (void)registry; (void)name; }
static const struct wl_registry_listener registry_listener = { global, global_remove };

OVK VkResult VKAPI_CALL vkCreateWaylandSurfaceKHR(VkInstance instance, const VkWaylandSurfaceCreateInfoKHR *i, const VkAllocationCallbacks *a, VkSurfaceKHR *out) {
  (void)instance; (void)a;
  struct ovk_surface *s = calloc(1, sizeof *s);
  if (!s) return VK_ERROR_OUT_OF_HOST_MEMORY;
  s->display = i->display;
  s->surface = i->surface;
  wl_list_init(&s->shown);
  s->queue = wl_display_create_queue(i->display);
  struct wl_display *wrapper = wl_proxy_create_wrapper(i->display);
  wl_proxy_set_queue((struct wl_proxy *)wrapper, s->queue);
  struct wl_registry *registry = wl_display_get_registry(wrapper);
  wl_proxy_wrapper_destroy(wrapper);
  wl_registry_add_listener(registry, &registry_listener, s);
  wl_display_roundtrip_queue(i->display, s->queue);
  wl_registry_destroy(registry);
  if (!s->frames) {
    ovk_log("this Wayland display has no orivon_frames_v1, so it cannot show what Vulkan draws");
    wl_event_queue_destroy(s->queue);
    free(s);
    return VK_ERROR_INITIALIZATION_FAILED;
  }
  *out = OVK_HANDLE(VkSurfaceKHR, s);
  return VK_SUCCESS;
}
OVK VkBool32 VKAPI_CALL vkGetPhysicalDeviceWaylandPresentationSupportKHR(VkPhysicalDevice gpu, uint32_t family, struct wl_display *display) {
  (void)gpu; (void)family; (void)display;
  return VK_TRUE;
}
OVK void VKAPI_CALL vkDestroySurfaceKHR(VkInstance instance, VkSurfaceKHR surface, const VkAllocationCallbacks *a) {
  (void)instance; (void)a;
  struct ovk_surface *s = OVK_OBJECT(ovk_surface, surface);
  if (!s) return;
  forget_frames(s);
  orivon_frames_v1_destroy(s->frames);
  wl_event_queue_destroy(s->queue);
  free(s);
}
OVK VkResult VKAPI_CALL vkGetPhysicalDeviceSurfaceSupportKHR(VkPhysicalDevice gpu, uint32_t family, VkSurfaceKHR surface, VkBool32 *yes) {
  (void)gpu; (void)surface;
  *yes = family == 0;
  return VK_SUCCESS;
}
OVK VkResult VKAPI_CALL vkGetPhysicalDeviceSurfaceCapabilitiesKHR(VkPhysicalDevice gpu, VkSurfaceKHR surface, VkSurfaceCapabilitiesKHR *c) {
  (void)gpu; (void)surface;
  *c = (VkSurfaceCapabilitiesKHR){
    .minImageCount = 2, .maxImageCount = MAX_IMAGES,
    /* The window takes the size of what is shown in it. */
    .currentExtent = { 0xffffffffu, 0xffffffffu },
    .minImageExtent = { 1, 1 }, .maxImageExtent = { ovk_of(gpu)->max_image_2d, ovk_of(gpu)->max_image_2d },
    .maxImageArrayLayers = 1,
    .supportedTransforms = VK_SURFACE_TRANSFORM_IDENTITY_BIT_KHR, .currentTransform = VK_SURFACE_TRANSFORM_IDENTITY_BIT_KHR,
    .supportedCompositeAlpha = VK_COMPOSITE_ALPHA_OPAQUE_BIT_KHR | VK_COMPOSITE_ALPHA_PRE_MULTIPLIED_BIT_KHR,
    .supportedUsageFlags = VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT | VK_IMAGE_USAGE_SAMPLED_BIT,
  };
  return VK_SUCCESS;
}
static VkResult list(uint32_t *count, uint32_t have) {
  uint32_t n = *count < have ? *count : have;
  *count = n;
  return n < have ? VK_INCOMPLETE : VK_SUCCESS;
}
OVK VkResult VKAPI_CALL vkGetPhysicalDeviceSurfaceFormatsKHR(VkPhysicalDevice gpu, VkSurfaceKHR surface, uint32_t *count, VkSurfaceFormatKHR *out) {
  (void)gpu; (void)surface;
  if (!out) { *count = 4; return VK_SUCCESS; }
  VkResult r = list(count, 4);
  for (uint32_t k = 0; k < *count; k++) out[k] = (VkSurfaceFormatKHR){ formats[k], VK_COLOR_SPACE_SRGB_NONLINEAR_KHR };
  return r;
}
OVK VkResult VKAPI_CALL vkGetPhysicalDeviceSurfacePresentModesKHR(VkPhysicalDevice gpu, VkSurfaceKHR surface, uint32_t *count, VkPresentModeKHR *out) {
  (void)gpu; (void)surface;
  if (!out) { *count = 2; return VK_SUCCESS; }
  VkResult r = list(count, 2);
  memcpy(out, modes, *count * sizeof *out);
  return r;
}

/* One card a group: its own images are all it shows, and a surface has one rectangle. */
OVK VkResult VKAPI_CALL vkGetDeviceGroupPresentCapabilitiesKHR(VkDevice d, VkDeviceGroupPresentCapabilitiesKHR *c) {
  (void)d;
  memset(c->presentMask, 0, sizeof c->presentMask);
  c->presentMask[0] = 1;
  c->modes = VK_DEVICE_GROUP_PRESENT_MODE_LOCAL_BIT_KHR;
  return VK_SUCCESS;
}
OVK VkResult VKAPI_CALL vkGetDeviceGroupSurfacePresentModesKHR(VkDevice d, VkSurfaceKHR s, VkDeviceGroupPresentModeFlagsKHR *modes) {
  (void)d; (void)s;
  *modes = VK_DEVICE_GROUP_PRESENT_MODE_LOCAL_BIT_KHR;
  return VK_SUCCESS;
}
OVK VkResult VKAPI_CALL vkGetPhysicalDevicePresentRectanglesKHR(VkPhysicalDevice gpu, VkSurfaceKHR s, uint32_t *count, VkRect2D *out) {
  (void)gpu; (void)s;
  if (!out) { *count = 1; return VK_SUCCESS; }
  if (!*count) return VK_INCOMPLETE;
  out[0] = (VkRect2D){ { 0, 0 }, { 0xffffffffu, 0xffffffffu } };
  *count = 1;
  return VK_SUCCESS;
}

static void drop_images(struct ovk_swapchain *c) {
  for (uint32_t k = 0; k < c->n; k++)
    if (c->images[k]) { uint32_t w = c->images[k]->id; ovk_send(OP_DESTROY, &w, 1); free(c->images[k]); }
}
OVK VkResult VKAPI_CALL vkCreateSwapchainKHR(VkDevice device, const VkSwapchainCreateInfoKHR *i, const VkAllocationCallbacks *a, VkSwapchainKHR *out) {
  (void)device; (void)a;
  struct ovk_swapchain *c = calloc(1, sizeof *c);
  if (!c) return VK_ERROR_OUT_OF_HOST_MEMORY;
  c->id = ovk_new_id();
  c->surface = OVK_OBJECT(ovk_surface, i->surface);
  c->width = i->imageExtent.width;
  c->height = i->imageExtent.height;
  c->mode = i->presentMode;
  c->n = i->minImageCount < 2 ? 2 : i->minImageCount > MAX_IMAGES ? MAX_IMAGES : i->minImageCount;
  uint32_t w[6 + MAX_IMAGES] = { c->id, i->imageFormat, c->width, c->height, i->compositeAlpha == VK_COMPOSITE_ALPHA_OPAQUE_BIT_KHR, c->n };
  for (uint32_t k = 0; k < c->n; k++) {
    struct ovk_image *image = calloc(1, sizeof *image);
    if (!image) { drop_images(c); free(c); return VK_ERROR_OUT_OF_HOST_MEMORY; }
    image->id = ovk_new_id();
    image->info = (VkImageCreateInfo){ .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .imageType = VK_IMAGE_TYPE_2D, .format = i->imageFormat,
      .extent = { c->width, c->height, 1 }, .mipLevels = 1, .arrayLayers = 1, .samples = 1, .usage = i->imageUsage };
    c->images[k] = image;
    w[6 + k] = image->id;
  }
  uint32_t status[1] = { 1 };
  if (ovk_call(OP_SWAPCHAIN, w, 6 + c->n, status, sizeof status) || status[0]) { drop_images(c); free(c); return VK_ERROR_INITIALIZATION_FAILED; }
  *out = OVK_HANDLE(VkSwapchainKHR, c);
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkDestroySwapchainKHR(VkDevice device, VkSwapchainKHR swapchain, const VkAllocationCallbacks *a) {
  (void)device; (void)a;
  struct ovk_swapchain *c = OVK_OBJECT(ovk_swapchain, swapchain);
  if (!c) return;
  drop_images(c);
  uint32_t w = c->id;
  ovk_send(OP_DESTROY, &w, 1);
  ovk_flush(); /* a program may end here, with its last frames still in the ring */
  free(c);
}
OVK VkResult VKAPI_CALL vkGetSwapchainImagesKHR(VkDevice device, VkSwapchainKHR swapchain, uint32_t *count, VkImage *out) {
  (void)device;
  struct ovk_swapchain *c = OVK_OBJECT(ovk_swapchain, swapchain);
  if (!out) { *count = c->n; return VK_SUCCESS; }
  VkResult r = list(count, c->n);
  for (uint32_t k = 0; k < *count; k++) out[k] = OVK_HANDLE(VkImage, c->images[k]);
  return r;
}
/* An image is free once it is presented: a present copies it before it returns. The card orders the rest, so there
 * is nothing for the semaphore to wait for; a fence is signaled at once. A program that holds them all waits for a
 * thread of its own to present one. */
static VkResult acquire(struct ovk_swapchain *c, uint64_t timeout, VkFence fence, uint32_t *index) {
  for (uint64_t waited = 0;; waited += 1000000) {
    /* A lost device presents nothing more: a program that holds every image would wait for ever. */
    if (ovk_lost()) return VK_ERROR_DEVICE_LOST;
    pthread_mutex_lock(&ovk_order);
    for (uint32_t k = 0; k < c->n; k++) {
      uint32_t at = (c->next + k) % c->n;
      if (c->held >> at & 1) continue;
      c->held |= 1u << at;
      c->next = (at + 1) % c->n;
      pthread_mutex_unlock(&ovk_order);
      struct ovk_fence *f = OVK_OBJECT(ovk_fence, fence);
      if (f) f->state = OVK_SIGNALED;
      *index = at;
      return VK_SUCCESS;
    }
    pthread_mutex_unlock(&ovk_order);
    if (!timeout) return VK_NOT_READY;
    if (waited >= timeout) return VK_TIMEOUT;
    ovk_pause(1000000);
  }
}
OVK VkResult VKAPI_CALL vkAcquireNextImageKHR(VkDevice d, VkSwapchainKHR swapchain, uint64_t timeout, VkSemaphore s, VkFence fence, uint32_t *index) {
  (void)d; (void)s;
  ovk_throttle(timeout);
  return acquire(OVK_OBJECT(ovk_swapchain, swapchain), timeout, fence, index);
}
OVK VkResult VKAPI_CALL vkAcquireNextImage2KHR(VkDevice d, const VkAcquireNextImageInfoKHR *i, uint32_t *index) {
  (void)d;
  ovk_throttle(i->timeout);
  return acquire(OVK_OBJECT(ovk_swapchain, i->swapchain), i->timeout, i->fence, index);
}

static void frame_done(void *data, struct wl_callback *callback, uint32_t time) {
  (void)time;
  struct ovk_surface *s = data;
  if (s->frame[0] == callback) s->frame[0] = s->frame[1], s->frame[1] = 0;
  else if (s->frame[1] == callback) s->frame[1] = 0;
  wl_callback_destroy(callback);
}
static const struct wl_callback_listener frame_listener = { frame_done };
/* Dispatches the queue, waiting `ms` at most for something to come: 0 when nothing did. */
static int dispatch(struct ovk_surface *s, int ms) {
  if (wl_display_prepare_read_queue(s->display, s->queue) != 0) return wl_display_dispatch_queue_pending(s->display, s->queue) < 0 ? -1 : 1;
  wl_display_flush(s->display);
  struct pollfd ready = { wl_display_get_fd(s->display), POLLIN, 0 };
  int n = poll(&ready, 1, ms);
  if (n <= 0) {
    wl_display_cancel_read(s->display);
    return n == 0 ? 0 : errno == EINTR ? 1 : -1;
  }
  if (wl_display_read_events(s->display) < 0) return -1;
  return wl_display_dispatch_queue_pending(s->display, s->queue) < 0 ? -1 : 1;
}
static const struct wl_buffer_listener buffer_listener = { buffer_release };

/* An image a present could not show is the program's no longer, as Vulkan has it. */
static VkResult refused(struct ovk_swapchain *c, uint32_t image, VkResult why) {
  pthread_mutex_lock(&ovk_order);
  c->held &= ~(1u << image);
  pthread_mutex_unlock(&ovk_order);
  return why;
}

static VkResult present(struct VkDevice_T *device, struct ovk_swapchain *c, uint32_t image) {
  struct ovk_surface *s = c->surface;
  /* The display shows what it is handed only between its other work, so what is not yet shown is bounded: one
   * frame with FIFO, two otherwise. A tab that shows nothing is waited for a second a present. */
  while (s->frame[c->mode == VK_PRESENT_MODE_FIFO_KHR ? 0 : 1]) {
    int got = dispatch(s, 1000);
    if (got < 0) return refused(c, image, VK_ERROR_SURFACE_LOST_KHR);
    if (got == 0) wl_callback_destroy(s->frame[0]), s->frame[0] = s->frame[1], s->frame[1] = 0;
  }
  struct shown *shown = malloc(sizeof *shown);
  if (!shown) return refused(c, image, VK_ERROR_OUT_OF_HOST_MEMORY);
  /* Not answered: the frame's number is the program's, and the Wayland server waits for the frame of a token. */
  static uint32_t frames;
  (void)device;
  pthread_mutex_lock(&ovk_order);
  uint32_t frame = ++frames;
  uint32_t w[3] = { c->id, image, frame };
  ovk_send(OP_PRESENT, w, 3);
  c->held &= ~(1u << image);
  pthread_mutex_unlock(&ovk_order);
  if (ovk_lost()) { free(shown); return VK_ERROR_DEVICE_LOST; }
  struct orivon_frames_v1 *wrapper = wl_proxy_create_wrapper(s->frames);
  wl_proxy_set_queue((struct wl_proxy *)wrapper, s->queue);
  struct wl_buffer *buffer = orivon_frames_v1_create_buffer(wrapper, ovk_conn(), frame, (int32_t)c->width, (int32_t)c->height);
  wl_proxy_wrapper_destroy(wrapper);
  shown->buffer = buffer;
  wl_list_insert(&s->shown, &shown->link);
  wl_buffer_add_listener(buffer, &buffer_listener, shown);
  struct wl_surface *surface = wl_proxy_create_wrapper(s->surface);
  wl_proxy_set_queue((struct wl_proxy *)surface, s->queue);
  struct wl_callback *callback = wl_surface_frame(surface);
  s->frame[s->frame[0] != 0] = callback;
  wl_proxy_wrapper_destroy(surface);
  wl_callback_add_listener(callback, &frame_listener, s);
  wl_surface_attach(s->surface, buffer, 0, 0);
  wl_surface_damage(s->surface, 0, 0, INT32_MAX, INT32_MAX);
  wl_surface_commit(s->surface);
  wl_display_flush(s->display);
  wl_display_dispatch_queue_pending(s->display, s->queue);
  return VK_SUCCESS;
}
OVK VkResult VKAPI_CALL vkQueuePresentKHR(VkQueue queue, const VkPresentInfoKHR *i) {
  VkResult all = VK_SUCCESS;
  for (uint32_t k = 0; k < i->swapchainCount; k++) {
    VkResult r = present(queue->device, OVK_OBJECT(ovk_swapchain, i->pSwapchains[k]), i->pImageIndices[k]);
    if (i->pResults) i->pResults[k] = r;
    if (r) all = r;
  }
  return all;
}
