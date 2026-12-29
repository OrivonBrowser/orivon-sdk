// What more.c draws with: one colour attachment (and a depth one when asked), a pipeline of a few choices,
// and a descriptor set of one kind of thing.
#define SIDE 64

struct target { VkRenderPass pass; VkFramebuffer fb; struct image color, depth; };

static struct image attachment(VkFormat format, VkSampleCountFlagBits samples, VkImageUsageFlags usage, VkImageAspectFlags aspect) {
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
  VkImageViewCreateInfo vc = { .sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO, .image = out.i, .viewType = VK_IMAGE_VIEW_TYPE_2D, .format = format,
    .subresourceRange = { aspect, 0, 1, 0, 1 } };
  CHECK(vkCreateImageView(device, &vc, 0, &out.v));
  return out;
}

static struct target target(VkFormat depth) {
  struct target t = { 0 };
  t.color = attachment(VK_FORMAT_R8G8B8A8_UNORM, 1, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT | VK_IMAGE_USAGE_SAMPLED_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
  if (depth) t.depth = attachment(depth, 1, VK_IMAGE_USAGE_DEPTH_STENCIL_ATTACHMENT_BIT | VK_IMAGE_USAGE_SAMPLED_BIT,
    depth == VK_FORMAT_S8_UINT ? VK_IMAGE_ASPECT_STENCIL_BIT : depth == VK_FORMAT_D32_SFLOAT ? VK_IMAGE_ASPECT_DEPTH_BIT : VK_IMAGE_ASPECT_DEPTH_BIT | VK_IMAGE_ASPECT_STENCIL_BIT);
  VkAttachmentDescription a[2] = {
    { .format = VK_FORMAT_R8G8B8A8_UNORM, .samples = 1, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .storeOp = VK_ATTACHMENT_STORE_OP_STORE, .finalLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL },
    { .format = depth, .samples = 1, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .storeOp = VK_ATTACHMENT_STORE_OP_STORE, .stencilLoadOp = VK_ATTACHMENT_LOAD_OP_CLEAR,
      .stencilStoreOp = VK_ATTACHMENT_STORE_OP_STORE, .finalLayout = VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL } };
  VkAttachmentReference color = { 0, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL }, z = { 1, VK_IMAGE_LAYOUT_DEPTH_STENCIL_ATTACHMENT_OPTIMAL };
  VkSubpassDescription sub = { .colorAttachmentCount = 1, .pColorAttachments = &color, .pDepthStencilAttachment = depth ? &z : 0 };
  VkRenderPassCreateInfo rc = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO, .attachmentCount = depth ? 2 : 1, .pAttachments = a, .subpassCount = 1, .pSubpasses = &sub };
  CHECK(vkCreateRenderPass(device, &rc, 0, &t.pass));
  VkImageView views[2] = { t.color.v, t.depth.v };
  VkFramebufferCreateInfo fc = { .sType = VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO, .renderPass = t.pass, .attachmentCount = depth ? 2 : 1, .pAttachments = views, .width = SIDE, .height = SIDE, .layers = 1 };
  CHECK(vkCreateFramebuffer(device, &fc, 0, &t.fb));
  return t;
}

static void begin_in(VkCommandBuffer c, VkRenderPass pass, VkFramebuffer fb, VkRect2D area, float r, float g, float b) {
  VkClearValue clear[2] = { { .color = { .float32 = { r, g, b, 1 } } }, { .depthStencil = { 1, 0 } } };
  VkRenderPassBeginInfo bi = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO, .renderPass = pass, .framebuffer = fb, .renderArea = area, .clearValueCount = 2, .pClearValues = clear };
  vkCmdBeginRenderPass(c, &bi, VK_SUBPASS_CONTENTS_INLINE);
  VkViewport v = { 0, 0, SIDE, SIDE, 0, 1 };
  VkRect2D s = { { 0, 0 }, { SIDE, SIDE } };
  vkCmdSetViewport(c, 0, 1, &v);
  vkCmdSetScissor(c, 0, 1, &s);
}
static void begin(VkCommandBuffer c, const struct target *t) {
  begin_in(c, t->pass, t->fb, (VkRect2D){ { 0, 0 }, { SIDE, SIDE } }, 0.1f, 0.1f, 0.1f);
}

struct choice {
  VkShaderModule vs, fs;
  VkRenderPass pass;
  uint32_t subpass;
  VkPipelineLayout layout;
  VkPrimitiveTopology topology; /* 0: a strip */
  int fan_input;                /* one attribute of two floats */
  int depth, stencil, bias;     /* bias: dynamic when 1, fixed when 2 */
  float constant;
  VkSampleCountFlagBits samples;
  int blend;                    /* by the constant's alpha, set by commands */
};

static VkPipeline pipeline_of(struct choice k) {
  VkPipelineShaderStageCreateInfo stages[2] = {
    { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_VERTEX_BIT, .module = k.vs, .pName = "main" },
    { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_FRAGMENT_BIT, .module = k.fs, .pName = "main" } };
  VkVertexInputBindingDescription vbd = { 0, 8, VK_VERTEX_INPUT_RATE_VERTEX };
  VkVertexInputAttributeDescription attribute = { 0, 0, VK_FORMAT_R32G32_SFLOAT, 0 };
  VkPipelineVertexInputStateCreateInfo in = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO,
    .vertexBindingDescriptionCount = k.fan_input, .pVertexBindingDescriptions = &vbd, .vertexAttributeDescriptionCount = k.fan_input, .pVertexAttributeDescriptions = &attribute };
  VkPipelineInputAssemblyStateCreateInfo ia = { .sType = VK_STRUCTURE_TYPE_PIPELINE_INPUT_ASSEMBLY_STATE_CREATE_INFO,
    .topology = k.topology ? k.topology : VK_PRIMITIVE_TOPOLOGY_TRIANGLE_STRIP };
  VkPipelineViewportStateCreateInfo vp = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VIEWPORT_STATE_CREATE_INFO, .viewportCount = 1, .scissorCount = 1 };
  VkPipelineRasterizationStateCreateInfo rs = { .sType = VK_STRUCTURE_TYPE_PIPELINE_RASTERIZATION_STATE_CREATE_INFO, .lineWidth = 1,
    .depthBiasEnable = k.bias != 0, .depthBiasConstantFactor = k.bias == 2 ? k.constant : 0 };
  VkPipelineMultisampleStateCreateInfo ms = { .sType = VK_STRUCTURE_TYPE_PIPELINE_MULTISAMPLE_STATE_CREATE_INFO, .rasterizationSamples = k.samples ? k.samples : 1 };
  VkStencilOpState op = { VK_STENCIL_OP_KEEP, VK_STENCIL_OP_REPLACE, VK_STENCIL_OP_KEEP, VK_COMPARE_OP_ALWAYS, 0xff, 0xff, 1 };
  if (k.stencil == 2) op = (VkStencilOpState){ VK_STENCIL_OP_KEEP, VK_STENCIL_OP_KEEP, VK_STENCIL_OP_KEEP, VK_COMPARE_OP_EQUAL, 0xff, 0, 1 };
  VkPipelineDepthStencilStateCreateInfo ds = { .sType = VK_STRUCTURE_TYPE_PIPELINE_DEPTH_STENCIL_STATE_CREATE_INFO, .depthTestEnable = k.depth, .depthWriteEnable = k.depth,
    .depthCompareOp = VK_COMPARE_OP_LESS, .stencilTestEnable = k.stencil != 0, .front = op, .back = op };
  VkPipelineColorBlendAttachmentState ba = { .colorWriteMask = 0xf, .blendEnable = k.blend, .srcColorBlendFactor = VK_BLEND_FACTOR_CONSTANT_ALPHA,
    .dstColorBlendFactor = VK_BLEND_FACTOR_ONE_MINUS_CONSTANT_ALPHA, .srcAlphaBlendFactor = VK_BLEND_FACTOR_ONE };
  VkPipelineColorBlendStateCreateInfo cb = { .sType = VK_STRUCTURE_TYPE_PIPELINE_COLOR_BLEND_STATE_CREATE_INFO, .attachmentCount = 1, .pAttachments = &ba };
  VkDynamicState dyn[5] = { VK_DYNAMIC_STATE_VIEWPORT, VK_DYNAMIC_STATE_SCISSOR };
  uint32_t n = 2;
  if (k.bias == 1) dyn[n++] = VK_DYNAMIC_STATE_DEPTH_BIAS;
  if (k.blend) dyn[n++] = VK_DYNAMIC_STATE_BLEND_CONSTANTS;
  if (k.stencil) dyn[n++] = VK_DYNAMIC_STATE_STENCIL_WRITE_MASK;
  VkPipelineDynamicStateCreateInfo dc = { .sType = VK_STRUCTURE_TYPE_PIPELINE_DYNAMIC_STATE_CREATE_INFO, .dynamicStateCount = n, .pDynamicStates = dyn };
  VkGraphicsPipelineCreateInfo pc = { .sType = VK_STRUCTURE_TYPE_GRAPHICS_PIPELINE_CREATE_INFO, .stageCount = 2, .pStages = stages,
    .pVertexInputState = &in, .pInputAssemblyState = &ia, .pViewportState = &vp, .pRasterizationState = &rs, .pMultisampleState = &ms,
    .pDepthStencilState = &ds, .pColorBlendState = &cb, .pDynamicState = &dc, .layout = k.layout, .renderPass = k.pass, .subpass = k.subpass };
  VkPipeline p;
  CHECK(vkCreateGraphicsPipelines(device, 0, 1, &pc, 0, &p));
  return p;
}

struct set { VkDescriptorSetLayout layout; VkPipelineLayout pipeline; VkDescriptorPool pool; VkDescriptorSet set; };
static struct set set_of(const VkDescriptorSetLayoutBinding *bindings, uint32_t n) {
  struct set s = { 0 };
  VkDescriptorSetLayoutCreateInfo dlc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = n, .pBindings = bindings };
  CHECK(vkCreateDescriptorSetLayout(device, &dlc, 0, &s.layout));
  VkPushConstantRange push = { VK_SHADER_STAGE_ALL_GRAPHICS, 0, 48 };
  VkPipelineLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = n ? 1 : 0, .pSetLayouts = &s.layout,
    .pushConstantRangeCount = 1, .pPushConstantRanges = &push };
  CHECK(vkCreatePipelineLayout(device, &lc, 0, &s.pipeline));
  if (!n) return s;
  VkDescriptorPoolSize sizes[4] = { { VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 16 }, { VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER, 16 },
    { VK_DESCRIPTOR_TYPE_INPUT_ATTACHMENT, 4 }, { VK_DESCRIPTOR_TYPE_UNIFORM_TEXEL_BUFFER, 4 } };
  VkDescriptorPoolCreateInfo dpc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 2, .poolSizeCount = 4, .pPoolSizes = sizes };
  CHECK(vkCreateDescriptorPool(device, &dpc, 0, &s.pool));
  VkDescriptorSetAllocateInfo dai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = s.pool, .descriptorSetCount = 1, .pSetLayouts = &s.layout };
  CHECK(vkAllocateDescriptorSets(device, &dai, &s.set));
  return s;
}

/* A rectangle of the tile shaders: x, y, width and height in clip space, its depth and its colour. */
static void rectangle(VkCommandBuffer c, VkPipelineLayout layout, float x, float y, float w, float h, float z, float r, float g, float b) {
  float box[5] = { x, y, w, h, z }, color[4] = { r, g, b, 1 };
  vkCmdPushConstants(c, layout, VK_SHADER_STAGE_ALL_GRAPHICS, 0, sizeof box, box);
  vkCmdPushConstants(c, layout, VK_SHADER_STAGE_ALL_GRAPHICS, 32, sizeof color, color);
  vkCmdDraw(c, 4, 1, 0, 0);
}
