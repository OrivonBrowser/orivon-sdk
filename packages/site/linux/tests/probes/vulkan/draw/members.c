// The members of the create infos that the other probes leave at zero: specialization constants, subpass
// dependencies, preserve attachments, pipeline flags, and a base pipeline named by its place in the same call.
#include "lib.h"

#define CASE(name) if (started(name))

static struct target t;

static void specialized(const char *id, uint32_t n, const void *data, size_t bytes) {
  static const VkSpecializationMapEntry map[4] = { { 0, 0, 4 }, { 1, 4, 4 }, { 2, 8, 4 }, { 3, 12, 4 } };
  VkSpecializationInfo si = { n, map, bytes, data };
  VkPipelineShaderStageCreateInfo st[2] = {
    { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_VERTEX_BIT, .module = m_q_vert, .pName = "main" },
    { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_FRAGMENT_BIT, .module = MODULE(spec_frag), .pName = "main", .pSpecializationInfo = &si } };
  VkPipelineVertexInputStateCreateInfo vi = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO };
  VkPipelineInputAssemblyStateCreateInfo ia = { .sType = VK_STRUCTURE_TYPE_PIPELINE_INPUT_ASSEMBLY_STATE_CREATE_INFO, .topology = VK_PRIMITIVE_TOPOLOGY_TRIANGLE_LIST };
  VkViewport view = { 0, 0, SIDE, SIDE, 0, 1 };
  VkRect2D all = { { 0, 0 }, { SIDE, SIDE } };
  VkPipelineViewportStateCreateInfo vp = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VIEWPORT_STATE_CREATE_INFO, .viewportCount = 1, .scissorCount = 1, .pViewports = &view, .pScissors = &all };
  VkPipelineRasterizationStateCreateInfo rs = { .sType = VK_STRUCTURE_TYPE_PIPELINE_RASTERIZATION_STATE_CREATE_INFO, .lineWidth = 1 };
  VkPipelineMultisampleStateCreateInfo ms = { .sType = VK_STRUCTURE_TYPE_PIPELINE_MULTISAMPLE_STATE_CREATE_INFO, .rasterizationSamples = 1 };
  VkPipelineDepthStencilStateCreateInfo ds = { .sType = VK_STRUCTURE_TYPE_PIPELINE_DEPTH_STENCIL_STATE_CREATE_INFO };
  VkPipelineColorBlendAttachmentState ba = { .colorWriteMask = 0xf };
  VkPipelineColorBlendStateCreateInfo cb = { .sType = VK_STRUCTURE_TYPE_PIPELINE_COLOR_BLEND_STATE_CREATE_INFO, .attachmentCount = 1, .pAttachments = &ba };
  VkGraphicsPipelineCreateInfo pc = { .sType = VK_STRUCTURE_TYPE_GRAPHICS_PIPELINE_CREATE_INFO, .stageCount = 2, .pStages = st, .pVertexInputState = &vi, .pInputAssemblyState = &ia,
    .pViewportState = &vp, .pRasterizationState = &rs, .pMultisampleState = &ms, .pDepthStencilState = &ds, .pColorBlendState = &cb, .layout = layout, .renderPass = t.pass };
  VkPipeline p;
  VkResult r = vkCreateGraphicsPipelines(device, 0, 1, &pc, 0, &p);
  if (r) { printf("case %s pipeline result %d\n", id, r); return; }
  VkCommandBuffer c = vkt_begin();
  begin_pass(c, &t, 1, 0);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
  quad(c, -1, -1, 1, 1, 0, 0, 0, 0, 0, 1);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  report(id, &t, 0);
}

/* Three subpasses: the first and last draw the first attachment, the middle one another, and must keep the first. */
static void preserved(const char *id) {
  struct image a = attachment(VK_FORMAT_R8G8B8A8_UNORM, 1, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
  struct image b = attachment(VK_FORMAT_R8G8B8A8_UNORM, 1, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
  VkAttachmentDescription d[2];
  for (int i = 0; i < 2; i++) d[i] = (VkAttachmentDescription){ .format = VK_FORMAT_R8G8B8A8_UNORM, .samples = 1, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR,
    .storeOp = VK_ATTACHMENT_STORE_OP_STORE, .initialLayout = VK_IMAGE_LAYOUT_UNDEFINED, .finalLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL };
  VkAttachmentReference ra = { 0, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL }, rb = { 1, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL };
  uint32_t keep = 0;
  VkSubpassDescription sub[3] = { { .colorAttachmentCount = 1, .pColorAttachments = &ra }, { .colorAttachmentCount = 1, .pColorAttachments = &rb, .preserveAttachmentCount = 1, .pPreserveAttachments = &keep },
    { .colorAttachmentCount = 1, .pColorAttachments = &ra } };
  VkSubpassDependency dep[2];
  for (uint32_t i = 0; i < 2; i++) dep[i] = (VkSubpassDependency){ i, i + 1, VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT, VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT,
    VK_ACCESS_COLOR_ATTACHMENT_WRITE_BIT, VK_ACCESS_COLOR_ATTACHMENT_READ_BIT | VK_ACCESS_COLOR_ATTACHMENT_WRITE_BIT, VK_DEPENDENCY_BY_REGION_BIT };
  VkRenderPassCreateInfo rc = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO, .attachmentCount = 2, .pAttachments = d, .subpassCount = 3, .pSubpasses = sub, .dependencyCount = 2, .pDependencies = dep };
  VkRenderPass pass;
  CHECK(vkCreateRenderPass(device, &rc, 0, &pass));
  VkImageView views[2] = { a.v, b.v };
  VkFramebufferCreateInfo fc = { .sType = VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO, .renderPass = pass, .attachmentCount = 2, .pAttachments = views, .width = SIDE, .height = SIDE, .layers = 1 };
  VkFramebuffer fb;
  CHECK(vkCreateFramebuffer(device, &fc, 0, &fb));
  struct target with = { .pass = pass, .fb = fb, .color = { a.i }, .samples = 1, .ncolor = 1 };
  VkPipeline p[3];
  for (int i = 0; i < 3; i++) {
    struct state s = plain();
    struct target of = { .pass = pass };
    s.ncolor = 1;
    /* pipe_make names subpass 0: each subpass here has one colour attachment, so a pipeline fits any. */
    p[i] = pipe_make(&of, &s);
  }
  VkClearValue clear[2] = { { .color = { .float32 = { 0.2f, 0.4f, 0.6f, 1 } } }, { .color = { .float32 = { 0, 0, 0, 1 } } } };
  VkRenderPassBeginInfo bi = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO, .renderPass = pass, .framebuffer = fb, .renderArea = { { 0, 0 }, { SIDE, SIDE } }, .clearValueCount = 2, .pClearValues = clear };
  VkCommandBuffer c = vkt_begin();
  vkCmdBeginRenderPass(c, &bi, VK_SUBPASS_CONTENTS_INLINE);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p[0]);
  quad(c, -1, -1, 0, 0, 0, 0, 1, 0, 0, 1);
  vkCmdNextSubpass(c, VK_SUBPASS_CONTENTS_INLINE);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p[1]);
  quad(c, -1, -1, 1, 1, 0, 0, 0, 1, 0, 1);
  vkCmdNextSubpass(c, VK_SUBPASS_CONTENTS_INLINE);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p[2]);
  quad(c, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  report(id, &with, 0);
}

int main(int argc, char **argv) {
  only = argc > 1 ? argv[1] : 0;
  base_setup();
  t = target_make(1, 1);
  const struct { float red; int shade; uint32_t full, places; } a = { 0.2f, 5, 1, 4 };
  CASE("spec.none") specialized("spec.none", 0, 0, 0);
  CASE("spec.all") specialized("spec.all", 4, &a, sizeof a);
  CASE("spec.some") specialized("spec.some", 2, &a, 8);
  CASE("subpass.preserve") preserved("subpass.preserve");
  CASE("pipeline.flags.basePipelineIndex") {
    struct state s = plain();
    s.flags = VK_PIPELINE_CREATE_ALLOW_DERIVATIVES_BIT | VK_PIPELINE_CREATE_DISABLE_OPTIMIZATION_BIT;
    VkPipeline first = pipe_make(&t, &s);
    s.flags = VK_PIPELINE_CREATE_DERIVATIVE_BIT; s.base = first;
    VkPipeline second = pipe_make(&t, &s);
    VkCommandBuffer c = vkt_begin();
    begin_pass(c, &t, 1, 0);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, second);
    quad(c, -0.5f, -0.5f, 0.5f, 0.5f, 0, 0, 0, 1, 0, 1);
    vkCmdEndRenderPass(c);
    vkt_run(c);
    report("pipeline.flags.basePipelineIndex", &t, 0);
  }
  return 0;
}
