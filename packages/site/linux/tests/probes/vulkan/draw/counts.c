/* Occlusion queries over more than one pass, very many draws and queries in one submit, and clears of
 * framebuffers with several layers. */
#include "lib.h"

#define YN(v) ((v) ? "yes" : "no")

static struct target t;
static VkPipeline draws;
static VkPipeline writes;
static VkDescriptorSet set;
static struct buffer small;

static VkQueryPool pool_of(uint32_t n) {
  VkQueryPoolCreateInfo qi = { .sType = VK_STRUCTURE_TYPE_QUERY_POOL_CREATE_INFO, .queryType = VK_QUERY_TYPE_OCCLUSION, .queryCount = n };
  VkQueryPool q;
  CHECK(vkCreateQueryPool(device, &qi, 0, &q));
  return q;
}
static void seen(VkCommandBuffer c) {
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, draws);
  quad(c, -0.5f, -0.5f, 0.5f, 0.5f, 0, 0, 0, 1, 0, 1);
}

/* A query begun before `n` passes and ended after them; pass k draws when bit k of `mask` is set. */
static void spanning(const char *id, uint32_t n, uint32_t mask) {
  if (!started(id)) return;
  VkQueryPool q = pool_of(2);
  struct buffer got = vkt_buffer(16, VK_BUFFER_USAGE_TRANSFER_DST_BIT, HOST, 0);
  VkCommandBuffer c = vkt_begin();
  vkCmdResetQueryPool(c, q, 0, 2);
  vkCmdBeginQuery(c, q, 0, 0);
  for (uint32_t k = 0; k < n; k++) {
    begin_pass(c, &t, 1, 0);
    if (mask >> k & 1) seen(c);
    vkCmdEndRenderPass(c);
  }
  vkCmdEndQuery(c, q, 0);
  vkCmdCopyQueryPoolResults(c, q, 0, 1, got.b, 0, 4, VK_QUERY_RESULT_WAIT_BIT);
  vkt_run(c);
  uint32_t r = 9;
  CHECK(vkGetQueryPoolResults(device, q, 0, 1, sizeof r, &r, 4, VK_QUERY_RESULT_WAIT_BIT));
  printf("case %s passed=%s copied=%s\n", id, YN(r), YN(*(uint32_t *)got.map));
  fflush(stdout);
  vkDestroyQueryPool(device, q, 0);
}

static void draw_short(VkCommandBuffer c) {
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, writes);
  vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_GRAPHICS, layout, 0, 1, &set, 0, 0);
  quad(c, -1, -1, 1, 1, 0, 0, 1, 0, 0, 1);
}
/* A draw that writes past its buffer inside a query: it is drawn, and counted. `order`: what else the query holds. */
static void past(const char *id, int order) {
  if (!started(id)) return;
  VkQueryPool q = pool_of(3);
  uint32_t *word = small.map;
  memset(word, 0, 264);
  VkCommandBuffer c = vkt_begin();
  vkCmdResetQueryPool(c, q, 0, 3);
  begin_pass(c, &t, 1, 0);
  vkCmdBeginQuery(c, q, 0, 0);
  if (order == 1) seen(c);
  draw_short(c);
  if (order == 2) seen(c);
  vkCmdEndQuery(c, q, 0);
  vkCmdBeginQuery(c, q, 1, 0);
  vkCmdEndQuery(c, q, 1);
  vkCmdBeginQuery(c, q, 2, 0);
  draw_short(c);
  vkCmdEndQuery(c, q, 2);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  uint32_t r[3] = { 9, 9, 9 };
  CHECK(vkGetQueryPoolResults(device, q, 0, 3, sizeof r, r, 4, VK_QUERY_RESULT_WAIT_BIT));
  printf("case %s passed=%s,%s,%s wrote=%u,%u\n", id, YN(r[0]), YN(r[1]), YN(r[2]), word[64], word[65]);
  fflush(stdout);
  vkDestroyQueryPool(device, q, 0);
}

/* More queries than one pool has, all ended in one submit. */
static void many_queries(void) {
  if (!started("query.many")) return;
  VkQueryPool a = pool_of(4096), b = pool_of(1000);
  VkCommandBuffer c = vkt_begin();
  vkCmdResetQueryPool(c, a, 0, 4096);
  vkCmdResetQueryPool(c, b, 0, 1000);
  begin_pass(c, &t, 1, 0);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, draws);
  for (uint32_t i = 0; i < 5096; i++) {
    VkQueryPool q = i < 4096 ? a : b;
    uint32_t at = i < 4096 ? i : i - 4096;
    vkCmdBeginQuery(c, q, at, 0);
    if (i % 3 == 0) quad(c, -0.5f, -0.5f, 0.5f, 0.5f, 0, 0, 0, 1, 0, 1);
    vkCmdEndQuery(c, q, at);
  }
  vkCmdEndRenderPass(c);
  vkt_run(c);
  static uint32_t r[4096];
  uint32_t right = 0;
  CHECK(vkGetQueryPoolResults(device, a, 0, 4096, sizeof r, r, 4, VK_QUERY_RESULT_WAIT_BIT));
  for (uint32_t i = 0; i < 4096; i++) right += !!r[i] == (i % 3 == 0);
  CHECK(vkGetQueryPoolResults(device, b, 0, 1000, 4000, r, 4, VK_QUERY_RESULT_WAIT_BIT));
  for (uint32_t i = 0; i < 1000; i++) right += !!r[i] == ((i + 4096) % 3 == 0);
  printf("case query.many right=%u,of=5096\n", right);
  fflush(stdout);
}

/* 300,000 indirect draws of nothing and one of a quad, in one submit, inside a query. */
static void many_draws(void) {
  if (!started("draw.many-indirect")) return;
  struct buffer args = vkt_buffer(32, VK_BUFFER_USAGE_INDIRECT_BUFFER_BIT, HOST, (uint32_t[8]){ 6, 1, 0, 0, 0, 0, 0, 0 });
  VkQueryPool q = pool_of(1);
  VkCommandBuffer c = vkt_begin();
  vkCmdResetQueryPool(c, q, 0, 1);
  begin_pass(c, &t, 1, 0);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, draws);
  struct push p = { { -1, -1, 1, 1 }, { 0, 0, 1, 1 }, { 0 } };
  vkCmdPushConstants(c, layout, VK_SHADER_STAGE_VERTEX_BIT | VK_SHADER_STAGE_FRAGMENT_BIT, 0, sizeof p, &p);
  vkCmdBeginQuery(c, q, 0, 0);
  vkCmdDrawIndirect(c, args.b, 0, 1, 16);
  for (int i = 0; i < 300000; i++) vkCmdDrawIndirect(c, args.b, 16, 1, 16);
  vkCmdEndQuery(c, q, 0);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  uint32_t r = 9;
  CHECK(vkGetQueryPoolResults(device, q, 0, 1, sizeof r, &r, 4, VK_QUERY_RESULT_WAIT_BIT));
  printf("case draw.many-indirect passed=%s ", YN(r));
  grid_of(t.color[0], VK_IMAGE_ASPECT_COLOR_BIT, 4);
  printf("\n");
  fflush(stdout);
}

/* A framebuffer of three layers, cleared as its pass begins (all of it, or a part) and by vkCmdClearAttachments. */
static void layers(const char *id, int part, int inside) {
  if (!started(id)) return;
  struct image img = { 0 };
  VkImageCreateInfo ic = { .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .imageType = VK_IMAGE_TYPE_2D, .format = VK_FORMAT_R8G8B8A8_UNORM, .extent = { 4, 4, 1 },
    .mipLevels = 1, .arrayLayers = 3, .samples = 1, .usage = VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT };
  CHECK(vkCreateImage(device, &ic, 0, &img.i));
  VkMemoryRequirements need;
  vkGetImageMemoryRequirements(device, img.i, &need);
  VkDeviceMemory m;
  VkMemoryAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = need.size, .memoryTypeIndex = vkt_type(need.memoryTypeBits, VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT) };
  CHECK(vkAllocateMemory(device, &ai, 0, &m));
  CHECK(vkBindImageMemory(device, img.i, m, 0));
  VkImageViewCreateInfo vc = { .sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO, .image = img.i, .viewType = VK_IMAGE_VIEW_TYPE_2D_ARRAY, .format = ic.format, .subresourceRange = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 3 } };
  CHECK(vkCreateImageView(device, &vc, 0, &img.v));
  VkAttachmentDescription a = { .format = ic.format, .samples = 1, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .storeOp = VK_ATTACHMENT_STORE_OP_STORE,
    .initialLayout = VK_IMAGE_LAYOUT_GENERAL, .finalLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL };
  VkAttachmentReference ref = { 0, VK_IMAGE_LAYOUT_GENERAL };
  VkSubpassDescription sub = { .colorAttachmentCount = 1, .pColorAttachments = &ref };
  VkRenderPassCreateInfo rc = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO, .attachmentCount = 1, .pAttachments = &a, .subpassCount = 1, .pSubpasses = &sub };
  VkRenderPass pass;
  CHECK(vkCreateRenderPass(device, &rc, 0, &pass));
  VkFramebufferCreateInfo fc = { .sType = VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO, .renderPass = pass, .attachmentCount = 1, .pAttachments = &img.v, .width = 4, .height = 4, .layers = 3 };
  VkFramebuffer fb;
  CHECK(vkCreateFramebuffer(device, &fc, 0, &fb));
  struct buffer out = vkt_buffer(4 * 4 * 4 * 3, VK_BUFFER_USAGE_TRANSFER_DST_BIT, HOST, 0);
  VkCommandBuffer c = vkt_begin();
  VkImageSubresourceRange all = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 3 };
  VkImageMemoryBarrier to = { .sType = VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER, .image = img.i, .newLayout = VK_IMAGE_LAYOUT_GENERAL, .subresourceRange = all };
  vkCmdPipelineBarrier(c, VK_PIPELINE_STAGE_TOP_OF_PIPE_BIT, VK_PIPELINE_STAGE_TRANSFER_BIT, 0, 0, 0, 0, 0, 1, &to);
  VkClearColorValue grey = { .float32 = { 0.2f, 0.2f, 0.2f, 1 } };
  vkCmdClearColorImage(c, img.i, VK_IMAGE_LAYOUT_GENERAL, &grey, 1, &all);
  VkClearValue red = { .color = { .float32 = { 1, 0, 0, 1 } } };
  VkRenderPassBeginInfo bi = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO, .renderPass = pass, .framebuffer = fb,
    .renderArea = { { 0, 0 }, { part ? 2 : 4, 4 } }, .clearValueCount = 1, .pClearValues = &red };
  vkCmdBeginRenderPass(c, &bi, VK_SUBPASS_CONTENTS_INLINE);
  if (inside) {
    VkClearAttachment blue = { VK_IMAGE_ASPECT_COLOR_BIT, 0, { .color = { .float32 = { 0, 0, 1, 1 } } } };
    VkClearRect rects[2] = { { { { 0, 0 }, { 1, 1 } }, 0, 3 }, { { { 1, 1 }, { 1, 1 } }, 1, 2 } };
    vkCmdClearAttachments(c, 1, &blue, 2, rects);
  }
  vkCmdEndRenderPass(c);
  VkBufferImageCopy r = { .imageSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 3 }, .imageExtent = { 4, 4, 1 } };
  vkCmdCopyImageToBuffer(c, img.i, VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL, out.b, 1, &r);
  vkt_run(c);
  printf("case %s", id);
  const uint32_t *px = out.map;
  for (int z = 0; z < 3; z++) printf(" %08x %08x %08x %08x", px[z * 16], px[z * 16 + 3], px[z * 16 + 5], px[z * 16 + 15]);
  printf("\n");
  fflush(stdout);
}

int main(int argc, char **argv) {
  only = argc > 1 ? argv[1] : 0;
  base_setup();
  VkDescriptorSetLayoutBinding b = { 0, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, VK_SHADER_STAGE_FRAGMENT_BIT, 0 };
  VkDescriptorSetLayoutCreateInfo li = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = 1, .pBindings = &b };
  VkDescriptorSetLayout sl;
  CHECK(vkCreateDescriptorSetLayout(device, &li, 0, &sl));
  VkPushConstantRange range = { VK_SHADER_STAGE_VERTEX_BIT | VK_SHADER_STAGE_FRAGMENT_BIT, 0, sizeof(struct push) };
  VkPipelineLayoutCreateInfo pl = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = 1, .pSetLayouts = &sl, .pushConstantRangeCount = 1, .pPushConstantRanges = &range };
  CHECK(vkCreatePipelineLayout(device, &pl, 0, &layout));
  small = vkt_buffer(264, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, HOST, 0);
  VkDescriptorPoolSize ps = { VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1 };
  VkDescriptorPoolCreateInfo di = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 1, .poolSizeCount = 1, .pPoolSizes = &ps };
  VkDescriptorPool pool;
  CHECK(vkCreateDescriptorPool(device, &di, 0, &pool));
  VkDescriptorSetAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = pool, .descriptorSetCount = 1, .pSetLayouts = &sl };
  CHECK(vkAllocateDescriptorSets(device, &ai, &set));
  VkDescriptorBufferInfo whole = { small.b, 0, VK_WHOLE_SIZE };
  VkWriteDescriptorSet w = { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = set, .descriptorCount = 1, .descriptorType = VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, .pBufferInfo = &whole };
  vkUpdateDescriptorSets(device, 1, &w, 0, 0);
  t = target_make(1, 1);
  struct state s = plain();
  draws = pipe_make(&t, &s);
  s.fs = MODULE(short_frag);
  writes = pipe_make(&t, &s);
  spanning("query.span.first", 2, 1);
  spanning("query.span.last", 2, 2);
  spanning("query.span.middle", 3, 2);
  spanning("query.span.none", 3, 0);
  spanning("query.span.one", 1, 1);
  past("query.past.alone", 0);
  past("query.past.after", 1);
  past("query.past.before", 2);
  layers("clear.layers.whole", 0, 0);
  layers("clear.layers.part", 1, 0);
  layers("clear.layers.attachments", 0, 1);
  many_queries();
  many_draws();
  printf("end\n");
  return 0;
}
