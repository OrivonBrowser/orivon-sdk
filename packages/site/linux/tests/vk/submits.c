/* What the driver says to the display and when it takes a submit for done, with the test in the display's place:
 * built for this machine by native.sh, no card and no tab. */
#include "native/driver.h"

static VkCommandBuffer commands(void) {
  VkCommandBuffer c;
  assert(!vkAllocateCommandBuffers(device, &(VkCommandBufferAllocateInfo){ .commandPool = pool, .commandBufferCount = 1 }, &c));
  assert(!vkBeginCommandBuffer(c, &(VkCommandBufferBeginInfo){ 0 }));
  return c;
}
static void run(VkCommandBuffer c, VkFence f) {
  assert(!vkEndCommandBuffer(c));
  assert(!vkQueueSubmit(queue, 1, &(VkSubmitInfo){ .commandBufferCount = 1, .pCommandBuffers = &c }, f));
}
static VkBuffer buffer(uint32_t type, VkDeviceSize size, uint8_t **map) {
  VkBuffer b;
  VkDeviceMemory m;
  assert(!vkCreateBuffer(device, &(VkBufferCreateInfo){ .size = size }, 0, &b));
  assert(!vkAllocateMemory(device, &(VkMemoryAllocateInfo){ .allocationSize = size, .memoryTypeIndex = type }, 0, &m));
  assert(!vkBindBufferMemory(device, b, m, 0));
  if (map) assert(!vkMapMemory(device, m, 0, VK_WHOLE_SIZE, 0, (void **)map));
  return b;
}
static uint32_t id(VkBuffer b) { return OVK_OBJECT(ovk_buffer, b)->id; }
/* Whether the last submit sends byte `at` of the program's copy of `b`. */
static int sends(VkBuffer b, uint32_t at) {
  for (uint32_t k = 0; k < submit[1]; k++) {
    const uint32_t *u = submit + 5 + k * 4;
    if (u[0] == id(b) && at >= u[2] && at < u[2] + u[3]) return 1;
  }
  return 0;
}
/* Whether it lets the display read `b` from the program's memory. */
static int source(VkBuffer b) {
  for (uint32_t k = 0; k < submit[2]; k++) if (submit[5 + submit[1] * 4 + k * 2] == id(b)) return 1;
  return 0;
}
static void copy(VkCommandBuffer c, VkBuffer from, VkBuffer to, VkDeviceSize s, VkDeviceSize d, VkDeviceSize n) {
  vkCmdCopyBuffer(c, from, to, 1, &(VkBufferCopy){ s, d, n });
}

/* Whether the last submit asks for `b` back, and how: 1 whole, 2 only what the card changed. */
static int back(VkBuffer b) {
  for (uint32_t k = 0; k < submit[3]; k++) {
    const uint32_t *u = submit + 5 + submit[1] * 4 + submit[2] * 2 + k * 4;
    if (u[0] == id(b)) return u[2] & 1 ? 2 : 1;
  }
  return 0;
}

/* Two storage buffers bound, of which the shader writes binding 1 alone. */
static void storage(void) {
  uint8_t *in, *out;
  VkBuffer read = buffer(1, 65536, &in), written = buffer(1, 65536, &out);
  VkDescriptorSetLayout layout;
  assert(!vkCreateDescriptorSetLayout(device, &(VkDescriptorSetLayoutCreateInfo){ .bindingCount = 2, .pBindings = (VkDescriptorSetLayoutBinding[]){
    { 0, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, VK_SHADER_STAGE_COMPUTE_BIT, 0 }, { 1, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, VK_SHADER_STAGE_COMPUTE_BIT, 0 } } }, 0, &layout));
  VkPipelineLayout pl;
  assert(!vkCreatePipelineLayout(device, &(VkPipelineLayoutCreateInfo){ .setLayoutCount = 1, .pSetLayouts = &layout }, 0, &pl));
  VkShaderModule shader;
  assert(!vkCreateShaderModule(device, &(VkShaderModuleCreateInfo){ .codeSize = 4, .pCode = (uint32_t[]){ 0 } }, 0, &shader));
  made[0] = 0, made[1] = 1, made[2] = 1;
  VkPipeline pipeline;
  assert(!vkCreateComputePipelines(device, 0, 1, &(VkComputePipelineCreateInfo){ .stage = { .stage = VK_SHADER_STAGE_COMPUTE_BIT, .module = shader, .pName = "main" }, .layout = pl }, 0, &pipeline));
  VkDescriptorPool dp;
  assert(!vkCreateDescriptorPool(device, &(VkDescriptorPoolCreateInfo){ 0 }, 0, &dp));
  VkDescriptorSet set;
  assert(!vkAllocateDescriptorSets(device, &(VkDescriptorSetAllocateInfo){ .descriptorPool = dp, .descriptorSetCount = 1, .pSetLayouts = &layout }, &set));
  VkDescriptorBufferInfo bound[2] = { { read, 0, VK_WHOLE_SIZE }, { written, 0, VK_WHOLE_SIZE } };
  for (uint32_t k = 0; k < 2; k++)
    vkUpdateDescriptorSets(device, 1, &(VkWriteDescriptorSet){ .dstSet = set, .dstBinding = k, .descriptorCount = 1, .descriptorType = VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, .pBufferInfo = &bound[k] }, 0, 0);
  VkCommandBuffer c = commands();
  vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_COMPUTE, pl, 0, 1, &set, 0, 0);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_COMPUTE, pipeline);
  vkCmdDispatch(c, 1, 1, 1);
  run(c, 0);
  CHECK("a storage buffer the shader only reads is not asked back", !back(read));
  CHECK("one it writes is, to be put back only where the card changed it", back(written) == 2);
  memset(in + 40000, 9, 4096);
  VkCommandBuffer again = commands();
  vkCmdBindDescriptorSets(again, VK_PIPELINE_BIND_POINT_COMPUTE, pl, 0, 1, &set, 0, 0);
  vkCmdBindPipeline(again, VK_PIPELINE_BIND_POINT_COMPUTE, pipeline);
  vkCmdDispatch(again, 1, 1, 1);
  run(again, 0);
  CHECK("what the program writes in it while the submit is under way is sent", sends(read, 40000));
  answer(submit[0]);
}

int main(void) {
  open_device();
  uint8_t *map;
  VkBuffer card = buffer(0, 65536, 0), shared = buffer(1, 65536, &map);
  VkImage image;
  assert(!vkCreateImage(device, &(VkImageCreateInfo){ .imageType = VK_IMAGE_TYPE_2D, .format = VK_FORMAT_R8G8B8A8_UNORM, .extent = { 16, 16, 1 },
    .mipLevels = 1, .arrayLayers = 1, .samples = 1, .usage = VK_IMAGE_USAGE_TRANSFER_DST_BIT }, 0, &image));
  VkBufferImageCopy region = { .bufferOffset = 32768, .imageSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, .imageExtent = { 16, 16, 1 } };

  /* The card writes [1024, 1280); before that is done, the next submit reads what lies on both sides of it. */
  VkCommandBuffer c = commands();
  copy(c, card, shared, 0, 1024, 256);
  run(c, 0);
  memset(map, 7, 1024);
  memset(map + 1280, 7, 1024);
  c = commands();
  copy(c, shared, card, 0, 0, 4096);
  run(c, 0);
  CHECK("what the program wrote beside the card's bytes is sent", sends(shared, 1000) && sends(shared, 1300));
  CHECK("what the card has just written is not sent over", !sends(shared, 1100));

  c = commands();
  vkCmdCopyBufferToImage(c, shared, image, VK_IMAGE_LAYOUT_GENERAL, 1, &region);
  run(c, 0);
  CHECK("an image is filled from the program's bytes though the card is writing elsewhere in the buffer", source(shared) || sends(shared, 32768));

  answer(submit[0]);
  c = commands();
  copy(c, card, shared, 0, 32768, 1024);
  vkCmdCopyBufferToImage(c, shared, image, VK_IMAGE_LAYOUT_GENERAL, 1, &region);
  run(c, 0);
  CHECK("an image is filled from what the card wrote just before, not from the program's bytes", !source(shared));
  answer(submit[0]);

  /* A device made after another counts on from it. */
  vkDestroyDevice(device, 0);
  open_device();
  VkFence fence;
  assert(!vkCreateFence(device, &(VkFenceCreateInfo){ 0 }, 0, &fence));
  run(commands(), fence);
  CHECK("the first submit of a second device is not done before the card says so", vkGetFenceStatus(device, fence) == VK_NOT_READY);
  answer(submit[0]);
  CHECK("and is done when it does", vkGetFenceStatus(device, fence) == VK_SUCCESS);

  VkDevice older = device;
  VkFence first;
  assert(!vkCreateFence(older, &(VkFenceCreateInfo){ 0 }, 0, &first));
  run(commands(), first);
  open_device();
  run(commands(), 0);
  answer(submit[0]); /* submits are done in the order they were sent */
  CHECK("a device sees its submits done though another's came after", vkGetFenceStatus(older, first) == VK_SUCCESS);

  VkImageFormatProperties p;
  VkImageUsageFlags drawn = VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT;
  vkGetPhysicalDeviceImageFormatProperties(0, VK_FORMAT_R32G32B32A32_SFLOAT, VK_IMAGE_TYPE_2D, VK_IMAGE_TILING_OPTIMAL, drawn, 0, &p);
  int wide = p.sampleCounts;
  vkGetPhysicalDeviceImageFormatProperties(0, VK_FORMAT_R16G16B16A16_SFLOAT, VK_IMAGE_TYPE_2D, VK_IMAGE_TILING_OPTIMAL, drawn, 0, &p);
  CHECK("four samples are offered where WebGPU has them", wide == VK_SAMPLE_COUNT_1_BIT && p.sampleCounts == (VK_SAMPLE_COUNT_1_BIT | VK_SAMPLE_COUNT_4_BIT));
  storage();
  return failed;
}
