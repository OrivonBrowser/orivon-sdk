/* Alpha to coverage where the render pass lacks what WebGPU asks for: a depth buffer, a colour attachment with an
 * alpha, or four samples. A query says whether any sample of a triangle of alpha 0, then of alpha 1, passed. */
#include "lib.h"

static void with(const char *id, VkFormat color, uint32_t samples) {
  if (!started(id)) return;
  struct image c0 = { 0 };
  if (color) c0 = attachment(color, samples, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
  VkAttachmentDescription a = { .format = color, .samples = samples, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .finalLayout = VK_IMAGE_LAYOUT_GENERAL };
  VkAttachmentReference ref = { 0, VK_IMAGE_LAYOUT_GENERAL };
  VkSubpassDescription sub = { .colorAttachmentCount = color ? 1 : 0, .pColorAttachments = &ref };
  VkRenderPassCreateInfo rc = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO, .attachmentCount = color ? 1 : 0, .pAttachments = &a, .subpassCount = 1, .pSubpasses = &sub };
  struct target t = { .ncolor = color ? 1 : 0, .samples = samples };
  CHECK(vkCreateRenderPass(device, &rc, 0, &t.pass));
  VkFramebufferCreateInfo fc = { .sType = VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO, .renderPass = t.pass, .attachmentCount = color ? 1 : 0, .pAttachments = &c0.v, .width = SIDE, .height = SIDE, .layers = 1 };
  CHECK(vkCreateFramebuffer(device, &fc, 0, &t.fb));
  struct state s = plain();
  s.coverage = 1, s.samples = samples, s.ncolor = t.ncolor;
  VkPipeline p = pipe_make(&t, &s);
  if (!p) { printf("case %s no-pipeline\n", id); return; }
  VkQueryPoolCreateInfo qi = { .sType = VK_STRUCTURE_TYPE_QUERY_POOL_CREATE_INFO, .queryType = VK_QUERY_TYPE_OCCLUSION, .queryCount = 2 };
  VkQueryPool q;
  CHECK(vkCreateQueryPool(device, &qi, 0, &q));
  VkCommandBuffer c = vkt_begin();
  vkCmdResetQueryPool(c, q, 0, 2);
  VkClearValue clear = { 0 };
  VkRenderPassBeginInfo bi = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO, .renderPass = t.pass, .framebuffer = t.fb, .renderArea = { { 0, 0 }, { SIDE, SIDE } }, .clearValueCount = 1, .pClearValues = &clear };
  vkCmdBeginRenderPass(c, &bi, VK_SUBPASS_CONTENTS_INLINE);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
  for (int i = 0; i < 2; i++) {
    vkCmdBeginQuery(c, q, i, 0);
    quad(c, -1, -1, 1, 1, 0, 0, 0, 1, 0, (float)i);
    vkCmdEndQuery(c, q, i);
  }
  vkCmdEndRenderPass(c);
  vkt_run(c);
  uint32_t r[2] = { 9, 9 };
  CHECK(vkGetQueryPoolResults(device, q, 0, 2, sizeof r, r, 4, VK_QUERY_RESULT_WAIT_BIT));
  printf("case %s alpha0=%s alpha1=%s\n", id, r[0] ? "yes" : "no", r[1] ? "yes" : "no");
  fflush(stdout);
}

int main(int argc, char **argv) {
  only = argc > 1 ? argv[1] : 0;
  base_setup();
  with("coverage.rgba8.4", VK_FORMAT_R8G8B8A8_UNORM, 4);
  with("coverage.rgba8.1", VK_FORMAT_R8G8B8A8_UNORM, 1);
  with("coverage.r32f.4", VK_FORMAT_R32_SFLOAT, 4);
  with("coverage.none.4", 0, 4);
  with("coverage.none.1", 0, 1);
  printf("end\n");
  return 0;
}
