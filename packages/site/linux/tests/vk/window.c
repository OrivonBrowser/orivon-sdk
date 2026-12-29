// The triangle into a swapchain, three frames, through VK_KHR_wayland_surface. The stand-in has no
// compositor: stand-in/wayland.c gives the surface.
#define VK_USE_PLATFORM_WAYLAND_KHR
#include "vkt.h"
#include "draw.h"
#include "shaders.h"

struct wl_display *orivon_test_display(void);
struct wl_surface *orivon_test_surface(void);

int main(void) {
  const char *extensions[] = { "VK_KHR_swapchain" };
  vkt_open(extensions, 1);
  VkWaylandSurfaceCreateInfoKHR sc = { .sType = VK_STRUCTURE_TYPE_WAYLAND_SURFACE_CREATE_INFO_KHR, .display = orivon_test_display(), .surface = orivon_test_surface() };
  VkSurfaceKHR surface;
  CHECK(vkCreateWaylandSurfaceKHR(instance, &sc, 0, &surface));
  VkSwapchainCreateInfoKHR wc = { .sType = VK_STRUCTURE_TYPE_SWAPCHAIN_CREATE_INFO_KHR, .surface = surface, .minImageCount = 3, .imageFormat = VK_FORMAT_B8G8R8A8_UNORM,
    .imageExtent = { 256, 256 }, .imageArrayLayers = 1, .imageUsage = VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT, .compositeAlpha = VK_COMPOSITE_ALPHA_OPAQUE_BIT_KHR,
    .presentMode = VK_PRESENT_MODE_FIFO_KHR, .clipped = 1 };
  VkSwapchainKHR chain;
  CHECK(vkCreateSwapchainKHR(device, &wc, 0, &chain));
  uint32_t n = 8;
  VkImage images[8];
  CHECK(vkGetSwapchainImagesKHR(device, chain, &n, images));

  VkAttachmentDescription a = { .format = VK_FORMAT_B8G8R8A8_UNORM, .samples = 1, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .storeOp = VK_ATTACHMENT_STORE_OP_STORE, .finalLayout = VK_IMAGE_LAYOUT_PRESENT_SRC_KHR };
  VkAttachmentReference color = { 0, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL };
  VkSubpassDescription sub = { .colorAttachmentCount = 1, .pColorAttachments = &color };
  VkRenderPassCreateInfo rc = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO, .attachmentCount = 1, .pAttachments = &a, .subpassCount = 1, .pSubpasses = &sub };
  struct pass p = { .w = 256, .h = 256 };
  CHECK(vkCreateRenderPass(device, &rc, 0, &p.pass));
  VkFramebuffer fbs[8];
  for (uint32_t i = 0; i < n; i++) {
    VkImageViewCreateInfo vc = { .sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO, .image = images[i], .viewType = VK_IMAGE_VIEW_TYPE_2D, .format = VK_FORMAT_B8G8R8A8_UNORM, .subresourceRange = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 1 } };
    VkImageView view;
    CHECK(vkCreateImageView(device, &vc, 0, &view));
    VkFramebufferCreateInfo fc = { .sType = VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO, .renderPass = p.pass, .attachmentCount = 1, .pAttachments = &view, .width = 256, .height = 256, .layers = 1 };
    CHECK(vkCreateFramebuffer(device, &fc, 0, &fbs[i]));
  }
  VkPipelineLayout layout;
  VkPipelineLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO };
  CHECK(vkCreatePipelineLayout(device, &lc, 0, &layout));
  VkPipeline pipeline = vkt_pipeline(p.pass, layout, vkt_shader(triangle_vert_spv, sizeof triangle_vert_spv), vkt_shader(triangle_frag_spv, sizeof triangle_frag_spv), 0, 0, VK_CULL_MODE_BACK_BIT, 0, 0);
  VkSemaphore ready, drawn;
  VkSemaphoreCreateInfo mc = { .sType = VK_STRUCTURE_TYPE_SEMAPHORE_CREATE_INFO };
  CHECK(vkCreateSemaphore(device, &mc, 0, &ready));
  CHECK(vkCreateSemaphore(device, &mc, 0, &drawn));
  for (int frame = 0; frame < 3; frame++) {
    uint32_t index;
    CHECK(vkAcquireNextImageKHR(device, chain, UINT64_MAX, ready, 0, &index));
    p.fb = fbs[index];
    VkCommandBuffer c = vkt_begin();
    vkt_render(c, &p);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, pipeline);
    vkCmdDraw(c, 3, 1, 0, 0);
    vkCmdEndRenderPass(c);
    vkt_run(c);
    VkPresentInfoKHR pi = { .sType = VK_STRUCTURE_TYPE_PRESENT_INFO_KHR, .waitSemaphoreCount = 1, .pWaitSemaphores = &drawn, .swapchainCount = 1, .pSwapchains = &chain, .pImageIndices = &index };
    CHECK(vkQueuePresentKHR(queue, &pi));
  }
  vkDestroySwapchainKHR(device, chain, 0);
  vkDestroySurfaceKHR(instance, surface, 0);
  fprintf(stderr, "done\n");
  return 0;
}
