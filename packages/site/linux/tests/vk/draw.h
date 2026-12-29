// A render pass with one colour and, when asked, one depth attachment, and a plain graphics pipeline.
struct pass { VkRenderPass pass; VkFramebuffer fb; struct image color, depth; uint32_t w, h; };

static struct pass vkt_pass(uint32_t w, uint32_t h, int with_depth) {
  struct pass p = { .w = w, .h = h };
  p.color = vkt_image(VK_FORMAT_R8G8B8A8_UNORM, w, h, 1, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
  if (with_depth) p.depth = vkt_image(VK_FORMAT_D32_SFLOAT, w, h, 1, VK_IMAGE_USAGE_DEPTH_STENCIL_ATTACHMENT_BIT, VK_IMAGE_ASPECT_DEPTH_BIT);
  VkAttachmentDescription a[2] = {
    { .format = VK_FORMAT_R8G8B8A8_UNORM, .samples = 1, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .storeOp = VK_ATTACHMENT_STORE_OP_STORE,
      .finalLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL },
    { .format = VK_FORMAT_D32_SFLOAT, .samples = 1, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .storeOp = VK_ATTACHMENT_STORE_OP_DONT_CARE,
      .finalLayout = VK_IMAGE_LAYOUT_DEPTH_STENCIL_ATTACHMENT_OPTIMAL } };
  VkAttachmentReference color = { 0, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL }, depth = { 1, VK_IMAGE_LAYOUT_DEPTH_STENCIL_ATTACHMENT_OPTIMAL };
  VkSubpassDescription sub = { .colorAttachmentCount = 1, .pColorAttachments = &color, .pDepthStencilAttachment = with_depth ? &depth : 0 };
  VkRenderPassCreateInfo rc = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO, .attachmentCount = with_depth ? 2 : 1, .pAttachments = a, .subpassCount = 1, .pSubpasses = &sub };
  CHECK(vkCreateRenderPass(device, &rc, 0, &p.pass));
  VkImageView views[2] = { p.color.v, p.depth.v };
  VkFramebufferCreateInfo fc = { .sType = VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO, .renderPass = p.pass, .attachmentCount = with_depth ? 2 : 1, .pAttachments = views, .width = w, .height = h, .layers = 1 };
  CHECK(vkCreateFramebuffer(device, &fc, 0, &p.fb));
  return p;
}

static void vkt_render(VkCommandBuffer c, const struct pass *p) {
  VkClearValue clear[2] = { { .color = { .float32 = { 0.1f, 0.2f, 0.3f, 1 } } }, { .depthStencil = { 1, 0 } } };
  VkRenderPassBeginInfo bi = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO, .renderPass = p->pass, .framebuffer = p->fb,
    .renderArea = { { 0, 0 }, { p->w, p->h } }, .clearValueCount = 2, .pClearValues = clear };
  vkCmdBeginRenderPass(c, &bi, VK_SUBPASS_CONTENTS_INLINE);
  VkViewport v = { 0, 0, (float)p->w, (float)p->h, 0, 1 };
  VkRect2D s = { { 0, 0 }, { p->w, p->h } };
  vkCmdSetViewport(c, 0, 1, &v);
  vkCmdSetScissor(c, 0, 1, &s);
}

/* What the next pipelines are assembled as. */
static VkPrimitiveTopology vkt_topology = VK_PRIMITIVE_TOPOLOGY_TRIANGLE_LIST;
static VkBool32 vkt_restart;

static VkPipeline vkt_pipeline(VkRenderPass pass, VkPipelineLayout layout, VkShaderModule vs, VkShaderModule fs, const VkSpecializationInfo *spec,
    const VkPipelineVertexInputStateCreateInfo *input, VkCullModeFlags cull, int depth, const void *next) {
  VkPipelineShaderStageCreateInfo stages[2] = {
    { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_VERTEX_BIT, .module = vs, .pName = "main" },
    { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_FRAGMENT_BIT, .module = fs, .pName = "main", .pSpecializationInfo = spec } };
  VkPipelineVertexInputStateCreateInfo none = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO };
  VkPipelineInputAssemblyStateCreateInfo ia = { .sType = VK_STRUCTURE_TYPE_PIPELINE_INPUT_ASSEMBLY_STATE_CREATE_INFO, .topology = vkt_topology, .primitiveRestartEnable = vkt_restart };
  VkPipelineViewportStateCreateInfo vp = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VIEWPORT_STATE_CREATE_INFO, .viewportCount = 1, .scissorCount = 1 };
  VkPipelineRasterizationStateCreateInfo rs = { .sType = VK_STRUCTURE_TYPE_PIPELINE_RASTERIZATION_STATE_CREATE_INFO, .cullMode = cull, .frontFace = VK_FRONT_FACE_COUNTER_CLOCKWISE, .lineWidth = 1 };
  VkPipelineMultisampleStateCreateInfo ms = { .sType = VK_STRUCTURE_TYPE_PIPELINE_MULTISAMPLE_STATE_CREATE_INFO, .rasterizationSamples = 1 };
  VkPipelineDepthStencilStateCreateInfo ds = { .sType = VK_STRUCTURE_TYPE_PIPELINE_DEPTH_STENCIL_STATE_CREATE_INFO, .depthTestEnable = depth, .depthWriteEnable = depth, .depthCompareOp = VK_COMPARE_OP_LESS_OR_EQUAL };
  VkPipelineColorBlendAttachmentState ba = { .colorWriteMask = 0xf };
  VkPipelineColorBlendStateCreateInfo cb = { .sType = VK_STRUCTURE_TYPE_PIPELINE_COLOR_BLEND_STATE_CREATE_INFO, .attachmentCount = 1, .pAttachments = &ba };
  VkDynamicState dyn[] = { VK_DYNAMIC_STATE_VIEWPORT, VK_DYNAMIC_STATE_SCISSOR };
  VkPipelineDynamicStateCreateInfo dc = { .sType = VK_STRUCTURE_TYPE_PIPELINE_DYNAMIC_STATE_CREATE_INFO, .dynamicStateCount = 2, .pDynamicStates = dyn };
  VkGraphicsPipelineCreateInfo pc = { .sType = VK_STRUCTURE_TYPE_GRAPHICS_PIPELINE_CREATE_INFO, .pNext = next, .stageCount = 2, .pStages = stages,
    .pVertexInputState = input ? input : &none, .pInputAssemblyState = &ia, .pViewportState = &vp, .pRasterizationState = &rs, .pMultisampleState = &ms,
    .pDepthStencilState = &ds, .pColorBlendState = &cb, .pDynamicState = &dc, .layout = layout, .renderPass = pass };
  VkPipeline p;
  CHECK(vkCreateGraphicsPipelines(device, 0, 1, &pc, 0, &p));
  return p;
}
