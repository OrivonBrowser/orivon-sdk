/* Images, a compute dispatch and a draw of one triangle, for the probes. */
typedef struct { VkImage i; VkDeviceMemory m; VkFormat format; unsigned w, h; } Image;

static VkImageAspectFlags aspect_of(VkFormat f) {
  if (f == VK_FORMAT_S8_UINT) return VK_IMAGE_ASPECT_STENCIL_BIT;
  if (f == VK_FORMAT_D24_UNORM_S8_UINT || f == VK_FORMAT_D32_SFLOAT_S8_UINT || f == VK_FORMAT_D16_UNORM_S8_UINT) return VK_IMAGE_ASPECT_DEPTH_BIT | VK_IMAGE_ASPECT_STENCIL_BIT;
  if (f == VK_FORMAT_D16_UNORM || f == VK_FORMAT_D32_SFLOAT || f == VK_FORMAT_X8_D24_UNORM_PACK32) return VK_IMAGE_ASPECT_DEPTH_BIT;
  return VK_IMAGE_ASPECT_COLOR_BIT;
}
static VkFormatFeatureFlags ovk_features(VkFormat f) {
  VkFormatProperties p;
  vkGetPhysicalDeviceFormatProperties(gpu, f, &p);
  return p.optimalTilingFeatures;
}
static Image image(VkFormat f, unsigned w, unsigned h, VkImageUsageFlags usage, VkImageTiling tiling) {
  Image r = { .format = f, .w = w, .h = h };
  VkImageCreateInfo i = { .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .imageType = VK_IMAGE_TYPE_2D, .format = f, .extent = { w, h, 1 }, .mipLevels = 1,
    .arrayLayers = 1, .samples = 1, .tiling = tiling, .usage = usage,
    .initialLayout = tiling == VK_IMAGE_TILING_LINEAR ? VK_IMAGE_LAYOUT_PREINITIALIZED : VK_IMAGE_LAYOUT_UNDEFINED };
  VkResult made = vkCreateImage(dev, &i, 0, &r.i);
  if (made) { printf("val image-create.%d.%x refused %d\n", f, usage, made); exit(3); }
  VkMemoryRequirements q;
  vkGetImageMemoryRequirements(dev, r.i, &q);
  VkMemoryAllocateInfo a = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = q.size,
    .memoryTypeIndex = type_of(q.memoryTypeBits, tiling == VK_IMAGE_TILING_LINEAR ? HOST : VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT) };
  OK(vkAllocateMemory(dev, &a, 0, &r.m));
  OK(vkBindImageMemory(dev, r.i, r.m, 0));
  return r;
}
static void unimage(Image *i) { vkDestroyImage(dev, i->i, 0); vkFreeMemory(dev, i->m, 0); }
static VkImageView view(Image *i, VkImageAspectFlags aspect) {
  VkImageViewCreateInfo v = { .sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO, .image = i->i, .viewType = VK_IMAGE_VIEW_TYPE_2D, .format = i->format,
    .subresourceRange = { aspect, 0, 1, 0, 1 } };
  VkImageView out;
  OK(vkCreateImageView(dev, &v, 0, &out));
  return out;
}
static VkShaderModule shader(const uint32_t *code, size_t size) {
  VkShaderModuleCreateInfo m = { .sType = VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO, .codeSize = size, .pCode = code };
  VkShaderModule s;
  OK(vkCreateShaderModule(dev, &m, 0, &s));
  return s;
}
/* One invocation: binding 0 is the thing named, binding 1 the answers. */
static void compute(const uint32_t *code, size_t size, VkDescriptorType type, VkImageView v, VkBufferView bv, Buf *out, VkFilter filter) {
  VkDescriptorSetLayoutBinding b[2] = { { 0, type, 1, VK_SHADER_STAGE_COMPUTE_BIT, 0 }, { 1, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, VK_SHADER_STAGE_COMPUTE_BIT, 0 } };
  VkDescriptorSetLayoutCreateInfo li = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = 2, .pBindings = b };
  VkDescriptorSetLayout sl;
  OK(vkCreateDescriptorSetLayout(dev, &li, 0, &sl));
  VkPipelineLayoutCreateInfo pi = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = 1, .pSetLayouts = &sl };
  VkPipelineLayout pl;
  OK(vkCreatePipelineLayout(dev, &pi, 0, &pl));
  VkShaderModule m = shader(code, size);
  VkComputePipelineCreateInfo ci = { .sType = VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO, .layout = pl,
    .stage = { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_COMPUTE_BIT, .module = m, .pName = "main" } };
  VkPipeline p;
  VkResult made = vkCreateComputePipelines(dev, 0, 1, &ci, 0, &p);
  if (made) { printf("val pipeline.compute refused %d\n", made); vkDestroyShaderModule(dev, m, 0); return; }
  VkDescriptorPoolSize ps[2] = { { type, 1 }, { VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1 } };
  VkDescriptorPoolCreateInfo di = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 1, .poolSizeCount = 2, .pPoolSizes = ps };
  VkDescriptorPool dp;
  OK(vkCreateDescriptorPool(dev, &di, 0, &dp));
  VkDescriptorSetAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = dp, .descriptorSetCount = 1, .pSetLayouts = &sl };
  VkDescriptorSet s;
  OK(vkAllocateDescriptorSets(dev, &ai, &s));
  VkSamplerCreateInfo smi = { .sType = VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO, .magFilter = filter, .minFilter = filter,
    .addressModeU = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE, .addressModeV = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE };
  VkSampler sm;
  OK(vkCreateSampler(dev, &smi, 0, &sm));
  VkDescriptorImageInfo ii = { sm, v, VK_IMAGE_LAYOUT_GENERAL };
  VkDescriptorBufferInfo oi = { out->b, 0, VK_WHOLE_SIZE };
  VkWriteDescriptorSet w[2] = { { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = s, .dstBinding = 0, .descriptorCount = 1, .descriptorType = type, .pImageInfo = &ii, .pTexelBufferView = &bv },
    { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = s, .dstBinding = 1, .descriptorCount = 1, .descriptorType = VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, .pBufferInfo = &oi } };
  vkUpdateDescriptorSets(dev, 2, w, 0, 0);
  VkCommandBuffer c = begin();
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_COMPUTE, p);
  vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_COMPUTE, pl, 0, 1, &s, 0, 0);
  vkCmdDispatch(c, 1, 1, 1);
  run(c);
  if (vkQueueWaitIdle(queue)) return;
  vkDestroySampler(dev, sm, 0); vkDestroyDescriptorPool(dev, dp, 0); vkDestroyPipeline(dev, p, 0); vkDestroyShaderModule(dev, m, 0);
  vkDestroyPipelineLayout(dev, pl, 0); vkDestroyDescriptorSetLayout(dev, sl, 0);
}
struct vin { VkBuffer b; VkFormat format; unsigned stride; };
/* Clears the image and draws over its left half: with `in` the colour is a vertex attribute, else pushed. */
static void draw(VkImageView v, VkFormat f, unsigned w, unsigned h, char kind, const float color[4], const VkClearValue *clear, int blend, const struct vin *in) {
  VkAttachmentDescription a = { .format = f, .samples = 1, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .storeOp = VK_ATTACHMENT_STORE_OP_STORE, .finalLayout = VK_IMAGE_LAYOUT_GENERAL };
  VkAttachmentReference ref = { 0, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL };
  VkSubpassDescription sub = { .colorAttachmentCount = 1, .pColorAttachments = &ref };
  VkRenderPassCreateInfo ri = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO, .attachmentCount = 1, .pAttachments = &a, .subpassCount = 1, .pSubpasses = &sub };
  VkRenderPass rp;
  OK(vkCreateRenderPass(dev, &ri, 0, &rp));
  VkFramebufferCreateInfo fi = { .sType = VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO, .renderPass = rp, .attachmentCount = 1, .pAttachments = &v, .width = w, .height = h, .layers = 1 };
  VkFramebuffer fb;
  OK(vkCreateFramebuffer(dev, &fi, 0, &fb));
  VkPushConstantRange pc = { VK_SHADER_STAGE_FRAGMENT_BIT, 0, 16 };
  VkPipelineLayoutCreateInfo pi = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .pushConstantRangeCount = 1, .pPushConstantRanges = &pc };
  VkPipelineLayout pl;
  OK(vkCreatePipelineLayout(dev, &pi, 0, &pl));
  VkShaderModule vs, fs;
  if (in) {
    vs = kind == 'u' ? shader(spv_attr_u, sizeof spv_attr_u) : kind == 'i' ? shader(spv_attr_i, sizeof spv_attr_i) : shader(spv_attr_f, sizeof spv_attr_f);
    fs = kind == 'u' ? shader(spv_pass_u, sizeof spv_pass_u) : kind == 'i' ? shader(spv_pass_i, sizeof spv_pass_i) : shader(spv_pass_f, sizeof spv_pass_f);
  } else {
    vs = shader(spv_tri, sizeof spv_tri);
    fs = kind == 'u' ? shader(spv_color_u, sizeof spv_color_u) : kind == 'i' ? shader(spv_color_i, sizeof spv_color_i) : shader(spv_color_f, sizeof spv_color_f);
  }
  VkPipelineShaderStageCreateInfo st[2] = { { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_VERTEX_BIT, .module = vs, .pName = "main" },
    { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_FRAGMENT_BIT, .module = fs, .pName = "main" } };
  VkVertexInputBindingDescription vb = { 0, in ? in->stride : 0, VK_VERTEX_INPUT_RATE_VERTEX };
  VkVertexInputAttributeDescription va = { 0, 0, in ? in->format : VK_FORMAT_UNDEFINED, 0 };
  VkPipelineVertexInputStateCreateInfo vi = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO };
  if (in) { vi.vertexBindingDescriptionCount = 1; vi.pVertexBindingDescriptions = &vb; vi.vertexAttributeDescriptionCount = 1; vi.pVertexAttributeDescriptions = &va; }
  VkPipelineInputAssemblyStateCreateInfo ia = { .sType = VK_STRUCTURE_TYPE_PIPELINE_INPUT_ASSEMBLY_STATE_CREATE_INFO, .topology = VK_PRIMITIVE_TOPOLOGY_TRIANGLE_LIST };
  VkViewport vpt = { 0, 0, (float)w, (float)h, 0, 1 };
  VkRect2D sc = { { 0, 0 }, { in ? w : w / 2, h } };
  VkPipelineViewportStateCreateInfo vp = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VIEWPORT_STATE_CREATE_INFO, .viewportCount = 1, .pViewports = &vpt, .scissorCount = 1, .pScissors = &sc };
  VkPipelineRasterizationStateCreateInfo rs = { .sType = VK_STRUCTURE_TYPE_PIPELINE_RASTERIZATION_STATE_CREATE_INFO, .lineWidth = 1 };
  VkPipelineMultisampleStateCreateInfo ms = { .sType = VK_STRUCTURE_TYPE_PIPELINE_MULTISAMPLE_STATE_CREATE_INFO, .rasterizationSamples = 1 };
  VkPipelineColorBlendAttachmentState ba = { .blendEnable = (VkBool32)blend, .srcColorBlendFactor = VK_BLEND_FACTOR_ONE, .dstColorBlendFactor = VK_BLEND_FACTOR_ONE,
    .srcAlphaBlendFactor = VK_BLEND_FACTOR_ONE, .dstAlphaBlendFactor = VK_BLEND_FACTOR_ZERO, .colorWriteMask = 15 };
  VkPipelineColorBlendStateCreateInfo cb = { .sType = VK_STRUCTURE_TYPE_PIPELINE_COLOR_BLEND_STATE_CREATE_INFO, .attachmentCount = 1, .pAttachments = &ba };
  VkGraphicsPipelineCreateInfo gi = { .sType = VK_STRUCTURE_TYPE_GRAPHICS_PIPELINE_CREATE_INFO, .stageCount = 2, .pStages = st, .pVertexInputState = &vi, .pInputAssemblyState = &ia,
    .pViewportState = &vp, .pRasterizationState = &rs, .pMultisampleState = &ms, .pColorBlendState = &cb, .layout = pl, .renderPass = rp };
  VkPipeline p;
  VkResult made = vkCreateGraphicsPipelines(dev, 0, 1, &gi, 0, &p);
  if (made) { printf("val pipeline.graphics.%d refused %d\n", f, made); return; }
  VkCommandBuffer c = begin();
  VkRenderPassBeginInfo bi = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO, .renderPass = rp, .framebuffer = fb, .renderArea = { { 0, 0 }, { w, h } }, .clearValueCount = 1, .pClearValues = clear };
  vkCmdBeginRenderPass(c, &bi, VK_SUBPASS_CONTENTS_INLINE);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
  if (in) { VkDeviceSize zero = 0; vkCmdBindVertexBuffers(c, 0, 1, &in->b, &zero); }
  vkCmdPushConstants(c, pl, VK_SHADER_STAGE_FRAGMENT_BIT, 0, 16, color);
  vkCmdDraw(c, 3, 1, 0, 0);
  vkCmdEndRenderPass(c);
  run(c);
  if (vkQueueWaitIdle(queue)) return;
  vkDestroyPipeline(dev, p, 0); vkDestroyShaderModule(dev, vs, 0); vkDestroyShaderModule(dev, fs, 0);
  vkDestroyPipelineLayout(dev, pl, 0); vkDestroyFramebuffer(dev, fb, 0); vkDestroyRenderPass(dev, rp, 0);
}
