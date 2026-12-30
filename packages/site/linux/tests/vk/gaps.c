// What conformance found missing: linear images both ways, a pass with no attachment, a stencil with no depth
// under a shader that writes one, and a blend by the constant's alpha alone.
#include <unistd.h>
#include "vkt.h"
#include "more.h"
#include "shaders.h"

#define MODULE(name) vkt_shader(name##_spv, sizeof name##_spv)
#define W 17
#define H 9

struct linear { VkImage i; VkDeviceMemory m; uint8_t *map; VkDeviceSize pitch; };
static struct linear linear_image(uint32_t w, uint32_t h, VkImageUsageFlags usage) {
  struct linear out = { 0 };
  VkImageCreateInfo ic = { .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .imageType = VK_IMAGE_TYPE_2D, .format = VK_FORMAT_R8G8B8A8_UNORM, .extent = { w, h, 1 },
    .mipLevels = 1, .arrayLayers = 1, .samples = 1, .tiling = VK_IMAGE_TILING_LINEAR, .usage = usage, .initialLayout = VK_IMAGE_LAYOUT_PREINITIALIZED };
  CHECK(vkCreateImage(device, &ic, 0, &out.i));
  VkMemoryRequirements r;
  vkGetImageMemoryRequirements(device, out.i, &r);
  VkMemoryAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = r.size, .memoryTypeIndex = vkt_type(r.memoryTypeBits, HOST) };
  CHECK(vkAllocateMemory(device, &ai, 0, &out.m));
  CHECK(vkBindImageMemory(device, out.i, out.m, 0));
  VkSubresourceLayout l;
  VkImageSubresource s = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0 };
  vkGetImageSubresourceLayout(device, out.i, &s, &l);
  void *map;
  CHECK(vkMapMemory(device, out.m, 0, VK_WHOLE_SIZE, 0, &map));
  out.map = (uint8_t *)map + l.offset;
  out.pitch = l.rowPitch;
  return out;
}
static void fill(const struct linear *l, uint32_t seed) {
  for (uint32_t y = 0; y < H; y++)
    for (uint32_t x = 0; x < W; x++) {
      uint32_t v = 0xff000000u | ((x * 15 + seed) & 255) | (y * 28) << 8 | seed << 16;
      memcpy(l->map + y * l->pitch + x * 4, &v, 4);
    }
}
static uint32_t sum(const struct linear *l) {
  uint32_t s = 2166136261u;
  for (uint32_t y = 0; y < H; y++)
    for (uint32_t x = 0; x < W * 4; x++) s = (s ^ l->map[y * l->pitch + x]) * 16777619u;
  return s;
}
static void copy(VkCommandBuffer c, VkImage from, VkImage to, int x, int y, uint32_t w, uint32_t h) {
  VkImageCopy r = { { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, { 0, 0, 0 }, { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, { x, y, 0 }, { w, h, 1 } };
  vkCmdCopyImage(c, from, VK_IMAGE_LAYOUT_GENERAL, to, VK_IMAGE_LAYOUT_GENERAL, 1, &r);
}

static void linears(void) {
  struct linear from = linear_image(W, H, VK_IMAGE_USAGE_TRANSFER_SRC_BIT), to = linear_image(W, H, VK_IMAGE_USAGE_TRANSFER_DST_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT);
  struct image through = vkt_image(VK_FORMAT_R8G8B8A8_UNORM, W, H, 1, VK_IMAGE_USAGE_TRANSFER_DST_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
  for (uint32_t round = 0; round < 3; round++) {
    fill(&from, round * 40);
    VkCommandBuffer c = vkt_begin();
    copy(c, from.i, through.i, 0, 0, W, H);
    copy(c, through.i, to.i, 0, 0, W, H);
    vkt_run(c);
    fprintf(stderr, "linear %u: %08x from %08x\n", round, sum(&to), sum(&from));
  }
  /* A part written into a linear image leaves the rest, the program's own writes among it. */
  for (uint32_t x = 0; x < W; x++) memset(to.map + 8 * to.pitch + x * 4, 0x55, 4);
  VkCommandBuffer c = vkt_begin();
  copy(c, from.i, to.i, 2, 1, 5, 4);
  vkt_run(c);
  fprintf(stderr, "linear part: %08x\n", sum(&to));
  c = vkt_begin();
  VkClearColorValue grey = { .float32 = { 0.25f, 0.6f, 0.75f, 1 } }; /* no channel halfway between two levels: cards round a tie either way */
  VkImageSubresourceRange all = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 1 };
  vkCmdClearColorImage(c, to.i, VK_IMAGE_LAYOUT_GENERAL, &grey, 1, &all);
  vkt_run(c);
  fprintf(stderr, "linear cleared: %08x\n", sum(&to));
}

/* A pass with nothing to draw to: the fragments are counted by the shader. */
static void bare(void) {
  VkDescriptorSetLayoutBinding binding = { 0, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, VK_SHADER_STAGE_FRAGMENT_BIT, 0 };
  struct set s = set_of(&binding, 1);
  struct buffer count = vkt_buffer(16, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, HOST, 0);
  memset(count.map, 0, 16);
  VkDescriptorBufferInfo bi = { count.b, 0, 16 };
  VkWriteDescriptorSet w = { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = s.set, .descriptorCount = 1, .descriptorType = VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, .pBufferInfo = &bi };
  vkUpdateDescriptorSets(device, 1, &w, 0, 0);
  VkSubpassDescription sub = { 0 };
  VkRenderPassCreateInfo rc = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO, .subpassCount = 1, .pSubpasses = &sub };
  VkRenderPass pass;
  CHECK(vkCreateRenderPass(device, &rc, 0, &pass));
  VkFramebufferCreateInfo fc = { .sType = VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO, .renderPass = pass, .width = SIDE, .height = SIDE, .layers = 1 };
  VkFramebuffer fb;
  CHECK(vkCreateFramebuffer(device, &fc, 0, &fb));
  VkPipeline p = pipeline_of((struct choice){ .vs = MODULE(more_tile_vert), .fs = MODULE(gaps_count_frag), .pass = pass, .layout = s.pipeline });
  VkCommandBuffer c = vkt_begin();
  begin_in(c, pass, fb, (VkRect2D){ { 0, 0 }, { SIDE, SIDE } }, 0, 0, 0);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
  vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_GRAPHICS, s.pipeline, 0, 1, &s.set, 0, 0);
  rectangle(c, s.pipeline, -1, -1, 2, 1, 0.5f, 0, 0, 0);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  fprintf(stderr, "no attachment: %u fragments\n", *(uint32_t *)count.map);
}

static void stencil_alone(void) {
  struct target t = target(VK_FORMAT_S8_UINT);
  struct set s = set_of(0, 0);
  VkPipeline mark = pipeline_of((struct choice){ .vs = MODULE(more_tile_vert), .fs = MODULE(gaps_depth_frag), .pass = t.pass, .layout = s.pipeline, .stencil = 1, .depth = 1 });
  VkPipeline inside = pipeline_of((struct choice){ .vs = MODULE(more_tile_vert), .fs = MODULE(gaps_depth_frag), .pass = t.pass, .layout = s.pipeline, .stencil = 2 });
  VkCommandBuffer c = vkt_begin();
  begin(c, &t);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, mark);
  vkCmdSetStencilWriteMask(c, VK_STENCIL_FACE_FRONT_AND_BACK, 0xff);
  rectangle(c, s.pipeline, -0.6f, -0.6f, 1, 1, 0.5f, 0.8f, 0.2f, 0.2f);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, inside);
  vkCmdSetStencilWriteMask(c, VK_STENCIL_FACE_FRONT_AND_BACK, 0);
  rectangle(c, s.pipeline, -0.2f, -0.2f, 1.2f, 1.2f, 0.5f, 0.2f, 0.8f, 0.2f);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  vkt_picture("gaps-stencil", t.color.i, SIDE, SIDE);
}

static void constant_alpha(void) {
  struct target t = target(0);
  struct set s = set_of(0, 0);
  VkPipeline p = pipeline_of((struct choice){ .vs = MODULE(more_tile_vert), .fs = MODULE(gaps_color_frag), .pass = t.pass, .layout = s.pipeline, .blend = 1 });
  VkCommandBuffer c = vkt_begin();
  begin(c, &t);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
  const float constants[4] = { 0.9f, 0.1f, 0.2f, 0.25f };
  vkCmdSetBlendConstants(c, constants);
  rectangle(c, s.pipeline, -0.8f, -0.8f, 1.6f, 1.6f, 0.5f, 1, 0.8f, 0.4f);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  vkt_picture("gaps-blend", t.color.i, SIDE, SIDE);
}

/* Copies from and to offsets that are not multiples of 4, as 16-bit indices are laid. */
/* What a transfer wrote is there for the next one: Linux's drivers run unordered transfers in any order. */
static void after_transfer(VkCommandBuffer c) {
  VkMemoryBarrier m = { VK_STRUCTURE_TYPE_MEMORY_BARRIER, 0, VK_ACCESS_TRANSFER_WRITE_BIT, VK_ACCESS_TRANSFER_READ_BIT | VK_ACCESS_TRANSFER_WRITE_BIT };
  vkCmdPipelineBarrier(c, VK_PIPELINE_STAGE_TRANSFER_BIT, VK_PIPELINE_STAGE_TRANSFER_BIT, 0, 1, &m, 0, 0, 0, 0);
}
static void odd_copies(void) {
  uint8_t bytes[64];
  for (int i = 0; i < 64; i++) bytes[i] = (uint8_t)(i + 1);
  struct buffer from = vkt_buffer(64, VK_BUFFER_USAGE_TRANSFER_SRC_BIT, HOST, bytes);
  struct buffer card = vkt_buffer(64, VK_BUFFER_USAGE_TRANSFER_DST_BIT | VK_BUFFER_USAGE_TRANSFER_SRC_BIT, VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT, 0);
  struct buffer back = vkt_buffer(64, VK_BUFFER_USAGE_TRANSFER_DST_BIT, HOST, 0);
  VkCommandBuffer c = vkt_begin();
  VkBufferCopy regions[3] = { { 3, 1, 11 }, { 2, 22, 2 }, { 8, 40, 7 } }, all = { 0, 0, 64 };
  vkCmdFillBuffer(c, card.b, 0, 64, 0xaaaaaaaau);
  after_transfer(c);
  vkCmdCopyBuffer(c, from.b, card.b, 3, regions);
  after_transfer(c);
  vkCmdCopyBuffer(c, card.b, back.b, 1, &all);
  vkt_run(c);
  fprintf(stderr, "odd copies:");
  for (int i = 0; i < 64; i++) fprintf(stderr, " %u", ((uint8_t *)back.map)[i]);
  fprintf(stderr, "\n");
}

/* A pass whose draw, an indexed one, is recorded in a secondary command buffer. */
static void secondary(void) {
  struct target t = target(0);
  struct set s = set_of(0, 0);
  VkPipeline p = pipeline_of((struct choice){ .vs = MODULE(more_tile_vert), .fs = MODULE(gaps_color_frag), .pass = t.pass, .layout = s.pipeline });
  float unused[8] = { 0 };
  uint16_t order[4] = { 0, 1, 2, 3 };
  struct buffer vb = vkt_buffer(sizeof unused, VK_BUFFER_USAGE_VERTEX_BUFFER_BIT, HOST, unused);
  struct buffer ib = vkt_buffer(sizeof order, VK_BUFFER_USAGE_INDEX_BUFFER_BIT, HOST, order);
  VkCommandBuffer inner;
  VkCommandBufferAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO, .commandPool = pool, .level = VK_COMMAND_BUFFER_LEVEL_SECONDARY, .commandBufferCount = 1 };
  CHECK(vkAllocateCommandBuffers(device, &ai, &inner));
  VkCommandBufferInheritanceInfo from = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_INHERITANCE_INFO, .renderPass = t.pass, .framebuffer = t.fb };
  VkCommandBufferBeginInfo bi = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO, .flags = VK_COMMAND_BUFFER_USAGE_RENDER_PASS_CONTINUE_BIT, .pInheritanceInfo = &from };
  CHECK(vkBeginCommandBuffer(inner, &bi));
  VkViewport v = { 0, 0, SIDE, SIDE, 0, 1 };
  VkRect2D area = { { 0, 0 }, { SIDE, SIDE } };
  vkCmdSetViewport(inner, 0, 1, &v);
  vkCmdSetScissor(inner, 0, 1, &area);
  vkCmdBindPipeline(inner, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
  float box[5] = { -0.5f, -0.5f, 1, 1.25f, 0.5f }, color[4] = { 0.9f, 0.6f, 0.1f, 1 };
  vkCmdPushConstants(inner, s.pipeline, VK_SHADER_STAGE_ALL_GRAPHICS, 0, sizeof box, box);
  vkCmdPushConstants(inner, s.pipeline, VK_SHADER_STAGE_ALL_GRAPHICS, 32, sizeof color, color);
  VkDeviceSize zero = 0;
  vkCmdBindVertexBuffers(inner, 0, 1, &vb.b, &zero);
  vkCmdBindIndexBuffer(inner, ib.b, 0, VK_INDEX_TYPE_UINT16);
  vkCmdDrawIndexed(inner, 4, 1, 0, 0, 0);
  CHECK(vkEndCommandBuffer(inner));
  VkCommandBuffer c = vkt_begin();
  VkClearValue clear = { .color = { .float32 = { 0.1f, 0.1f, 0.1f, 1 } } };
  VkRenderPassBeginInfo ri = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO, .renderPass = t.pass, .framebuffer = t.fb, .renderArea = area, .clearValueCount = 1, .pClearValues = &clear };
  vkCmdBeginRenderPass(c, &ri, VK_SUBPASS_CONTENTS_SECONDARY_COMMAND_BUFFERS);
  vkCmdExecuteCommands(c, 1, &inner);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  vkt_picture("gaps-secondary", t.color.i, SIDE, SIDE);
}

static void clipped(void) {
  struct target t = target(0);
  struct set s = set_of(0, 0);
  VkPipeline p = pipeline_of((struct choice){ .vs = MODULE(gaps_clip_vert), .fs = MODULE(gaps_color_frag), .pass = t.pass, .layout = s.pipeline });
  VkCommandBuffer c = vkt_begin();
  begin(c, &t);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
  rectangle(c, s.pipeline, -0.8f, -0.8f, 1.6f, 1.6f, 0.5f, 0.3f, 0.7f, 0.9f);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  vkt_picture("gaps-clip", t.color.i, SIDE, SIDE);
}

static void wide_varyings(void) {
  struct target t = target(0);
  struct set s = set_of(0, 0);
  VkPipeline p = pipeline_of((struct choice){ .vs = MODULE(gaps_wide_vert), .fs = MODULE(gaps_wide_frag), .pass = t.pass, .layout = s.pipeline });
  VkCommandBuffer c = vkt_begin();
  begin(c, &t);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
  rectangle(c, s.pipeline, -0.8f, -0.8f, 1.6f, 1.6f, 0.5f, 0.3f, 0.7f, 0.9f);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  vkt_picture("gaps-varyings", t.color.i, SIDE, SIDE);
}

/* What the program writes to a buffer a shader only reads stays, though the submit is not done. */
static void read_only_by_use(void) {
  VkDescriptorSetLayoutBinding bindings[2] = {
    { 0, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, VK_SHADER_STAGE_COMPUTE_BIT, 0 },
    { 1, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, VK_SHADER_STAGE_COMPUTE_BIT, 0 } };
  VkDescriptorSetLayoutCreateInfo dlc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = 2, .pBindings = bindings };
  VkDescriptorSetLayout layout;
  CHECK(vkCreateDescriptorSetLayout(device, &dlc, 0, &layout));
  VkPipelineLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = 1, .pSetLayouts = &layout };
  VkPipelineLayout pl;
  CHECK(vkCreatePipelineLayout(device, &lc, 0, &pl));
  VkDescriptorPoolSize size = { VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 2 };
  VkDescriptorPoolCreateInfo dpc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 1, .poolSizeCount = 1, .pPoolSizes = &size };
  VkDescriptorPool dp;
  CHECK(vkCreateDescriptorPool(device, &dpc, 0, &dp));
  VkDescriptorSetAllocateInfo dai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = dp, .descriptorSetCount = 1, .pSetLayouts = &layout };
  VkDescriptorSet set;
  CHECK(vkAllocateDescriptorSets(device, &dai, &set));
  uint32_t first[16];
  for (int i = 0; i < 16; i++) first[i] = i;
  struct buffer in = vkt_buffer(sizeof first, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, HOST, first);
  struct buffer out = vkt_buffer(sizeof first, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, HOST, first);
  VkDescriptorBufferInfo bi[2] = { { in.b, 0, sizeof first }, { out.b, 0, sizeof first } };
  VkWriteDescriptorSet w = { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = set, .descriptorCount = 2, .descriptorType = VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, .pBufferInfo = bi };
  vkUpdateDescriptorSets(device, 1, &w, 0, 0);
  VkComputePipelineCreateInfo pc = { .sType = VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO, .layout = pl,
    .stage = { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_COMPUTE_BIT, .module = MODULE(gaps_next_comp), .pName = "main" } };
  VkPipeline p;
  CHECK(vkCreateComputePipelines(device, 0, 1, &pc, 0, &p));
  VkCommandBuffer c = vkt_begin();
  vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_COMPUTE, pl, 0, 1, &set, 0, 0);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_COMPUTE, p);
  vkCmdDispatch(c, 1, 1, 1);
  CHECK(vkEndCommandBuffer(c));
  VkSubmitInfo si = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &c };
  CHECK(vkQueueSubmit(queue, 1, &si, 0));
  CHECK(vkQueueWaitIdle(queue));
  /* Again, and the input written while the submit runs, past what this dispatch is known to have read. */
  CHECK(vkQueueSubmit(queue, 1, &si, 0));
  usleep(30000); /* the display has taken the submit */
  ((uint32_t *)in.map)[15] = 1000;
  CHECK(vkQueueWaitIdle(queue));
  uint32_t kept = ((uint32_t *)in.map)[15];
  fprintf(stderr, "read by use: out %u, the input kept %u\n", ((uint32_t *)out.map)[3], kept);
}

int main(void) {
  vkt_open(0, 0);
  linears();
  bare();
  stencil_alone();
  constant_alpha();
  odd_copies();
  secondary();
  clipped();
  wide_varyings();
  read_only_by_use();
  VkImageFormatProperties f;
  fprintf(stderr, "linear depth: %s\n", vkGetPhysicalDeviceImageFormatProperties(gpu, VK_FORMAT_D32_SFLOAT, VK_IMAGE_TYPE_2D, VK_IMAGE_TILING_LINEAR, VK_IMAGE_USAGE_TRANSFER_SRC_BIT, 0, &f) ? "refused" : "offered");
  vkDestroyDevice(device, 0);
  vkDestroyInstance(instance, 0);
  return 0;
}
