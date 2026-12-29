// Compute that reads one part of a buffer and writes another, as a program that suballocates does; the same part
// bound twice; and dynamic offsets into one buffer. One line a case: what the written part then holds.
#include "vkt.h"
#include "shaders.h"

static struct buffer big;
/* Where the dispatch reads its workgroup counts, in the same buffer; 0 for a plain dispatch. */
static VkDeviceSize counts;
static VkDescriptorSet set_of(VkDescriptorSetLayout sl, VkDescriptorType t0, VkDescriptorType t1, VkDeviceSize at0, VkDeviceSize at1) {
  VkDescriptorPoolSize sizes[2] = { { t0, 1 }, { t1, 1 } };
  VkDescriptorPoolCreateInfo dpc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 1, .poolSizeCount = 2, .pPoolSizes = sizes };
  VkDescriptorPool dp; CHECK(vkCreateDescriptorPool(device, &dpc, 0, &dp));
  VkDescriptorSetAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = dp, .descriptorSetCount = 1, .pSetLayouts = &sl };
  VkDescriptorSet s; CHECK(vkAllocateDescriptorSets(device, &ai, &s));
  VkDescriptorBufferInfo bi[2] = { { big.b, at0, 32 }, { big.b, at1, 32 } };
  VkWriteDescriptorSet w[2] = {
    { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = s, .dstBinding = 0, .descriptorCount = 1, .descriptorType = t0, .pBufferInfo = &bi[0] },
    { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = s, .dstBinding = 1, .descriptorCount = 1, .descriptorType = t1, .pBufferInfo = &bi[1] } };
  vkUpdateDescriptorSets(device, 2, w, 0, 0);
  return s;
}

/* Dispatches `times`, the sets taken in turn, and prints the eight words at `at`. */
static void run(const char *id, const uint32_t *code, size_t bytes, VkDescriptorType t0, VkDescriptorType t1,
                const VkDeviceSize (*places)[2], int times, const uint32_t *offsets, VkDeviceSize at) {
  uint32_t *words = big.map;
  for (int i = 0; i < 512; i++) words[i] = (uint32_t)i;
  if (counts) words[counts / 4] = words[counts / 4 + 1] = words[counts / 4 + 2] = 1;
  printf("begin %s\n", id); fflush(stdout);
  VkDescriptorSetLayoutBinding b[2] = { { 0, t0, 1, VK_SHADER_STAGE_COMPUTE_BIT, 0 }, { 1, t1, 1, VK_SHADER_STAGE_COMPUTE_BIT, 0 } };
  VkDescriptorSetLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = 2, .pBindings = b };
  VkDescriptorSetLayout sl; CHECK(vkCreateDescriptorSetLayout(device, &lc, 0, &sl));
  VkPipelineLayoutCreateInfo pl = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = 1, .pSetLayouts = &sl };
  VkPipelineLayout layout; CHECK(vkCreatePipelineLayout(device, &pl, 0, &layout));
  VkComputePipelineCreateInfo pc = { .sType = VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO, .layout = layout,
    .stage = { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_COMPUTE_BIT, .module = vkt_shader(code, bytes), .pName = "main" } };
  VkPipeline p; CHECK(vkCreateComputePipelines(device, 0, 1, &pc, 0, &p));
  VkCommandBuffer c = vkt_begin();
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_COMPUTE, p);
  VkMemoryBarrier barrier = { .sType = VK_STRUCTURE_TYPE_MEMORY_BARRIER, .srcAccessMask = VK_ACCESS_SHADER_WRITE_BIT, .dstAccessMask = VK_ACCESS_SHADER_READ_BIT };
  uint32_t dynamic = (t0 == VK_DESCRIPTOR_TYPE_STORAGE_BUFFER_DYNAMIC) + (t1 == VK_DESCRIPTOR_TYPE_STORAGE_BUFFER_DYNAMIC);
  for (int i = 0; i < times; i++) {
    VkDescriptorSet s = set_of(sl, t0, t1, places[i][0], places[i][1]);
    vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_COMPUTE, layout, 0, 1, &s, dynamic, offsets);
    if (counts) vkCmdDispatchIndirect(c, big.b, counts);
    else vkCmdDispatch(c, 1, 1, 1);
    vkCmdPipelineBarrier(c, VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT, VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT, 0, 1, &barrier, 0, 0, 0, 0);
  }
  CHECK(vkEndCommandBuffer(c));
  VkSubmitInfo si = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &c };
  VkResult r = vkQueueSubmit(queue, 1, &si, 0);
  if (!r) r = vkQueueWaitIdle(queue);
  printf("case %s", id);
  if (r) printf(" result %d", r);
  for (int i = 0; i < 8; i++) printf(" %u", words[at / 4 + i]);
  printf("\n"); fflush(stdout);
}
/* One image sampled and written by the same dispatch: the program's own to order, which WebGPU cannot. */
static void same_image(const char *id) {
  printf("begin %s\n", id); fflush(stdout);
  struct image im = vkt_image(VK_FORMAT_R8G8B8A8_UNORM, 8, 1, 1, VK_IMAGE_USAGE_SAMPLED_BIT | VK_IMAGE_USAGE_STORAGE_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
  VkSamplerCreateInfo sc = { .sType = VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO };
  VkSampler sampler; CHECK(vkCreateSampler(device, &sc, 0, &sampler));
  VkDescriptorSetLayoutBinding b[2] = { { 0, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 1, VK_SHADER_STAGE_COMPUTE_BIT, 0 }, { 1, VK_DESCRIPTOR_TYPE_STORAGE_IMAGE, 1, VK_SHADER_STAGE_COMPUTE_BIT, 0 } };
  VkDescriptorSetLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = 2, .pBindings = b };
  VkDescriptorSetLayout sl; CHECK(vkCreateDescriptorSetLayout(device, &lc, 0, &sl));
  VkDescriptorPoolSize sizes[2] = { { b[0].descriptorType, 1 }, { b[1].descriptorType, 1 } };
  VkDescriptorPoolCreateInfo dpc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 1, .poolSizeCount = 2, .pPoolSizes = sizes };
  VkDescriptorPool dp; CHECK(vkCreateDescriptorPool(device, &dpc, 0, &dp));
  VkDescriptorSetAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = dp, .descriptorSetCount = 1, .pSetLayouts = &sl };
  VkDescriptorSet s; CHECK(vkAllocateDescriptorSets(device, &ai, &s));
  VkDescriptorImageInfo ii = { sampler, im.v, VK_IMAGE_LAYOUT_GENERAL };
  VkWriteDescriptorSet w[2];
  for (int i = 0; i < 2; i++) w[i] = (VkWriteDescriptorSet){ .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = s, .dstBinding = i, .descriptorCount = 1, .descriptorType = b[i].descriptorType, .pImageInfo = &ii };
  vkUpdateDescriptorSets(device, 2, w, 0, 0);
  VkPipelineLayoutCreateInfo pl = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = 1, .pSetLayouts = &sl };
  VkPipelineLayout layout; CHECK(vkCreatePipelineLayout(device, &pl, 0, &layout));
  VkComputePipelineCreateInfo pc = { .sType = VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO, .layout = layout,
    .stage = { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_COMPUTE_BIT, .module = vkt_shader(alimg_comp_spv, sizeof alimg_comp_spv), .pName = "main" } };
  VkPipeline p; CHECK(vkCreateComputePipelines(device, 0, 1, &pc, 0, &p));
  struct buffer back = vkt_buffer(32, VK_BUFFER_USAGE_TRANSFER_DST_BIT, HOST, 0);
  VkCommandBuffer c = vkt_begin();
  vkt_layout(c, im.i, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_UNDEFINED, VK_IMAGE_LAYOUT_GENERAL);
  VkClearColorValue grey = { .float32 = { 32 / 255.0f, 64 / 255.0f, 128 / 255.0f, 1 } };
  VkImageSubresourceRange all = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 1 };
  vkCmdClearColorImage(c, im.i, VK_IMAGE_LAYOUT_GENERAL, &grey, 1, &all);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_COMPUTE, p);
  vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_COMPUTE, layout, 0, 1, &s, 0, 0);
  vkCmdDispatch(c, 1, 1, 1);
  VkBufferImageCopy region = { .imageSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, .imageExtent = { 8, 1, 1 } };
  vkCmdCopyImageToBuffer(c, im.i, VK_IMAGE_LAYOUT_GENERAL, back.b, 1, &region);
  CHECK(vkEndCommandBuffer(c));
  VkSubmitInfo si = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &c };
  VkResult r = vkQueueSubmit(queue, 1, &si, 0);
  if (!r) r = vkQueueWaitIdle(queue);
  printf("case %s", id);
  if (r) printf(" result %d", r);
  for (int i = 0; i < 4; i++) printf(" %u", ((uint8_t *)back.map)[i]);
  printf("\n"); fflush(stdout);
}

#define CODE(n) n##_spv, sizeof n##_spv
#define S VK_DESCRIPTOR_TYPE_STORAGE_BUFFER
#define SD VK_DESCRIPTOR_TYPE_STORAGE_BUFFER_DYNAMIC
#define U VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER

int main(void) {
  vkt_open(0, 0);
  big = vkt_buffer(2048, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT | VK_BUFFER_USAGE_UNIFORM_BUFFER_BIT | VK_BUFFER_USAGE_INDIRECT_BUFFER_BIT, HOST, 0);
  const VkDeviceSize apart[1][2] = { { 0, 256 } }, back[2][2] = { { 0, 256 }, { 256, 512 } }, same[1][2] = { { 256, 256 } }, pong[2][2] = { { 0, 256 }, { 256, 0 } };
  const uint32_t off[2] = { 256, 512 };
  run("alias.rw.apart", CODE(al2_comp), S, S, apart, 1, 0, 256);
  run("alias.readonly.apart", CODE(al_comp), S, S, apart, 1, 0, 256);
  run("alias.readonly.chain", CODE(al_comp), S, S, back, 2, 0, 512);
  run("alias.readonly.pingpong", CODE(al_comp), S, S, pong, 2, 0, 0);
  run("alias.uniform.apart", CODE(alu_comp), U, S, apart, 1, 0, 256);
  run("alias.dynamic.apart", CODE(al_comp), SD, SD, (const VkDeviceSize[1][2]){ { 0, 0 } }, 1, off, 512);
  run("alias.same", CODE(al2_comp), S, S, same, 1, 0, 256);
  run("alias.same.readonly", CODE(al_comp), S, S, same, 1, 0, 256);
  counts = 1024;
  run("alias.indirect.ofWrittenBuffer", CODE(al_comp), S, S, back, 2, 0, 512);
  counts = 0;
  same_image("alias.image.same");
  run("alias.after", CODE(al_comp), S, S, apart, 1, 0, 256);
  return 0;
}
