// Buffers past what the display holds (2 GiB): vkCreateBuffer says the device has no more, and the program goes on.
#include <stdio.h>
#include <stdlib.h>
#include <vulkan/vulkan.h>
#include "vkt.h"

int main(void) {
  vkt_open(0, 0);
  VkBuffer many[64];
  int made = 0;
  VkResult last = VK_SUCCESS;
  VkBufferCreateInfo bc = { .sType = VK_STRUCTURE_TYPE_BUFFER_CREATE_INFO, .size = 200u << 20, .usage = VK_BUFFER_USAGE_TRANSFER_DST_BIT };
  while (made < 16 && !(last = vkCreateBuffer(device, &bc, 0, &many[made]))) made++;
  printf("%s manybytes.asked created %d then %d\n", !last || last == VK_ERROR_OUT_OF_DEVICE_MEMORY ? "ok" : "not ok", made, last);
  for (int i = 0; i < made; i++) vkDestroyBuffer(device, many[i], 0);
  VkResult again = vkCreateBuffer(device, &bc, 0, &many[0]);
  /* The connection is still there: a shader module is answered by the display. */
  static const uint32_t empty[] = { 0x07230203, 0x00010000, 0, 1, 0, 0x00020011, 1, 0x0003000e, 0, 1 };
  VkShaderModuleCreateInfo sm = { .sType = VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO, .codeSize = sizeof empty, .pCode = empty };
  VkShaderModule module;
  VkResult after = vkCreateShaderModule(device, &sm, 0, &module);
  printf("%s manybytes.goeson buffer %d module %d\n", !again && !after ? "ok" : "not ok", again, after);
  return 0;
}
