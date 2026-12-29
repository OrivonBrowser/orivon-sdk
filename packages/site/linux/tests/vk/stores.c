// What a program writes in its mapped storage buffers while a submit is under way stays written: in the one the shader
// only reads, and in the part of the other that the shader does not write.
#include "vkt.h"
#include "shaders.h"

#define N 16384

int main(void) {
  vkt_open(0, 0);
  struct buffer in = vkt_buffer(N * 4, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, HOST, 0), out = vkt_buffer(N * 4, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, HOST, 0);
  uint32_t *a = in.map, *b = out.map;
  for (uint32_t i = 0; i < N; i++) a[i] = i, b[i] = 7;
  VkDescriptorSetLayoutBinding bindings[2] = { { 0, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, VK_SHADER_STAGE_COMPUTE_BIT, 0 }, { 1, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, VK_SHADER_STAGE_COMPUTE_BIT, 0 } };
  VkDescriptorSetLayoutCreateInfo dlc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = 2, .pBindings = bindings };
  VkDescriptorSetLayout set_layout;
  CHECK(vkCreateDescriptorSetLayout(device, &dlc, 0, &set_layout));
  VkPipelineLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = 1, .pSetLayouts = &set_layout };
  VkPipelineLayout layout;
  CHECK(vkCreatePipelineLayout(device, &lc, 0, &layout));
  VkComputePipelineCreateInfo pc = { .sType = VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO, .layout = layout,
    .stage = { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_COMPUTE_BIT, .module = vkt_shader(stores_comp_spv, sizeof stores_comp_spv), .pName = "main" } };
  VkPipeline pipeline;
  CHECK(vkCreateComputePipelines(device, 0, 1, &pc, 0, &pipeline));
  VkDescriptorPoolSize sizes = { VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 2 };
  VkDescriptorPoolCreateInfo dpc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 1, .poolSizeCount = 1, .pPoolSizes = &sizes };
  VkDescriptorPool dp;
  CHECK(vkCreateDescriptorPool(device, &dpc, 0, &dp));
  VkDescriptorSetAllocateInfo dai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = dp, .descriptorSetCount = 1, .pSetLayouts = &set_layout };
  VkDescriptorSet set;
  CHECK(vkAllocateDescriptorSets(device, &dai, &set));
  VkDescriptorBufferInfo bi[2] = { { in.b, 0, VK_WHOLE_SIZE }, { out.b, 0, VK_WHOLE_SIZE } };
  VkWriteDescriptorSet w = { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = set, .descriptorCount = 2, .descriptorType = VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, .pBufferInfo = bi };
  vkUpdateDescriptorSets(device, 1, &w, 0, 0);
  VkCommandBuffer c = vkt_begin();
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_COMPUTE, pipeline);
  vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_COMPUTE, layout, 0, 1, &set, 0, 0);
  vkCmdDispatch(c, 4, 1, 1);
  CHECK(vkEndCommandBuffer(c));
  VkFence f;
  VkFenceCreateInfo fc = { .sType = VK_STRUCTURE_TYPE_FENCE_CREATE_INFO };
  CHECK(vkCreateFence(device, &fc, 0, &f));
  VkSubmitInfo si = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &c };
  CHECK(vkQueueSubmit(queue, 1, &si, f));
  /* A call with an answer: what was sent before it is done with. The parts written now are no part of the submit. */
  vkt_shader(stores_comp_spv, sizeof stores_comp_spv);
  a[9000] = 55;
  b[10000] = 123;
  CHECK(vkWaitForFences(device, 1, &f, VK_TRUE, 30000000000ull));
  fprintf(stderr, "stores: dst[0]=%u dst[255]=%u, written by the program: dst[10000]=%u src[9000]=%u\n", b[0], b[255], b[10000], a[9000]);
  fprintf(stderr, "done\n");
  return 0;
}
