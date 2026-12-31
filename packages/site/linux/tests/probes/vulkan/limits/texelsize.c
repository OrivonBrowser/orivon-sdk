/* What a shader is told of a uniform texel buffer's length, in each kind of texel and at lengths around the width of the
 * texture it is read through, and that the last texel is still the last. One line a length and kind. */
#include "../../../vk/vkt.h"
#include "shaders.h"

static const VkDescriptorType set_type[2] = { VK_DESCRIPTOR_TYPE_UNIFORM_TEXEL_BUFFER, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER };

static void ask(const char *name, VkFormat format, uint32_t bytes, const uint32_t *code, size_t size, uint32_t offset, uint32_t count) {
  struct buffer in = vkt_buffer(offset + (VkDeviceSize)count * bytes, VK_BUFFER_USAGE_UNIFORM_TEXEL_BUFFER_BIT, HOST, 0), out = vkt_buffer(16, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, HOST, 0);
  memset(in.map, 0, offset + (size_t)count * bytes);
  memset((char *)in.map + offset + (size_t)(count - 1) * bytes, 0x3c, bytes);
  VkBufferViewCreateInfo vi = { .sType = VK_STRUCTURE_TYPE_BUFFER_VIEW_CREATE_INFO, .buffer = in.b, .format = format, .offset = offset, .range = VK_WHOLE_SIZE };
  VkBufferView view; CHECK(vkCreateBufferView(device, &vi, 0, &view));
  VkDescriptorSetLayoutBinding b[2]; memset(b, 0, sizeof b);
  VkDescriptorPoolSize ps[2];
  for (uint32_t i = 0; i < 2; i++) {
    b[i].binding = i; b[i].descriptorType = set_type[i]; b[i].descriptorCount = 1; b[i].stageFlags = VK_SHADER_STAGE_COMPUTE_BIT;
    ps[i].type = set_type[i]; ps[i].descriptorCount = 1;
  }
  VkDescriptorSetLayoutCreateInfo li = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = 2, .pBindings = b };
  VkDescriptorSetLayout sl; CHECK(vkCreateDescriptorSetLayout(device, &li, 0, &sl));
  VkPipelineLayoutCreateInfo pli = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = 1, .pSetLayouts = &sl };
  VkPipelineLayout pl; CHECK(vkCreatePipelineLayout(device, &pli, 0, &pl));
  VkDescriptorPoolCreateInfo pi = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 1, .poolSizeCount = 2, .pPoolSizes = ps };
  VkDescriptorPool dp; CHECK(vkCreateDescriptorPool(device, &pi, 0, &dp));
  VkDescriptorSetAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = dp, .descriptorSetCount = 1, .pSetLayouts = &sl };
  VkDescriptorSet set; CHECK(vkAllocateDescriptorSets(device, &ai, &set));
  VkDescriptorBufferInfo bi = { out.b, 0, VK_WHOLE_SIZE };
  VkWriteDescriptorSet w[2] = {
    { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = set, .dstBinding = 0, .descriptorCount = 1, .descriptorType = set_type[0], .pTexelBufferView = &view },
    { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = set, .dstBinding = 1, .descriptorCount = 1, .descriptorType = set_type[1], .pBufferInfo = &bi } };
  vkUpdateDescriptorSets(device, 2, w, 0, 0);
  VkComputePipelineCreateInfo ci = { .sType = VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO, .layout = pl,
    .stage = { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_COMPUTE_BIT, .module = vkt_shader(code, size), .pName = "main" } };
  VkPipeline p; CHECK(vkCreateComputePipelines(device, 0, 1, &ci, 0, &p));
  VkCommandBuffer c = vkt_begin();
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_COMPUTE, p);
  vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_COMPUTE, pl, 0, 1, &set, 0, 0);
  vkCmdDispatch(c, 1, 1, 1);
  vkt_run(c);
  const uint32_t *got = out.map;
  printf("%s %s of %u from %u: size %u, last %s\n", got[0] == count && got[1] == 1 ? "ok" : "not ok", name, count, offset, got[0], got[1] ? "read" : "not read");
  fflush(stdout);
  vkDestroyPipeline(device, p, 0); vkDestroyBufferView(device, view, 0);
}

int main(void) {
  vkt_open(0, 0);
  const uint32_t counts[] = { 1, 2, 7, 4095, 4096, 4097, 8192, 10000, 70001 };
  for (uint32_t i = 0; i < COUNT(counts); i++) {
    ask("rgba8", VK_FORMAT_R8G8B8A8_UNORM, 4, texelsize_f_comp_spv, sizeof texelsize_f_comp_spv, 0, counts[i]);
    ask("rgba8-snorm", VK_FORMAT_R8G8B8A8_SNORM, 4, texelsize_f_comp_spv, sizeof texelsize_f_comp_spv, 256, counts[i]);
    ask("r32f", VK_FORMAT_R32_SFLOAT, 4, texelsize_f_comp_spv, sizeof texelsize_f_comp_spv, 0, counts[i]);
    ask("rgba16f", VK_FORMAT_R16G16B16A16_SFLOAT, 8, texelsize_f_comp_spv, sizeof texelsize_f_comp_spv, 512, counts[i]);
    ask("rgba32f", VK_FORMAT_R32G32B32A32_SFLOAT, 16, texelsize_f_comp_spv, sizeof texelsize_f_comp_spv, 0, counts[i]);
    ask("r8", VK_FORMAT_R8_UNORM, 1, texelsize_f_comp_spv, sizeof texelsize_f_comp_spv, 0, counts[i]);
    ask("r32u", VK_FORMAT_R32_UINT, 4, texelsize_u_comp_spv, sizeof texelsize_u_comp_spv, 0, counts[i]);
    ask("rgba16i", VK_FORMAT_R16G16B16A16_SINT, 8, texelsize_i_comp_spv, sizeof texelsize_i_comp_spv, 256, counts[i]);
  }
  puts("end");
  return 0;
}
