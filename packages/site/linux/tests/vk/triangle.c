// One triangle with a colour at each corner: which way up, which way round, and the clear colour.
#include "vkt.h"
#include "draw.h"
#include "shaders.h"

int main(void) {
  vkt_open(0, 0);
  struct pass p = vkt_pass(256, 256, 0);
  VkPipelineLayout layout;
  VkPipelineLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO };
  CHECK(vkCreatePipelineLayout(device, &lc, 0, &layout));
  VkPipeline pipeline = vkt_pipeline(p.pass, layout, vkt_shader(triangle_vert_spv, sizeof triangle_vert_spv),
    vkt_shader(triangle_frag_spv, sizeof triangle_frag_spv), 0, 0, VK_CULL_MODE_BACK_BIT, 0, 0);
  VkCommandBuffer c = vkt_begin();
  vkt_render(c, &p);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, pipeline);
  vkCmdDraw(c, 3, 1, 0, 0);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  vkt_picture("triangle", p.color.i, 256, 256);
  // A negative viewport turns the picture over, as VK_KHR_maintenance1 has it.
  c = vkt_begin();
  vkt_render(c, &p);
  VkViewport v = { 0, 256, 256, -256, 0, 1 };
  vkCmdSetViewport(c, 0, 1, &v);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, pipeline);
  VkPipelineStageFlags unused = 0;
  (void)unused;
  vkCmdDraw(c, 3, 1, 0, 0);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  vkt_picture("triangle-flipped", p.color.i, 256, 256);
  vkDeviceWaitIdle(device);
  fprintf(stderr, "done\n");
  return 0;
}
