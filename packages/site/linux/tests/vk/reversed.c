// A viewport whose depth runs from 1 to 0: the triangle with the larger z is the nearer one.
#include "vkt.h"
#include "draw.h"
#include "shaders.h"

int main(void) {
  vkt_open(0, 0);
  struct pass p = vkt_pass(128, 128, 1);
  VkPipelineLayout layout;
  VkPipelineLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO };
  CHECK(vkCreatePipelineLayout(device, &lc, 0, &layout));
  VkPipeline pipeline = vkt_pipeline(p.pass, layout, vkt_shader(reversed_vert_spv, sizeof reversed_vert_spv),
    vkt_shader(triangle_frag_spv, sizeof triangle_frag_spv), 0, 0, VK_CULL_MODE_NONE, 1, 0);
  VkCommandBuffer c = vkt_begin();
  vkt_render(c, &p);
  VkViewport v = { 0, 0, 128, 128, 1, 0 };
  vkCmdSetViewport(c, 0, 1, &v);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, pipeline);
  vkCmdDraw(c, 6, 1, 0, 0);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  vkt_picture("reversed", p.color.i, 128, 128);
  fprintf(stderr, "done\n");
  return 0;
}
