// Storage buffers, push constants a uniform buffer cannot hold, a workgroup size set by a constant,
// vkCmdFillBuffer, a buffer copy and a readback.
#include "vkt.h"
#include "shaders.h"

#define N 4096

int main(void) {
  vkt_open(0, 0);
  static uint32_t in[N];
  for (int i = 0; i < N; i++) in[i] = (uint32_t)i * 7;
  struct buffer a = vkt_buffer(sizeof in, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, HOST, in);
  struct buffer b = vkt_buffer(sizeof in, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT | VK_BUFFER_USAGE_TRANSFER_SRC_BIT | VK_BUFFER_USAGE_TRANSFER_DST_BIT, VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT, 0);
  struct buffer back = vkt_buffer(sizeof in, VK_BUFFER_USAGE_TRANSFER_DST_BIT, HOST, 0);
  VkDescriptorSetLayoutBinding bindings[2] = { { 0, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, VK_SHADER_STAGE_COMPUTE_BIT, 0 }, { 1, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, VK_SHADER_STAGE_COMPUTE_BIT, 0 } };
  VkDescriptorSetLayoutCreateInfo dlc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = 2, .pBindings = bindings };
  VkDescriptorSetLayout set_layout;
  CHECK(vkCreateDescriptorSetLayout(device, &dlc, 0, &set_layout));
  VkPushConstantRange push = { VK_SHADER_STAGE_COMPUTE_BIT, 0, 16 };
  VkPipelineLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = 1, .pSetLayouts = &set_layout, .pushConstantRangeCount = 1, .pPushConstantRanges = &push };
  VkPipelineLayout layout;
  CHECK(vkCreatePipelineLayout(device, &lc, 0, &layout));
  uint32_t size = 64;
  VkSpecializationMapEntry entry = { 0, 0, 4 };
  VkSpecializationInfo spec = { 1, &entry, sizeof size, &size };
  VkComputePipelineCreateInfo pc = { .sType = VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO,
    .stage = { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_COMPUTE_BIT,
               .module = vkt_shader(double_comp_spv, sizeof double_comp_spv), .pName = "main", .pSpecializationInfo = &spec }, .layout = layout };
  VkPipeline pipeline;
  CHECK(vkCreateComputePipelines(device, 0, 1, &pc, 0, &pipeline));
  VkDescriptorPoolSize sizes = { VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 2 };
  VkDescriptorPoolCreateInfo dpc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 1, .poolSizeCount = 1, .pPoolSizes = &sizes };
  VkDescriptorPool dp;
  CHECK(vkCreateDescriptorPool(device, &dpc, 0, &dp));
  VkDescriptorSetAllocateInfo dai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = dp, .descriptorSetCount = 1, .pSetLayouts = &set_layout };
  VkDescriptorSet set;
  CHECK(vkAllocateDescriptorSets(device, &dai, &set));
  VkDescriptorBufferInfo bi[2] = { { a.b, 0, VK_WHOLE_SIZE }, { b.b, 0, VK_WHOLE_SIZE } };
  VkWriteDescriptorSet w = { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = set, .descriptorCount = 2, .descriptorType = VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, .pBufferInfo = bi };
  vkUpdateDescriptorSets(device, 1, &w, 0, 0);
  VkCommandBuffer c = vkt_begin();
  vkCmdFillBuffer(c, b.b, 0, VK_WHOLE_SIZE, 0);
  VkMemoryBarrier barrier = { .sType = VK_STRUCTURE_TYPE_MEMORY_BARRIER, .srcAccessMask = VK_ACCESS_MEMORY_WRITE_BIT, .dstAccessMask = VK_ACCESS_MEMORY_READ_BIT };
  vkCmdPipelineBarrier(c, VK_PIPELINE_STAGE_ALL_COMMANDS_BIT, VK_PIPELINE_STAGE_ALL_COMMANDS_BIT, 0, 1, &barrier, 0, 0, 0, 0);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_COMPUTE, pipeline);
  vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_COMPUTE, layout, 0, 1, &set, 0, 0);
  struct { uint32_t add; float arr[3]; } constants = { 5, { 1, 2, 3 } };
  vkCmdPushConstants(c, layout, VK_SHADER_STAGE_COMPUTE_BIT, 0, sizeof constants, &constants);
  vkCmdDispatch(c, N / 64 - 1, 1, 1);
  vkCmdPipelineBarrier(c, VK_PIPELINE_STAGE_ALL_COMMANDS_BIT, VK_PIPELINE_STAGE_ALL_COMMANDS_BIT, 0, 1, &barrier, 0, 0, 0, 0);
  VkBufferCopy copy = { 0, 0, sizeof in };
  vkCmdCopyBuffer(c, b.b, back.b, 1, &copy);
  vkt_run(c);
  const uint32_t *out = back.map;
  uint32_t sum = 0;
  for (int i = 0; i < N; i++) sum = sum * 31 + out[i];
  fprintf(stderr, "compute: out[0]=%u out[1]=%u out[%d]=%u out[%d]=%u hash=%08x\n", out[0], out[1], N - 65, out[N - 65], N - 1, out[N - 1], sum);
  fprintf(stderr, "done\n");
  return 0;
}
