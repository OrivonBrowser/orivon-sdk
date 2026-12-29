// A draw that asks for more vertices than its buffer holds, as programs do on drivers that let it pass: what is there
// is drawn, and the device goes on.
#include "vkt.h"
#include "draw.h"
#include "shaders.h"

int main(void) {
  vkt_open(0, 0);
  struct pass p = vkt_pass(128, 128, 0);
  VkPipelineLayout layout;
  VkPipelineLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO };
  CHECK(vkCreatePipelineLayout(device, &lc, 0, &layout));
  VkVertexInputBindingDescription vbd = { 0, 20, VK_VERTEX_INPUT_RATE_VERTEX };
  VkVertexInputAttributeDescription attributes[2] = { { 0, 0, VK_FORMAT_R32G32_SFLOAT, 0 }, { 1, 0, VK_FORMAT_R32G32B32_SFLOAT, 8 } };
  VkPipelineVertexInputStateCreateInfo input = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO,
    .vertexBindingDescriptionCount = 1, .pVertexBindingDescriptions = &vbd, .vertexAttributeDescriptionCount = 2, .pVertexAttributeDescriptions = attributes };
  VkPipeline pipeline = vkt_pipeline(p.pass, layout, vkt_shader(big_vert_spv, sizeof big_vert_spv),
    vkt_shader(triangle_frag_spv, sizeof triangle_frag_spv), 0, &input, VK_CULL_MODE_NONE, 0, 0);
  /* Three vertices in the buffer; the memory behind it is longer and holds zeros. */
  const float three[15] = { 0, -0.7f, 1, 0, 0, 0.7f, 0.6f, 0, 1, 0, -0.6f, 0.5f, 0, 0, 1 };
  VkBuffer buffer;
  VkDeviceMemory memory;
  VkBufferCreateInfo bc = { .sType = VK_STRUCTURE_TYPE_BUFFER_CREATE_INFO, .size = sizeof three, .usage = VK_BUFFER_USAGE_VERTEX_BUFFER_BIT };
  CHECK(vkCreateBuffer(device, &bc, 0, &buffer));
  VkMemoryRequirements need;
  vkGetBufferMemoryRequirements(device, buffer, &need);
  VkMemoryAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = 65536, .memoryTypeIndex = vkt_type(need.memoryTypeBits, HOST) };
  CHECK(vkAllocateMemory(device, &ai, 0, &memory));
  void *map;
  CHECK(vkMapMemory(device, memory, 0, VK_WHOLE_SIZE, 0, &map));
  memset(map, 0, 65536);
  memcpy(map, three, sizeof three);
  CHECK(vkBindBufferMemory(device, buffer, memory, 0));
  for (int frame = 0; frame < 2; frame++) {
    VkCommandBuffer c = vkt_begin();
    vkt_render(c, &p);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, pipeline);
    VkDeviceSize zero = 0;
    vkCmdBindVertexBuffers(c, 0, 1, &buffer, &zero);
    vkCmdDraw(c, frame == 0 ? 9 : 3, 1, 0, 0);
    vkCmdEndRenderPass(c);
    vkt_run(c);
  }
  vkt_picture("past", p.color.i, 128, 128);
  fprintf(stderr, "done\n");
  return 0;
}
