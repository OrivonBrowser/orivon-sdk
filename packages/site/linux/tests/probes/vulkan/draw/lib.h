// An offscreen target of 32 by 32 with depth and stencil, a pipeline every fixed state of which a case may change, and
// one line a case: `case <id> <values>`. The same source runs on Linux's Vulkan, whose lines are the expectation.
#include <unistd.h>
#include "vkt.h"
#include "shaders.h"
#define MODULE(name) vkt_shader(name##_spv, sizeof name##_spv)
#define SIDE 32u
#define DS VK_FORMAT_D32_SFLOAT_S8_UINT

static const char *only; /* argv[1]: cases whose id begins so */
static int wanted(const char *id) { return !only || !strncmp(id, only, strlen(only)); }
static int started(const char *id) { if (!wanted(id)) return 0; printf("begin %s\n", id); fflush(stdout); return 1; }

struct push { float rect[4], color[4], z[4]; };
struct state {
  VkBlendFactor src, dst, srca, dsta; VkBlendOp op, opa; VkBool32 blend; uint32_t mask; float constants[4];
  VkBool32 test, write, stencil, discard, bias_on, clamp, restart, coverage;
  VkCompareOp compare; VkStencilOpState front, back;
  VkCullModeFlags cull; VkFrontFace face; float bias, slope, bias_clamp;
  VkPrimitiveTopology topology; VkSampleCountFlagBits samples; uint32_t sample_mask;
  VkDynamicState dyn[12]; uint32_t ndyn; VkShaderModule vs, fs; uint32_t ncolor;
  VkViewport viewport; VkRect2D scissor; VkPipeline base; VkPipelineCreateFlags flags; VkPipelineCache cache;
};
static VkShaderModule m_q_vert, m_q_frag;
static VkPipelineLayout layout;

static struct state plain(void) {
  struct state s = { .src = VK_BLEND_FACTOR_ONE, .srca = VK_BLEND_FACTOR_ONE, .mask = 0xf, .compare = VK_COMPARE_OP_ALWAYS,
    .front = { VK_STENCIL_OP_KEEP, VK_STENCIL_OP_KEEP, VK_STENCIL_OP_KEEP, VK_COMPARE_OP_ALWAYS, 0xff, 0xff, 0 },
    .back = { VK_STENCIL_OP_KEEP, VK_STENCIL_OP_KEEP, VK_STENCIL_OP_KEEP, VK_COMPARE_OP_ALWAYS, 0xff, 0xff, 0 },
    .topology = VK_PRIMITIVE_TOPOLOGY_TRIANGLE_LIST, .samples = 1, .sample_mask = ~0u, .face = VK_FRONT_FACE_COUNTER_CLOCKWISE,
    .vs = m_q_vert, .fs = m_q_frag, .ncolor = 1, .viewport = { 0, 0, SIDE, SIDE, 0, 1 }, .scissor = { { 0, 0 }, { SIDE, SIDE } } };
  return s;
}

struct target { VkRenderPass pass; VkFramebuffer fb; VkImage color[4], depth, resolve; VkImageView cv[4], dv, rv; uint32_t ncolor, samples; };
static struct image attachment(VkFormat format, uint32_t samples, VkImageUsageFlags usage, VkImageAspectFlags aspect) {
  struct image out = { .format = format };
  VkImageCreateInfo ic = { .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .imageType = VK_IMAGE_TYPE_2D, .format = format, .extent = { SIDE, SIDE, 1 },
    .mipLevels = 1, .arrayLayers = 1, .samples = samples, .usage = usage };
  CHECK(vkCreateImage(device, &ic, 0, &out.i));
  VkMemoryRequirements r;
  vkGetImageMemoryRequirements(device, out.i, &r);
  VkDeviceMemory m;
  VkMemoryAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = r.size, .memoryTypeIndex = vkt_type(r.memoryTypeBits, VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT) };
  CHECK(vkAllocateMemory(device, &ai, 0, &m));
  CHECK(vkBindImageMemory(device, out.i, m, 0));
  VkImageViewCreateInfo vc = { .sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO, .image = out.i, .viewType = VK_IMAGE_VIEW_TYPE_2D, .format = format, .subresourceRange = { aspect, 0, 1, 0, 1 } };
  CHECK(vkCreateImageView(device, &vc, 0, &out.v));
  return out;
}
static VkFormat color_format = VK_FORMAT_R8G8B8A8_UNORM; /* of the targets made next */
static struct target target_make(uint32_t ncolor, uint32_t samples) {
  struct target t = { .ncolor = ncolor, .samples = samples };
  VkAttachmentDescription a[6] = { 0 };
  VkAttachmentReference ref[4], dref = { ncolor, VK_IMAGE_LAYOUT_DEPTH_STENCIL_ATTACHMENT_OPTIMAL }, rref[4];
  VkImageView views[6];
  uint32_t n = 0;
  for (uint32_t i = 0; i < ncolor; i++, n++) {
    struct image c = attachment(color_format, samples, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
    t.color[i] = c.i; t.cv[i] = views[n] = c.v;
    a[n] = (VkAttachmentDescription){ .format = c.format, .samples = samples, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .storeOp = VK_ATTACHMENT_STORE_OP_STORE, .finalLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL };
    ref[i] = (VkAttachmentReference){ i, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL };
  }
  struct image d = attachment(DS, samples, VK_IMAGE_USAGE_DEPTH_STENCIL_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT, VK_IMAGE_ASPECT_DEPTH_BIT | VK_IMAGE_ASPECT_STENCIL_BIT);
  t.depth = d.i; t.dv = views[n] = d.v;
  a[n++] = (VkAttachmentDescription){ .format = DS, .samples = samples, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .storeOp = VK_ATTACHMENT_STORE_OP_STORE,
    .stencilLoadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .stencilStoreOp = VK_ATTACHMENT_STORE_OP_STORE, .finalLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL };
  if (samples > 1) {
    struct image r = attachment(VK_FORMAT_R8G8B8A8_UNORM, 1, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
    t.resolve = r.i; t.rv = views[n] = r.v;
    a[n] = (VkAttachmentDescription){ .format = r.format, .samples = 1, .storeOp = VK_ATTACHMENT_STORE_OP_STORE, .loadOp = VK_ATTACHMENT_LOAD_OP_DONT_CARE, .finalLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL };
    for (uint32_t i = 0; i < ncolor; i++) rref[i] = (VkAttachmentReference){ i ? VK_ATTACHMENT_UNUSED : n, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL };
    n++;
  }
  VkSubpassDescription sub = { .colorAttachmentCount = ncolor, .pColorAttachments = ref, .pDepthStencilAttachment = &dref, .pResolveAttachments = samples > 1 ? rref : 0 };
  VkRenderPassCreateInfo rc = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO, .attachmentCount = n, .pAttachments = a, .subpassCount = 1, .pSubpasses = &sub };
  CHECK(vkCreateRenderPass(device, &rc, 0, &t.pass));
  VkFramebufferCreateInfo fc = { .sType = VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO, .renderPass = t.pass, .attachmentCount = n, .pAttachments = views, .width = SIDE, .height = SIDE, .layers = 1 };
  CHECK(vkCreateFramebuffer(device, &fc, 0, &t.fb));
  return t;
}

static VkPipeline pipe_make(const struct target *t, const struct state *s) {
  VkPipelineShaderStageCreateInfo st[2] = {
    { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_VERTEX_BIT, .module = s->vs, .pName = "main" },
    { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_FRAGMENT_BIT, .module = s->fs, .pName = "main" } };
  VkPipelineVertexInputStateCreateInfo vi = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO };
  VkPipelineInputAssemblyStateCreateInfo ia = { .sType = VK_STRUCTURE_TYPE_PIPELINE_INPUT_ASSEMBLY_STATE_CREATE_INFO, .topology = s->topology, .primitiveRestartEnable = s->restart };
  VkPipelineViewportStateCreateInfo vp = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VIEWPORT_STATE_CREATE_INFO, .viewportCount = 1, .scissorCount = 1, .pViewports = &s->viewport, .pScissors = &s->scissor };
  VkPipelineRasterizationStateCreateInfo rs = { .sType = VK_STRUCTURE_TYPE_PIPELINE_RASTERIZATION_STATE_CREATE_INFO, .cullMode = s->cull, .frontFace = s->face, .lineWidth = 1,
    .depthBiasEnable = s->bias_on, .depthBiasConstantFactor = s->bias, .depthBiasSlopeFactor = s->slope, .depthBiasClamp = s->bias_clamp, .depthClampEnable = s->clamp, .rasterizerDiscardEnable = s->discard };
  VkPipelineMultisampleStateCreateInfo ms = { .sType = VK_STRUCTURE_TYPE_PIPELINE_MULTISAMPLE_STATE_CREATE_INFO, .rasterizationSamples = s->samples, .pSampleMask = &s->sample_mask, .alphaToCoverageEnable = s->coverage };
  VkPipelineDepthStencilStateCreateInfo ds = { .sType = VK_STRUCTURE_TYPE_PIPELINE_DEPTH_STENCIL_STATE_CREATE_INFO, .depthTestEnable = s->test, .depthWriteEnable = s->write, .depthCompareOp = s->compare,
    .stencilTestEnable = s->stencil, .front = s->front, .back = s->back };
  VkPipelineColorBlendAttachmentState ba[4];
  for (int i = 0; i < 4; i++) ba[i] = (VkPipelineColorBlendAttachmentState){ s->blend, s->src, s->dst, s->op, s->srca, s->dsta, s->opa, s->mask };
  VkPipelineColorBlendStateCreateInfo cb = { .sType = VK_STRUCTURE_TYPE_PIPELINE_COLOR_BLEND_STATE_CREATE_INFO, .attachmentCount = s->ncolor, .pAttachments = ba };
  memcpy(cb.blendConstants, s->constants, 16);
  VkPipelineDynamicStateCreateInfo dc = { .sType = VK_STRUCTURE_TYPE_PIPELINE_DYNAMIC_STATE_CREATE_INFO, .dynamicStateCount = s->ndyn, .pDynamicStates = s->dyn };
  VkGraphicsPipelineCreateInfo pc = { .sType = VK_STRUCTURE_TYPE_GRAPHICS_PIPELINE_CREATE_INFO, .flags = s->flags, .stageCount = s->fs ? 2 : 1, .pStages = st, .pVertexInputState = &vi, .pInputAssemblyState = &ia,
    .pViewportState = &vp, .pRasterizationState = &rs, .pMultisampleState = &ms, .pDepthStencilState = &ds, .pColorBlendState = &cb, .pDynamicState = &dc, .layout = layout, .renderPass = t->pass,
    .basePipelineHandle = s->base, .basePipelineIndex = -1 };
  VkPipeline p;
  VkResult r = vkCreateGraphicsPipelines(device, s->cache, 1, &pc, 0, &p);
  if (r) { printf("pipeline result %d\n", r); return VK_NULL_HANDLE; }
  return p;
}

static void begin_pass(VkCommandBuffer c, const struct target *t, float zclear, uint32_t sclear) {
  VkClearValue clear[6] = { 0 };
  for (uint32_t i = 0; i < t->ncolor; i++) clear[i].color = (VkClearColorValue){ .float32 = { 0.2f, 0.4f, 0.6f, 0.8f } };
  clear[t->ncolor].depthStencil = (VkClearDepthStencilValue){ zclear, sclear };
  VkRenderPassBeginInfo bi = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO, .renderPass = t->pass, .framebuffer = t->fb, .renderArea = { { 0, 0 }, { SIDE, SIDE } }, .clearValueCount = t->ncolor + 1, .pClearValues = clear };
  vkCmdBeginRenderPass(c, &bi, VK_SUBPASS_CONTENTS_INLINE);
}
static void quad(VkCommandBuffer c, float x0, float y0, float x1, float y1, float z0, float z1, float r, float g, float b, float a) {
  struct push p = { { x0, y0, x1, y1 }, { r, g, b, a }, { z0, z1, 0, 0 } };
  vkCmdPushConstants(c, layout, VK_SHADER_STAGE_VERTEX_BIT | VK_SHADER_STAGE_FRAGMENT_BIT, 0, sizeof p, &p);
  vkCmdDraw(c, 6, 1, 0, 0);
}

/* The pixels of an 8 by 8 grid, printed as hex: the image must be in a layout a copy may read. */
static void grid_of(VkImage image, VkImageAspectFlags aspect, uint32_t bytes) {
  struct buffer out = vkt_buffer(SIDE * SIDE * bytes, VK_BUFFER_USAGE_TRANSFER_DST_BIT, HOST, 0);
  VkCommandBuffer c = vkt_begin();
  VkBufferImageCopy region = { .imageSubresource = { aspect, 0, 0, 1 }, .imageExtent = { SIDE, SIDE, 1 } };
  vkCmdCopyImageToBuffer(c, image, VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL, out.b, 1, &region);
  vkt_run(c);
  const uint8_t *p = out.map;
  for (uint32_t y = 1; y < SIDE; y += 4)
    for (uint32_t x = 2; x < SIDE; x += 4) {
      const uint8_t *v = p + (y * SIDE + x) * bytes;
      if (aspect == VK_IMAGE_ASPECT_DEPTH_BIT) { float f; memcpy(&f, v, 4); printf("%02x", (int)(f * 255 + 0.5f)); }
      else for (uint32_t k = 0; k < bytes; k++) printf("%02x", v[k]);
    }
  vkDestroyBuffer(device, out.b, 0);
  vkFreeMemory(device, out.m, 0);
}
static void report(const char *id, const struct target *t, int what) {
  printf("case %s ", id);
  grid_of(t->samples > 1 ? t->resolve : t->color[0], VK_IMAGE_ASPECT_COLOR_BIT, 4);
  for (uint32_t i = 1; i < t->ncolor; i++) { printf(" c%u ", i); grid_of(t->color[i], VK_IMAGE_ASPECT_COLOR_BIT, 4); }
  if ((what & 1) && t->samples == 1) { printf(" z "); grid_of(t->depth, VK_IMAGE_ASPECT_DEPTH_BIT, 4); }
  if ((what & 2) && t->samples == 1) { printf(" s "); grid_of(t->depth, VK_IMAGE_ASPECT_STENCIL_BIT, 1); }
  printf("\n");
  fflush(stdout);
}

static void base_setup(void) {
  static char buffer[1 << 16];
  setvbuf(stdout, buffer, _IOFBF, sizeof buffer); /* a line is said whole: a console takes each write as one */
  vkt_open(0, 0);
  m_q_vert = MODULE(q_vert);
  m_q_frag = MODULE(q_frag);
  VkPushConstantRange range = { VK_SHADER_STAGE_VERTEX_BIT | VK_SHADER_STAGE_FRAGMENT_BIT, 0, sizeof(struct push) };
  VkPipelineLayoutCreateInfo pl = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .pushConstantRangeCount = 1, .pPushConstantRanges = &range };
  CHECK(vkCreatePipelineLayout(device, &pl, 0, &layout));
}
