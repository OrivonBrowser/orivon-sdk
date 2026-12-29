// Pipelines past the display's bound: vkCreateComputePipelines says there is no more, and the program goes on.
#include <stdio.h>
#include <stdlib.h>
#include <vulkan/vulkan.h>
#include "vkt.h"

int main(void) {
  vkt_open(0, 0);
  /* A compute shader that does nothing. */
  static const uint32_t code[] = { 0x07230203, 0x00010000, 0, 5, 0, 0x00020011, 1, 0x0003000e, 0, 1,
    0x0005000f, 5, 3, 0x6e69616d, 0, 0x00060010, 3, 17, 1, 1, 1, 0x00020013, 1, 0x00030021, 2, 1,
    0x00050036, 1, 3, 0, 2, 0x000200f8, 4, 0x000100fd, 0x00010038 };
  VkShaderModuleCreateInfo sm = { .sType = VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO, .codeSize = sizeof code, .pCode = code };
  VkShaderModule module;
  CHECK(vkCreateShaderModule(device, &sm, 0, &module));
  VkPipelineLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO };
  VkPipelineLayout layout;
  CHECK(vkCreatePipelineLayout(device, &lc, 0, &layout));
  VkComputePipelineCreateInfo pc = { .sType = VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO, .layout = layout,
    .stage = { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_COMPUTE_BIT, .module = module, .pName = "main" } };
  static VkPipeline many[17000];
  int made = 0;
  VkResult last = VK_SUCCESS;
  while (made < 17000 && !(last = vkCreateComputePipelines(device, 0, 1, &pc, 0, &many[made]))) made++;
  printf("%s manypipelines.asked created %d then %d\n", !last || last == VK_ERROR_OUT_OF_DEVICE_MEMORY ? "ok" : "not ok", made, last);
  if (made) vkDestroyPipeline(device, many[--made], 0);
  VkPipeline again;
  VkResult r = vkCreateComputePipelines(device, 0, 1, &pc, 0, &again);
  printf("%s manypipelines.goeson %d\n", r ? "not ok" : "ok", r);
  return 0;
}
