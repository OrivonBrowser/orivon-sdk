/* A window and its swapchain: every present mode with 2 to 8 images, images held and waited for, recreation at
 * other sizes with the old one passed, two windows. The same source under Weston (lavapipe) and in a tab. */
#define VK_USE_PLATFORM_WAYLAND_KHR
#include <wayland-client.h>
#include "xdg.h"
#include "vkq.h"

static struct wl_compositor *compositor;
static struct xdg_wm_base *wm;
static void ping(void *d, struct xdg_wm_base *w, uint32_t serial) { (void)d; xdg_wm_base_pong(w, serial); }
static const struct xdg_wm_base_listener wm_listener = { ping };
static void global(void *d, struct wl_registry *r, uint32_t name, const char *i, uint32_t v) {
  (void)d; (void)v;
  if (!strcmp(i, "wl_compositor")) compositor = wl_registry_bind(r, name, &wl_compositor_interface, 4);
  if (!strcmp(i, "xdg_wm_base")) { wm = wl_registry_bind(r, name, &xdg_wm_base_interface, 1); xdg_wm_base_add_listener(wm, &wm_listener, 0); }
}
static void gone(void *d, struct wl_registry *r, uint32_t name) { (void)d; (void)r; (void)name; }
static const struct wl_registry_listener registry_listener = { global, gone };
static void configured(void *d, struct xdg_surface *s, uint32_t serial) { xdg_surface_ack_configure(s, serial); *(int *)d = 1; }
static const struct xdg_surface_listener surface_listener = { configured };

typedef struct { struct wl_surface *surface; VkSurfaceKHR vk; int ready; } Window;
static struct wl_display *display;
static void window(Window *w) {
  w->surface = wl_compositor_create_surface(compositor);
  struct xdg_surface *xs = xdg_wm_base_get_xdg_surface(wm, w->surface);
  xdg_surface_add_listener(xs, &surface_listener, &w->ready);
  xdg_surface_get_toplevel(xs);
  wl_surface_commit(w->surface);
  while (!w->ready && wl_display_dispatch(display) >= 0) {}
  VkWaylandSurfaceCreateInfoKHR i = { .sType = VK_STRUCTURE_TYPE_WAYLAND_SURFACE_CREATE_INFO_KHR, .display = display, .surface = w->surface };
  OK(vkCreateWaylandSurfaceKHR(instance, &i, 0, &w->vk));
}
static VkResult swapchain(Window *w, uint32_t n, VkPresentModeKHR mode, unsigned width, VkSwapchainKHR old, VkSwapchainKHR *out) {
  VkSwapchainCreateInfoKHR i = { .sType = VK_STRUCTURE_TYPE_SWAPCHAIN_CREATE_INFO_KHR, .surface = w->vk, .minImageCount = n,
    .imageFormat = VK_FORMAT_B8G8R8A8_UNORM, .imageExtent = { width, width > 1 ? width / 2 : 1 }, .imageArrayLayers = 1,
    .imageUsage = VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT, .preTransform = VK_SURFACE_TRANSFORM_IDENTITY_BIT_KHR,
    .compositeAlpha = VK_COMPOSITE_ALPHA_OPAQUE_BIT_KHR, .presentMode = mode, .clipped = 1, .oldSwapchain = old };
  return vkCreateSwapchainKHR(dev, &i, 0, out);
}
static void paint(VkImage image, float g) {
  VkCommandBuffer c = begin();
  barrier(c, image, 1, VK_IMAGE_LAYOUT_UNDEFINED, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL);
  VkClearColorValue col = { .float32 = { 0, g, 0, 1 } };
  VkImageSubresourceRange all = { 1, 0, 1, 0, 1 };
  vkCmdClearColorImage(c, image, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, &col, 1, &all);
  barrier(c, image, 1, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, VK_IMAGE_LAYOUT_PRESENT_SRC_KHR);
  run(c);
}
static VkResult present(VkSwapchainKHR s, uint32_t index) {
  VkPresentInfoKHR p = { .sType = VK_STRUCTURE_TYPE_PRESENT_INFO_KHR, .swapchainCount = 1, .pSwapchains = &s, .pImageIndices = &index };
  return vkQueuePresentKHR(queue, &p);
}

int main(void) {
  static const char *const ie[] = { "VK_KHR_surface", "VK_KHR_wayland_surface" };
  static const char *const de[] = { "VK_KHR_swapchain" };
  display = wl_display_connect(0);
  if (!display) { printf("not ok setup no display\n"); return 2; }
  struct wl_registry *reg = wl_display_get_registry(display);
  wl_registry_add_listener(reg, &registry_listener, 0);
  wl_display_roundtrip(display);
  setup_with(2, ie, 1, de);
  printf("# %s\n", props.deviceName);
  Window a = { 0 }, b = { 0 };
  window(&a);
  window(&b);
  VkBool32 can = 0;
  vkGetPhysicalDeviceSurfaceSupportKHR(gpu, 0, a.vk, &can);
  check(can, "wsi.support", "queue family 0 cannot present");
  VkPresentModeKHR modes[8];
  uint32_t nmodes = 8;
  OK(vkGetPhysicalDeviceSurfacePresentModesKHR(gpu, a.vk, &nmodes, modes));
  check(nmodes >= 1, "wsi.present-modes", "none");
  VkSurfaceCapabilitiesKHR caps;
  OK(vkGetPhysicalDeviceSurfaceCapabilitiesKHR(gpu, a.vk, &caps));
  uint32_t one = 1;
  VkSurfaceFormatKHR f[1];
  VkResult r = vkGetPhysicalDeviceSurfaceFormatsKHR(gpu, a.vk, &one, f);
  check(r == VK_SUCCESS || r == VK_INCOMPLETE, "wsi.formats-short-list", "result %d", r);
  VkSwapchainKHR chain = 0, other = 0;
  VkFence fence;
  VkFenceCreateInfo fi = { .sType = VK_STRUCTURE_TYPE_FENCE_CREATE_INFO };
  OK(vkCreateFence(dev, &fi, 0, &fence));
  int made = 1, counted = 1, held = 1, shown = 1, signaled = 1;
  for (uint32_t m = 0; m < nmodes; m++) {
    for (uint32_t n = 2; n <= 8 && n >= caps.minImageCount; n += 3) {
      VkSwapchainKHR old = chain;
      if (swapchain(&a, n, modes[m], 64 + 32 * n, old, &chain)) { made = 0; chain = old; continue; }
      if (old) vkDestroySwapchainKHR(dev, old, 0);
      uint32_t have = 0, index[16];
      vkGetSwapchainImagesKHR(dev, chain, &have, 0);
      VkImage images[16];
      if (have < n || have > 16) { counted = 0; continue; }
      vkGetSwapchainImagesKHR(dev, chain, &have, images);
      uint32_t got = 0;
      while (got < have) {
        VkResult q = vkAcquireNextImageKHR(dev, chain, got ? 100000000 : UINT64_MAX, 0, fence, &index[got]);
        if (q) break;
        if (vkWaitForFences(dev, 1, &fence, 1, 1000000000)) signaled = 0;
        vkResetFences(dev, 1, &fence);
        for (uint32_t k = 0; k < got; k++)
          if (index[k] == index[got]) held = 0;
        got++;
        if (got >= have - caps.minImageCount + 1) break;
      }
      for (uint32_t k = 0; k < got; k++) {
        paint(images[index[k]], (float)k / 8);
        VkResult q = present(chain, index[k]);
        if (q != VK_SUCCESS && q != VK_SUBOPTIMAL_KHR) shown = 0;
      }
      /* Each image many times over. */
      for (uint32_t k = 0; k < 3 * have; k++) {
        uint32_t at;
        if (vkAcquireNextImageKHR(dev, chain, UINT64_MAX, 0, fence, &at) > VK_SUBOPTIMAL_KHR) { shown = 0; break; }
        vkWaitForFences(dev, 1, &fence, 1, UINT64_MAX);
        vkResetFences(dev, 1, &fence);
        paint(images[at], 0.5f);
        if (present(chain, at) > VK_SUBOPTIMAL_KHR) shown = 0;
      }
      wl_display_roundtrip(display);
    }
  }
  check(made, "wsi.recreate", "a swapchain was not made");
  check(counted, "wsi.image-count", "fewer images than asked for");
  check(held, "wsi.acquire-distinct", "an image the program held was handed out again");
  check(signaled, "wsi.acquire-fence", "not signaled");
  check(shown, "wsi.present", "a present failed");
  /* "If timeout is zero and no image is available, VK_NOT_READY is returned." lavapipe crashes here, so only the
   * library under test is asked. */
  if (!strncmp(props.deviceName, "Orivon", 6)) {
  uint32_t have = 0, index[16], got = 0;
  vkGetSwapchainImagesKHR(dev, chain, &have, 0);
  VkResult q = VK_SUCCESS;
  while (got <= have && got < 16) {
    q = vkAcquireNextImageKHR(dev, chain, 0, 0, fence, &index[got]);
    if (q) break;
    vkWaitForFences(dev, 1, &fence, 1, UINT64_MAX);
    vkResetFences(dev, 1, &fence);
    got++;
  }
  check(q == VK_NOT_READY && got <= have, "wsi.acquire-none-free", "after %u of %u images: result %d", got, have, q);
  uint32_t x;
  q = vkAcquireNextImageKHR(dev, chain, 20000000, 0, fence, &x);
  check(q == VK_TIMEOUT || (q == VK_NOT_READY) || got < have, "wsi.acquire-timeout", "result %d", q);
  check(vkGetFenceStatus(dev, fence) == VK_NOT_READY || !q, "wsi.acquire-failed-fence", "signaled by an acquire that gave nothing");
  }
  VkResult q;
  /* A second window, while the first is held; then the first goes and the second stays. */
  vkResetFences(dev, 1, &fence);
  OK(swapchain(&b, 3, modes[0], 100, 0, &other));
  uint32_t at;
  q = vkAcquireNextImageKHR(dev, other, UINT64_MAX, 0, fence, &at);
  uint32_t n2 = 0;
  VkImage images[16];
  vkGetSwapchainImagesKHR(dev, other, &n2, 0);
  if (n2 > 16) n2 = 16;
  vkGetSwapchainImagesKHR(dev, other, &n2, images);
  vkWaitForFences(dev, 1, &fence, 1, UINT64_MAX);
  vkDestroySwapchainKHR(dev, chain, 0);
  vkDestroySurfaceKHR(instance, a.vk, 0);
  paint(images[at], 1);
  VkResult p = present(other, at);
  check(!q && !p, "wsi.two-windows", "acquire %d present %d", q, p);
  VkSwapchainKHR next = 0;
  VkResult n3 = swapchain(&b, 2, modes[0], 1, other, &next);
  check(!n3, "wsi.smallest-extent", "result %d", n3);
  OK(vkDeviceWaitIdle(dev));
  vkDestroySwapchainKHR(dev, other, 0);
  if (!n3) vkDestroySwapchainKHR(dev, next, 0);
  vkDestroySurfaceKHR(instance, b.vk, 0);
  vkDestroyFence(dev, fence, 0);
  vkDestroyCommandPool(dev, pool, 0);
  vkDestroyDevice(dev, 0);
  vkDestroyInstance(instance, 0);
  wl_display_roundtrip(display);
  check(!wl_display_get_error(display), "wsi.no-protocol-error", "%d", wl_display_get_error(display));
  return done();
}
