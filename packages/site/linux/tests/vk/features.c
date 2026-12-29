// A render pass into a four-sample image resolved at its end, blending, instances, an indirect
// draw, a secondary command buffer, vkCmdClearAttachments and image copies with rows of odd width.
#include "vkt.h"
#include "shaders.h"

int main(void) {
  vkt_open(0, 0);
  const uint32_t w = 201, h = 147;
  struct image one = vkt_image(VK_FORMAT_R8G8B8A8_UNORM, w, h, 1, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
  struct image many = { .format = VK_FORMAT_R8G8B8A8_UNORM };
  VkImageCreateInfo ic = { .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .imageType = VK_IMAGE_TYPE_2D, .format = VK_FORMAT_R8G8B8A8_UNORM, .extent = { w, h, 1 },
    .mipLevels = 1, .arrayLayers = 1, .samples = VK_SAMPLE_COUNT_4_BIT, .usage = VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT };
  CHECK(vkCreateImage(device, &ic, 0, &many.i));
  VkMemoryRequirements r;
  vkGetImageMemoryRequirements(device, many.i, &r);
  VkDeviceMemory m;
  VkMemoryAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = r.size, .memoryTypeIndex = vkt_type(r.memoryTypeBits, VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT) };
  CHECK(vkAllocateMemory(device, &ai, 0, &m));
  CHECK(vkBindImageMemory(device, many.i, m, 0));
  VkImageViewCreateInfo vc = { .sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO, .image = many.i, .viewType = VK_IMAGE_VIEW_TYPE_2D, .format = many.format, .subresourceRange = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 1 } };
  CHECK(vkCreateImageView(device, &vc, 0, &many.v));

  VkAttachmentDescription at[2] = {
    { .format = VK_FORMAT_R8G8B8A8_UNORM, .samples = VK_SAMPLE_COUNT_4_BIT, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .storeOp = VK_ATTACHMENT_STORE_OP_STORE, .finalLayout = VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL },
    { .format = VK_FORMAT_R8G8B8A8_UNORM, .samples = 1, .loadOp = VK_ATTACHMENT_LOAD_OP_DONT_CARE, .storeOp = VK_ATTACHMENT_STORE_OP_STORE, .finalLayout = VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL } };
  VkAttachmentReference multisampled = { 0, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL }, resolved = { 1, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL };
  VkSubpassDescription sub = { .colorAttachmentCount = 1, .pColorAttachments = &multisampled, .pResolveAttachments = &resolved };
  VkRenderPassCreateInfo rc = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO, .attachmentCount = 2, .pAttachments = at, .subpassCount = 1, .pSubpasses = &sub };
  VkRenderPass pass;
  CHECK(vkCreateRenderPass(device, &rc, 0, &pass));
  VkImageView views[2] = { many.v, one.v };
  VkFramebufferCreateInfo fc = { .sType = VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO, .renderPass = pass, .attachmentCount = 2, .pAttachments = views, .width = w, .height = h, .layers = 1 };
  VkFramebuffer fb;
  CHECK(vkCreateFramebuffer(device, &fc, 0, &fb));

  VkPipelineLayout layout;
  VkPipelineLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO };
  CHECK(vkCreatePipelineLayout(device, &lc, 0, &layout));
  VkPipelineShaderStageCreateInfo stages[2] = {
    { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_VERTEX_BIT, .module = vkt_shader(quad_vert_spv, sizeof quad_vert_spv), .pName = "main" },
    { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_FRAGMENT_BIT, .module = vkt_shader(quad_frag_spv, sizeof quad_frag_spv), .pName = "main" } };
  VkPipelineVertexInputStateCreateInfo vi = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO };
  VkPipelineInputAssemblyStateCreateInfo ia = { .sType = VK_STRUCTURE_TYPE_PIPELINE_INPUT_ASSEMBLY_STATE_CREATE_INFO, .topology = VK_PRIMITIVE_TOPOLOGY_TRIANGLE_STRIP };
  VkViewport viewport = { 0, 0, (float)w, (float)h, 0, 1 };
  VkRect2D whole = { { 0, 0 }, { w, h } };
  VkPipelineViewportStateCreateInfo vp = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VIEWPORT_STATE_CREATE_INFO, .viewportCount = 1, .pViewports = &viewport, .scissorCount = 1, .pScissors = &whole };
  VkPipelineRasterizationStateCreateInfo rs = { .sType = VK_STRUCTURE_TYPE_PIPELINE_RASTERIZATION_STATE_CREATE_INFO, .lineWidth = 1 };
  VkPipelineMultisampleStateCreateInfo ms = { .sType = VK_STRUCTURE_TYPE_PIPELINE_MULTISAMPLE_STATE_CREATE_INFO, .rasterizationSamples = VK_SAMPLE_COUNT_4_BIT };
  VkPipelineColorBlendAttachmentState ba = { 1, VK_BLEND_FACTOR_SRC_ALPHA, VK_BLEND_FACTOR_ONE_MINUS_SRC_ALPHA, VK_BLEND_OP_ADD, VK_BLEND_FACTOR_ONE, VK_BLEND_FACTOR_ZERO, VK_BLEND_OP_ADD, 0xf };
  VkPipelineColorBlendStateCreateInfo cb = { .sType = VK_STRUCTURE_TYPE_PIPELINE_COLOR_BLEND_STATE_CREATE_INFO, .attachmentCount = 1, .pAttachments = &ba };
  VkGraphicsPipelineCreateInfo pc = { .sType = VK_STRUCTURE_TYPE_GRAPHICS_PIPELINE_CREATE_INFO, .stageCount = 2, .pStages = stages, .pVertexInputState = &vi,
    .pInputAssemblyState = &ia, .pViewportState = &vp, .pRasterizationState = &rs, .pMultisampleState = &ms, .pColorBlendState = &cb, .layout = layout, .renderPass = pass };
  VkPipeline pipeline;
  CHECK(vkCreateGraphicsPipelines(device, 0, 1, &pc, 0, &pipeline));
  VkDrawIndirectCommand indirect = { 4, 2, 0, 3 };
  struct buffer ib = vkt_buffer(sizeof indirect, VK_BUFFER_USAGE_INDIRECT_BUFFER_BIT, HOST, &indirect);

  VkCommandBuffer secondary;
  VkCommandBufferAllocateInfo cai = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO, .commandPool = pool, .level = VK_COMMAND_BUFFER_LEVEL_SECONDARY, .commandBufferCount = 1 };
  CHECK(vkAllocateCommandBuffers(device, &cai, &secondary));
  VkCommandBufferInheritanceInfo inherit = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_INHERITANCE_INFO };
  VkCommandBufferBeginInfo sbi = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO, .pInheritanceInfo = &inherit };
  CHECK(vkBeginCommandBuffer(secondary, &sbi));
  CHECK(vkEndCommandBuffer(secondary));

  VkCommandBuffer c = vkt_begin();
  vkCmdExecuteCommands(c, 1, &secondary);
  VkClearValue background = { .color = { .float32 = { 0.2f, 0.2f, 0.2f, 1 } } };
  VkRenderPassBeginInfo bi = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO, .renderPass = pass, .framebuffer = fb, .renderArea = whole, .clearValueCount = 1, .pClearValues = &background };
  vkCmdBeginRenderPass(c, &bi, VK_SUBPASS_CONTENTS_INLINE);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, pipeline);
  vkCmdDraw(c, 4, 3, 0, 0);
  VkClearAttachment clear = { VK_IMAGE_ASPECT_COLOR_BIT, 0, { .color = { .float32 = { 1, 1, 0, 1 } } } };
  VkClearRect rect = { { { 150, 10 }, { 30, 40 } }, 0, 1 };
  vkCmdClearAttachments(c, 1, &clear, 1, &rect);
  vkCmdDrawIndirect(c, ib.b, 0, 1, sizeof indirect);
  vkCmdEndRenderPass(c);
  vkt_layout(c, one.i, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL, VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL);
  vkt_run(c);
  vkt_picture("features", one.i, w, h);

  // Rows of 13 pixels, 17 apart, out to a buffer and back into a corner of the image.
  struct buffer rows = vkt_buffer(17 * 4 * 9, VK_BUFFER_USAGE_TRANSFER_SRC_BIT | VK_BUFFER_USAGE_TRANSFER_DST_BIT, VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT, 0);
  c = vkt_begin();
  VkBufferImageCopy region = { .bufferRowLength = 17, .imageSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, .imageOffset = { 160, 20, 0 }, .imageExtent = { 13, 9, 1 } };
  vkCmdCopyImageToBuffer(c, one.i, VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL, rows.b, 1, &region);
  vkt_layout(c, one.i, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL);
  region.imageOffset = (VkOffset3D){ 3, 130, 0 };
  vkCmdCopyBufferToImage(c, rows.b, one.i, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, 1, &region);
  vkt_layout(c, one.i, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL);
  vkt_run(c);
  vkt_picture("features-copies", one.i, w, h);
  fprintf(stderr, "done\n");
  return 0;
}
