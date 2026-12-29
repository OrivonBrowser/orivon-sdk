// The draws and dispatches that cost the device before: a block that a dynamic offset carries past its buffer, and
// an indirect draw whose arguments lie in the buffer its fragments write. One line a check; the same on Linux.
#include <stdio.h>
#include <stdint.h>
#include <string.h>
#include <vulkan/vulkan.h>
#include "vkq.h"
#include "ring.comp.h"
#include "full.vert.h"
#include "count.frag.h"

static VkShaderModule module(const uint32_t *code, size_t size) {
  VkShaderModuleCreateInfo i = { .sType = VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO, .codeSize = size, .pCode = code };
  VkShaderModule m;
  OK(vkCreateShaderModule(dev, &i, 0, &m));
  return m;
}
struct set { VkDescriptorSetLayout sl; VkPipelineLayout pl; VkDescriptorSet s; };
static struct set set_of(uint32_t n, const VkDescriptorType *types, const Buf *const *bufs, const VkDeviceSize *ranges, VkShaderStageFlags stage) {
  struct set out;
  VkDescriptorSetLayoutBinding b[2];
  VkDescriptorPoolSize ps[2];
  for (uint32_t i = 0; i < n; i++) { b[i] = (VkDescriptorSetLayoutBinding){ i, types[i], 1, stage, 0 }; ps[i] = (VkDescriptorPoolSize){ types[i], 1 }; }
  VkDescriptorSetLayoutCreateInfo li = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = n, .pBindings = b };
  OK(vkCreateDescriptorSetLayout(dev, &li, 0, &out.sl));
  VkPipelineLayoutCreateInfo pi = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = 1, .pSetLayouts = &out.sl };
  OK(vkCreatePipelineLayout(dev, &pi, 0, &out.pl));
  VkDescriptorPoolCreateInfo di = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 1, .poolSizeCount = n, .pPoolSizes = ps };
  VkDescriptorPool dp;
  OK(vkCreateDescriptorPool(dev, &di, 0, &dp));
  VkDescriptorSetAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = dp, .descriptorSetCount = 1, .pSetLayouts = &out.sl };
  OK(vkAllocateDescriptorSets(dev, &ai, &out.s));
  for (uint32_t i = 0; i < n; i++) {
    VkDescriptorBufferInfo bi = { bufs[i]->b, 0, ranges[i] };
    VkWriteDescriptorSet w = { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = out.s, .dstBinding = i, .descriptorCount = 1, .descriptorType = types[i], .pBufferInfo = &bi };
    vkUpdateDescriptorSets(dev, 1, &w, 0, 0);
  }
  return out;
}

static void past_the_ring(void) {
  enum { SIZE = 1 << 20, AT = SIZE - 4096 };
  Buf ring = buffer(SIZE, VK_BUFFER_USAGE_UNIFORM_BUFFER_BIT), out = buffer(64, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT);
  uint32_t *words = ring.map;
  for (uint32_t i = 0; i < SIZE / 4; i++) words[i] = i;
  VkDescriptorType types[2] = { VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER_DYNAMIC, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER };
  const Buf *bufs[2] = { &ring, &out };
  VkDeviceSize ranges[2] = { 4096, VK_WHOLE_SIZE };
  struct set s = set_of(2, types, bufs, ranges, VK_SHADER_STAGE_COMPUTE_BIT);
  VkComputePipelineCreateInfo ci = { .sType = VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO, .layout = s.pl,
    .stage = { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_COMPUTE_BIT, .module = module(ring_spv, sizeof ring_spv), .pName = "main" } };
  VkPipeline p;
  OK(vkCreateComputePipelines(dev, 0, 1, &ci, 0, &p));
  uint32_t offset = AT;
  VkCommandBuffer c = begin();
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_COMPUTE, p);
  vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_COMPUTE, s.pl, 0, 1, &s.s, 1, &offset);
  vkCmdDispatch(c, 1, 1, 1);
  VkResult r = run(c);
  uint32_t *o = out.map;
  /* Past the range the program bound, only what is inside it is asked. */
  check(r == 0 && o[0] == AT / 4 && o[1] == AT / 4 + 1020, "f4-dynamic-offset-at-the-end", "result %d, words %u %u %u %u", r, o[0], o[1], o[2], o[3]);
}

static void indirect_in_what_is_written(void) {
  Buf both = buffer(1024, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT | VK_BUFFER_USAGE_INDIRECT_BUFFER_BIT);
  uint32_t *words = both.map;
  VkDrawIndirectCommand args = { 3, 1, 0, 0 };
  memcpy(words + 64, &args, sizeof args);
  VkImageCreateInfo ic = { .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .imageType = VK_IMAGE_TYPE_2D, .format = VK_FORMAT_R8G8B8A8_UNORM, .extent = { 4, 4, 1 },
    .mipLevels = 1, .arrayLayers = 1, .samples = 1, .usage = VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT };
  VkImage image;
  OK(vkCreateImage(dev, &ic, 0, &image));
  VkMemoryRequirements mr;
  vkGetImageMemoryRequirements(dev, image, &mr);
  VkMemoryAllocateInfo ma = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = mr.size, .memoryTypeIndex = type_of(mr.memoryTypeBits, 0) };
  VkDeviceMemory m;
  OK(vkAllocateMemory(dev, &ma, 0, &m));
  OK(vkBindImageMemory(dev, image, m, 0));
  VkImageViewCreateInfo vc = { .sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO, .image = image, .viewType = VK_IMAGE_VIEW_TYPE_2D, .format = ic.format,
    .subresourceRange = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 1 } };
  VkImageView view;
  OK(vkCreateImageView(dev, &vc, 0, &view));
  VkAttachmentDescription att = { .format = ic.format, .samples = 1, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .storeOp = VK_ATTACHMENT_STORE_OP_STORE, .finalLayout = VK_IMAGE_LAYOUT_GENERAL };
  VkAttachmentReference ref = { 0, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL };
  VkSubpassDescription sub = { .pipelineBindPoint = VK_PIPELINE_BIND_POINT_GRAPHICS, .colorAttachmentCount = 1, .pColorAttachments = &ref };
  VkRenderPassCreateInfo rp = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO, .attachmentCount = 1, .pAttachments = &att, .subpassCount = 1, .pSubpasses = &sub };
  VkRenderPass pass;
  OK(vkCreateRenderPass(dev, &rp, 0, &pass));
  VkFramebufferCreateInfo fc = { .sType = VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO, .renderPass = pass, .attachmentCount = 1, .pAttachments = &view, .width = 4, .height = 4, .layers = 1 };
  VkFramebuffer fb;
  OK(vkCreateFramebuffer(dev, &fc, 0, &fb));
  VkDescriptorType type = VK_DESCRIPTOR_TYPE_STORAGE_BUFFER;
  const Buf *bufs[1] = { &both };
  VkDeviceSize range = 16;
  struct set s = set_of(1, &type, bufs, &range, VK_SHADER_STAGE_FRAGMENT_BIT);
  VkPipelineShaderStageCreateInfo stages[2] = {
    { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_VERTEX_BIT, .module = module(full_spv, sizeof full_spv), .pName = "main" },
    { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_FRAGMENT_BIT, .module = module(count_spv, sizeof count_spv), .pName = "main" } };
  VkPipelineVertexInputStateCreateInfo vi = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO };
  VkPipelineInputAssemblyStateCreateInfo ia = { .sType = VK_STRUCTURE_TYPE_PIPELINE_INPUT_ASSEMBLY_STATE_CREATE_INFO, .topology = VK_PRIMITIVE_TOPOLOGY_TRIANGLE_LIST };
  VkViewport viewport = { 0, 0, 4, 4, 0, 1 };
  VkRect2D scissor = { { 0, 0 }, { 4, 4 } };
  VkPipelineViewportStateCreateInfo vp = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VIEWPORT_STATE_CREATE_INFO, .viewportCount = 1, .pViewports = &viewport, .scissorCount = 1, .pScissors = &scissor };
  VkPipelineRasterizationStateCreateInfo rs = { .sType = VK_STRUCTURE_TYPE_PIPELINE_RASTERIZATION_STATE_CREATE_INFO, .lineWidth = 1 };
  VkPipelineMultisampleStateCreateInfo ms = { .sType = VK_STRUCTURE_TYPE_PIPELINE_MULTISAMPLE_STATE_CREATE_INFO, .rasterizationSamples = 1 };
  VkPipelineColorBlendAttachmentState blend = { .colorWriteMask = 15 };
  VkPipelineColorBlendStateCreateInfo cb = { .sType = VK_STRUCTURE_TYPE_PIPELINE_COLOR_BLEND_STATE_CREATE_INFO, .attachmentCount = 1, .pAttachments = &blend };
  VkGraphicsPipelineCreateInfo gp = { .sType = VK_STRUCTURE_TYPE_GRAPHICS_PIPELINE_CREATE_INFO, .stageCount = 2, .pStages = stages, .pVertexInputState = &vi,
    .pInputAssemblyState = &ia, .pViewportState = &vp, .pRasterizationState = &rs, .pMultisampleState = &ms, .pColorBlendState = &cb, .layout = s.pl, .renderPass = pass };
  VkPipeline p;
  OK(vkCreateGraphicsPipelines(dev, 0, 1, &gp, 0, &p));
  VkCommandBuffer c = begin();
  VkClearValue clear = { 0 };
  VkRenderPassBeginInfo rb = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO, .renderPass = pass, .framebuffer = fb, .renderArea = scissor, .clearValueCount = 1, .pClearValues = &clear };
  vkCmdBeginRenderPass(c, &rb, VK_SUBPASS_CONTENTS_INLINE);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
  vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_GRAPHICS, s.pl, 0, 1, &s.s, 0, 0);
  vkCmdDrawIndirect(c, both.b, 256, 1, 16);
  vkCmdDrawIndirect(c, both.b, 256, 1, 16);
  vkCmdEndRenderPass(c);
  VkMemoryBarrier mb = { .sType = VK_STRUCTURE_TYPE_MEMORY_BARRIER, .srcAccessMask = VK_ACCESS_SHADER_WRITE_BIT, .dstAccessMask = VK_ACCESS_HOST_READ_BIT };
  vkCmdPipelineBarrier(c, VK_PIPELINE_STAGE_FRAGMENT_SHADER_BIT, VK_PIPELINE_STAGE_HOST_BIT, 0, 1, &mb, 0, 0, 0, 0);
  VkResult r = run(c);
  check(r == 0 && words[0] == 32, "f3-indirect-draw-in-a-written-buffer", "result %d, counted %u", r, words[0]);

  /* A query begun outside a pass: it sees a draw, then nothing where no pass comes. */
  VkQueryPoolCreateInfo qi = { .sType = VK_STRUCTURE_TYPE_QUERY_POOL_CREATE_INFO, .queryType = VK_QUERY_TYPE_OCCLUSION, .queryCount = 2 };
  VkQueryPool pool_;
  OK(vkCreateQueryPool(dev, &qi, 0, &pool_));
  Buf res = buffer(64, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
  uint32_t *got = res.map;
  for (int round = 0; round < 2; round++) {
    c = begin();
    vkCmdResetQueryPool(c, pool_, 0, 2);
    vkCmdBeginQuery(c, pool_, 0, 0);
    if (!round) {
      vkCmdBeginRenderPass(c, &rb, VK_SUBPASS_CONTENTS_INLINE);
      vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
      vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_GRAPHICS, s.pl, 0, 1, &s.s, 0, 0);
      vkCmdDraw(c, 3, 1, 0, 0);
      vkCmdEndRenderPass(c);
    }
    vkCmdEndQuery(c, pool_, 0);
    vkCmdCopyQueryPoolResults(c, pool_, 0, 1, res.b, 0, 4, VK_QUERY_RESULT_WAIT_BIT);
    r = run(c);
    check(r == 0 && (round ? got[0] == 0 : got[0] != 0), round ? "f9-a-query-with-no-pass-sees-nothing" : "f9-a-query-around-a-pass-sees-it", "result %d, %u", r, got[0]);
  }
  got[0] = 0xabababab;
  c = begin();
  vkCmdResetQueryPool(c, pool_, 0, 2);
  vkCmdCopyQueryPoolResults(c, pool_, 1, 1, res.b, 0, 4, 0);
  r = run(c);
  check(r == 0 && got[0] == 0xabababab, "f19-a-result-not-available-stays", "result %d, %x", r, got[0]);
}

static VkImage image_of(VkImageType type, uint32_t deep) {
  VkImageCreateInfo ic = { .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .imageType = type, .format = VK_FORMAT_R8G8B8A8_UNORM, .extent = { 4, 4, deep },
    .mipLevels = 1, .arrayLayers = 1, .samples = 1, .usage = VK_IMAGE_USAGE_TRANSFER_SRC_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT };
  VkImage image;
  OK(vkCreateImage(dev, &ic, 0, &image));
  VkMemoryRequirements mr;
  vkGetImageMemoryRequirements(dev, image, &mr);
  VkMemoryAllocateInfo ma = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = mr.size, .memoryTypeIndex = type_of(mr.memoryTypeBits, 0) };
  VkDeviceMemory m;
  OK(vkAllocateMemory(dev, &ma, 0, &m));
  OK(vkBindImageMemory(dev, image, m, 0));
  return image;
}

/* The specification's dstOffsets name the slice; Mesa's lavapipe writes slice 0 here, so it fails on Linux. */
static void blit_into_a_slice(void) {
  VkImage flat = image_of(VK_IMAGE_TYPE_2D, 1), deep = image_of(VK_IMAGE_TYPE_3D, 4);
  Buf out = buffer(4 * 4 * 4 * 4, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
  VkCommandBuffer c = begin();
  barrier(c, flat, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_UNDEFINED, VK_IMAGE_LAYOUT_GENERAL);
  barrier(c, deep, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_UNDEFINED, VK_IMAGE_LAYOUT_GENERAL);
  VkImageSubresourceRange all = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 1 };
  VkClearColorValue white = { .float32 = { 1, 1, 1, 1 } }, black = { .float32 = { 0, 0, 0, 0 } };
  vkCmdClearColorImage(c, flat, VK_IMAGE_LAYOUT_GENERAL, &white, 1, &all);
  vkCmdClearColorImage(c, deep, VK_IMAGE_LAYOUT_GENERAL, &black, 1, &all);
  barrier(c, flat, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_GENERAL, VK_IMAGE_LAYOUT_GENERAL);
  barrier(c, deep, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_GENERAL, VK_IMAGE_LAYOUT_GENERAL);
  VkImageBlit blit = { .srcSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, .srcOffsets = { { 0, 0, 0 }, { 4, 4, 1 } },
    .dstSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, .dstOffsets = { { 0, 0, 2 }, { 4, 4, 3 } } };
  vkCmdBlitImage(c, flat, VK_IMAGE_LAYOUT_GENERAL, deep, VK_IMAGE_LAYOUT_GENERAL, 1, &blit, VK_FILTER_NEAREST);
  barrier(c, deep, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_GENERAL, VK_IMAGE_LAYOUT_GENERAL);
  VkBufferImageCopy copy = { .imageSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, .imageExtent = { 4, 4, 4 } };
  vkCmdCopyImageToBuffer(c, deep, VK_IMAGE_LAYOUT_GENERAL, out.b, 1, &copy);
  VkResult r = run(c);
  uint32_t *o = out.map;
  check(r == 0 && o[0] == 0 && o[32] == 0xffffffffu, "f21-a-blit-into-a-slice-of-a-3d-image", "result %d, slice 0 %x, slice 2 %x", r, o[0], o[32]);
}

int main(void) {
  setup();
  past_the_ring();
  indirect_in_what_is_written();
  blit_into_a_slice();
  /* The device is there afterwards. */
  Buf b = buffer(16, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
  VkCommandBuffer c = begin();
  vkCmdFillBuffer(c, b.b, 0, 16, 7);
  VkResult r = run(c);
  check(r == 0 && *(uint32_t *)b.map == 7, "f3f4-the-device-lasts", "result %d", r);
  return done();
}
