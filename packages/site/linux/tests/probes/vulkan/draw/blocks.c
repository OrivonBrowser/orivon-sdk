// Buffers bound with the size the block has in C, which WGSL rounds up; a uniform block whose layout makes the
// translator use a storage binding; a 1D array image. One line a case.
#include "vkt.h"
#include "shaders.h"

static void dispatch(const char *id, const uint32_t *code, size_t bytes, uint32_t n, const VkDescriptorType *types, const VkDescriptorBufferInfo *at, const uint32_t *out) {
  printf("begin %s\n", id); fflush(stdout);
  VkDescriptorSetLayoutBinding b[4];
  VkDescriptorPoolSize sizes[4];
  for (uint32_t i = 0; i < n; i++) { b[i] = (VkDescriptorSetLayoutBinding){ i, types[i], 1, VK_SHADER_STAGE_COMPUTE_BIT, 0 }; sizes[i] = (VkDescriptorPoolSize){ types[i], 1 }; }
  VkDescriptorSetLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = n, .pBindings = b };
  VkDescriptorSetLayout sl; CHECK(vkCreateDescriptorSetLayout(device, &lc, 0, &sl));
  VkDescriptorPoolCreateInfo dpc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 1, .poolSizeCount = n, .pPoolSizes = sizes };
  VkDescriptorPool dp; CHECK(vkCreateDescriptorPool(device, &dpc, 0, &dp));
  VkDescriptorSetAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = dp, .descriptorSetCount = 1, .pSetLayouts = &sl };
  VkDescriptorSet s; CHECK(vkAllocateDescriptorSets(device, &ai, &s));
  VkWriteDescriptorSet w[4];
  for (uint32_t i = 0; i < n; i++) w[i] = (VkWriteDescriptorSet){ .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = s, .dstBinding = i, .descriptorCount = 1, .descriptorType = types[i], .pBufferInfo = &at[i] };
  vkUpdateDescriptorSets(device, n, w, 0, 0);
  VkPipelineLayoutCreateInfo pl = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = 1, .pSetLayouts = &sl };
  VkPipelineLayout layout; CHECK(vkCreatePipelineLayout(device, &pl, 0, &layout));
  VkComputePipelineCreateInfo pc = { .sType = VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO, .layout = layout,
    .stage = { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_COMPUTE_BIT, .module = vkt_shader(code, bytes), .pName = "main" } };
  VkPipeline p; CHECK(vkCreateComputePipelines(device, 0, 1, &pc, 0, &p));
  VkCommandBuffer c = vkt_begin();
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_COMPUTE, p);
  vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_COMPUTE, layout, 0, 1, &s, 0, 0);
  vkCmdDispatch(c, 1, 1, 1);
  CHECK(vkEndCommandBuffer(c));
  VkSubmitInfo si = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &c };
  VkResult r = vkQueueSubmit(queue, 1, &si, 0);
  if (!r) r = vkQueueWaitIdle(queue);
  printf("case %s", id);
  if (r) printf(" result %d", r);
  for (int i = 0; i < 4; i++) printf(" %u", out[i]);
  printf("\n"); fflush(stdout);
}

static void array_1d(const char *id) {
  printf("begin %s\n", id); fflush(stdout);
  VkImageCreateInfo ic = { .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .imageType = VK_IMAGE_TYPE_1D, .format = VK_FORMAT_R8G8B8A8_UNORM, .extent = { 4, 1, 1 },
    .mipLevels = 1, .arrayLayers = 3, .samples = 1, .usage = VK_IMAGE_USAGE_SAMPLED_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT };
  VkImage im; CHECK(vkCreateImage(device, &ic, 0, &im));
  VkMemoryRequirements mr; vkGetImageMemoryRequirements(device, im, &mr);
  VkMemoryAllocateInfo ma = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = mr.size, .memoryTypeIndex = vkt_type(mr.memoryTypeBits, VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT) };
  VkDeviceMemory m; CHECK(vkAllocateMemory(device, &ma, 0, &m)); CHECK(vkBindImageMemory(device, im, m, 0));
  struct buffer up = vkt_buffer(48, VK_BUFFER_USAGE_TRANSFER_SRC_BIT, HOST, 0), back = vkt_buffer(48, VK_BUFFER_USAGE_TRANSFER_DST_BIT, HOST, 0);
  for (int i = 0; i < 48; i++) ((uint8_t *)up.map)[i] = (uint8_t)(i * 5);
  VkCommandBuffer c = vkt_begin();
  VkImageMemoryBarrier to = { .sType = VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER, .dstAccessMask = VK_ACCESS_TRANSFER_WRITE_BIT, .newLayout = VK_IMAGE_LAYOUT_GENERAL,
    .srcQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED, .dstQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED, .image = im, .subresourceRange = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 3 } };
  vkCmdPipelineBarrier(c, VK_PIPELINE_STAGE_ALL_COMMANDS_BIT, VK_PIPELINE_STAGE_ALL_COMMANDS_BIT, 0, 0, 0, 0, 0, 1, &to);
  VkBufferImageCopy region = { .imageSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 3 }, .imageExtent = { 4, 1, 1 } };
  vkCmdCopyBufferToImage(c, up.b, im, VK_IMAGE_LAYOUT_GENERAL, 1, &region);
  vkCmdCopyImageToBuffer(c, im, VK_IMAGE_LAYOUT_GENERAL, back.b, 1, &region);
  CHECK(vkEndCommandBuffer(c));
  VkSubmitInfo si = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &c };
  VkResult r = vkQueueSubmit(queue, 1, &si, 0);
  if (!r) r = vkQueueWaitIdle(queue);
  printf("case %s", id);
  if (r) printf(" result %d", r);
  for (int i = 0; i < 48; i += 12) printf(" %u", ((uint8_t *)back.map)[i]);
  printf("\n"); fflush(stdout);
}

/* A 1D image (of `layers`) sampled, a uniform texel buffer and a storage image: what each texel adds up to. */
static void views(const char *id, const uint32_t *code, size_t bytes, uint32_t layers) {
  printf("begin %s\n", id); fflush(stdout);
  VkImageCreateInfo ic = { .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .imageType = VK_IMAGE_TYPE_1D, .format = VK_FORMAT_R8G8B8A8_UNORM, .extent = { 4, 1, 1 },
    .mipLevels = 1, .arrayLayers = layers, .samples = 1, .usage = VK_IMAGE_USAGE_SAMPLED_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT };
  VkImage im; CHECK(vkCreateImage(device, &ic, 0, &im));
  VkMemoryRequirements mr; vkGetImageMemoryRequirements(device, im, &mr);
  VkMemoryAllocateInfo ma = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = mr.size, .memoryTypeIndex = vkt_type(mr.memoryTypeBits, VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT) };
  VkDeviceMemory m; CHECK(vkAllocateMemory(device, &ma, 0, &m)); CHECK(vkBindImageMemory(device, im, m, 0));
  VkImageViewCreateInfo vc = { .sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO, .image = im, .viewType = layers > 1 ? VK_IMAGE_VIEW_TYPE_1D_ARRAY : VK_IMAGE_VIEW_TYPE_1D,
    .format = ic.format, .subresourceRange = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, layers } };
  VkImageView view; CHECK(vkCreateImageView(device, &vc, 0, &view));
  struct image out = vkt_image(VK_FORMAT_R8G8B8A8_UNORM, 4, 1, 1, VK_IMAGE_USAGE_STORAGE_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
  uint8_t texels[64];
  for (int i = 0; i < 64; i++) texels[i] = (uint8_t)i;
  struct buffer up = vkt_buffer(48, VK_BUFFER_USAGE_TRANSFER_SRC_BIT, HOST, texels), tb = vkt_buffer(16, VK_BUFFER_USAGE_UNIFORM_TEXEL_BUFFER_BIT, HOST, texels), back = vkt_buffer(16, VK_BUFFER_USAGE_TRANSFER_DST_BIT, HOST, 0);
  VkBufferViewCreateInfo bvc = { .sType = VK_STRUCTURE_TYPE_BUFFER_VIEW_CREATE_INFO, .buffer = tb.b, .format = VK_FORMAT_R8G8B8A8_UNORM, .range = VK_WHOLE_SIZE };
  VkBufferView bv; CHECK(vkCreateBufferView(device, &bvc, 0, &bv));
  VkSamplerCreateInfo sc = { .sType = VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO };
  VkSampler sampler; CHECK(vkCreateSampler(device, &sc, 0, &sampler));
  const VkDescriptorType types[3] = { VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, VK_DESCRIPTOR_TYPE_UNIFORM_TEXEL_BUFFER, VK_DESCRIPTOR_TYPE_STORAGE_IMAGE };
  VkDescriptorSetLayoutBinding b[3];
  VkDescriptorPoolSize sizes[3];
  for (int i = 0; i < 3; i++) { b[i] = (VkDescriptorSetLayoutBinding){ i, types[i], 1, VK_SHADER_STAGE_COMPUTE_BIT, 0 }; sizes[i] = (VkDescriptorPoolSize){ types[i], 1 }; }
  VkDescriptorSetLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = 3, .pBindings = b };
  VkDescriptorSetLayout sl; CHECK(vkCreateDescriptorSetLayout(device, &lc, 0, &sl));
  VkDescriptorPoolCreateInfo dpc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 1, .poolSizeCount = 3, .pPoolSizes = sizes };
  VkDescriptorPool dp; CHECK(vkCreateDescriptorPool(device, &dpc, 0, &dp));
  VkDescriptorSetAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = dp, .descriptorSetCount = 1, .pSetLayouts = &sl };
  VkDescriptorSet s; CHECK(vkAllocateDescriptorSets(device, &ai, &s));
  VkDescriptorImageInfo si1 = { sampler, view, VK_IMAGE_LAYOUT_GENERAL }, si2 = { 0, out.v, VK_IMAGE_LAYOUT_GENERAL };
  VkWriteDescriptorSet w[3];
  for (int i = 0; i < 3; i++) w[i] = (VkWriteDescriptorSet){ .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = s, .dstBinding = i, .descriptorCount = 1, .descriptorType = types[i] };
  w[0].pImageInfo = &si1; w[1].pTexelBufferView = &bv; w[2].pImageInfo = &si2;
  vkUpdateDescriptorSets(device, 3, w, 0, 0);
  VkPipelineLayoutCreateInfo pl = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = 1, .pSetLayouts = &sl };
  VkPipelineLayout layout; CHECK(vkCreatePipelineLayout(device, &pl, 0, &layout));
  VkComputePipelineCreateInfo pc = { .sType = VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO, .layout = layout,
    .stage = { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_COMPUTE_BIT, .module = vkt_shader(code, bytes), .pName = "main" } };
  VkPipeline p;
  VkResult made = vkCreateComputePipelines(device, 0, 1, &pc, 0, &p);
  if (made) { printf("case %s pipeline result %d\n", id, made); return; }
  VkCommandBuffer c = vkt_begin();
  VkImageMemoryBarrier to[2];
  for (int i = 0; i < 2; i++) to[i] = (VkImageMemoryBarrier){ .sType = VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER, .newLayout = VK_IMAGE_LAYOUT_GENERAL,
    .srcQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED, .dstQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED, .image = i ? out.i : im, .subresourceRange = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, i ? 1 : layers } };
  vkCmdPipelineBarrier(c, VK_PIPELINE_STAGE_ALL_COMMANDS_BIT, VK_PIPELINE_STAGE_ALL_COMMANDS_BIT, 0, 0, 0, 0, 0, 2, to);
  VkBufferImageCopy from = { .imageSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, layers }, .imageExtent = { 4, 1, 1 } };
  vkCmdCopyBufferToImage(c, up.b, im, VK_IMAGE_LAYOUT_GENERAL, 1, &from);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_COMPUTE, p);
  vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_COMPUTE, layout, 0, 1, &s, 0, 0);
  vkCmdDispatch(c, 1, 1, 1);
  VkBufferImageCopy region = { .imageSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, .imageExtent = { 4, 1, 1 } };
  vkCmdCopyImageToBuffer(c, out.i, VK_IMAGE_LAYOUT_GENERAL, back.b, 1, &region);
  CHECK(vkEndCommandBuffer(c));
  VkSubmitInfo si = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &c };
  VkResult r = vkQueueSubmit(queue, 1, &si, 0);
  if (!r) r = vkQueueWaitIdle(queue);
  printf("case %s", id);
  if (r) printf(" result %d", r);
  for (int i = 0; i < 16; i += 4) printf(" %u", ((uint8_t *)back.map)[i]);
  printf("\n"); fflush(stdout);
}

int main(void) {
  vkt_open(0, 0);
  /* The uniform block at 0 (84 bytes), the ivec3 at 256 (12), the rest at 512, and 124 bytes of output at 768,
   * where the buffer ends. */
  struct buffer big = vkt_buffer(768 + 124, VK_BUFFER_USAGE_UNIFORM_BUFFER_BIT | VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, HOST, 0);
  memset(big.map, 0, 892);
  float *f = big.map; f[19] = 3; f[20] = 39;
  int32_t *three = (int32_t *)big.map + 64; three[0] = 1; three[1] = 2; three[2] = 4;
  const VkDescriptorType types[4] = { VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER };
  struct buffer small = vkt_buffer(44, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, HOST, 0), own = vkt_buffer(12, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, HOST, 0);
  int32_t *o3 = own.map; o3[0] = 1; o3[1] = 2; o3[2] = 4;
  const VkDescriptorBufferInfo parts[4] = { { big.b, 0, 84 }, { big.b, 256, 12 }, { small.b, 0, 44 }, { big.b, 768, 124 } };
  dispatch("blocks.parts", bl_comp_spv, sizeof bl_comp_spv, 4, types, parts, (uint32_t *)big.map + 192);
  const VkDescriptorBufferInfo ends[4] = { { big.b, 0, 84 }, { own.b, 0, 12 }, { small.b, 0, VK_WHOLE_SIZE }, { big.b, 768, VK_WHOLE_SIZE } };
  dispatch("blocks.wholeBuffers", bl_comp_spv, sizeof bl_comp_spv, 4, types, ends, (uint32_t *)big.map + 192);
  array_1d("image.1dArray.copy");
  views("view.1D.sampled", v1_comp_spv, sizeof v1_comp_spv, 1);
  views("view.1DArray.sampled", v2_comp_spv, sizeof v2_comp_spv, 3);
  return 0;
}
