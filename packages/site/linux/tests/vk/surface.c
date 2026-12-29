/* A window's surface is destroyed while the display still holds its last frame, which comes back afterwards. */
#include "native/driver.h"
#include "native/display.h"

int main(void) {
  struct wl_surface *window;
  struct wl_display *display = open_display(&window);
  open_device();
  VkSurfaceKHR surface;
  VkSwapchainKHR chain;
  assert(!vkCreateWaylandSurfaceKHR(0, &(VkWaylandSurfaceCreateInfoKHR){ .display = display, .surface = window }, 0, &surface));
  assert(!vkCreateSwapchainKHR(device, &(VkSwapchainCreateInfoKHR){ .surface = surface, .minImageCount = 2, .imageFormat = VK_FORMAT_B8G8R8A8_UNORM, .imageExtent = { 8, 8 },
    .presentMode = VK_PRESENT_MODE_FIFO_KHR }, 0, &chain));
  assert(!vkQueuePresentKHR(queue, &(VkPresentInfoKHR){ .swapchainCount = 1, .pSwapchains = &chain, .pImageIndices = (uint32_t[]){ 0 } }));
  wl_display_roundtrip(display);
  vkDestroySwapchainKHR(device, chain, 0);
  vkDestroySurfaceKHR(0, surface, 0);
  wl_surface_destroy(window);
  CHECK("the program goes on after its window is gone", wl_display_roundtrip(display) >= 0 && wl_display_roundtrip(display) >= 0);
  return failed;
}
