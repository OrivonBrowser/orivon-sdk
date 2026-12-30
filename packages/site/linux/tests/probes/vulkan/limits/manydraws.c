// A command buffer of 400000 draws of one vertex buffer and index buffer in turn, as a program without
// multiDrawIndirect records its indirect draws one at a time: it records, and vkEndCommandBuffer says so.
#include <stdio.h>
#include <stdlib.h>
#include <vulkan/vulkan.h>
#include "vkt.h"

int main(void) {
  vkt_open(0, 0);
  struct buffer vertices = vkt_buffer(64, VK_BUFFER_USAGE_VERTEX_BUFFER_BIT, HOST, 0), indices = vkt_buffer(64, VK_BUFFER_USAGE_INDEX_BUFFER_BIT, HOST, 0);
  struct buffer args = vkt_buffer(20 * 400000, VK_BUFFER_USAGE_INDIRECT_BUFFER_BIT, HOST, 0);
  VkCommandBuffer c = vkt_begin();
  VkDeviceSize zero = 0;
  for (int i = 0; i < 400000; i++) {
    vkCmdBindVertexBuffers(c, 0, 1, &vertices.b, &zero);
    vkCmdBindIndexBuffer(c, indices.b, 0, VK_INDEX_TYPE_UINT32);
    vkCmdDrawIndexedIndirect(c, args.b, 20 * (VkDeviceSize)i, 1, 20);
  }
  VkResult r = vkEndCommandBuffer(c);
  printf("%s manydraws.record %d\n", r ? "not ok" : "ok", r);
  return 0;
}
