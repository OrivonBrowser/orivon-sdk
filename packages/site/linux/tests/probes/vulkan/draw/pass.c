// Passes, descriptors and draws as real programs use them.
#include "lib.h"
#include "../../../vk/draw.h"

static struct target one, four;
static char id[96];
static VkPipeline plain_pipe, scissored;

static VkRenderPass pass_of(VkAttachmentLoadOp load, VkAttachmentStoreOp store) {
  VkAttachmentDescription a[2] = {
    { .format = VK_FORMAT_R8G8B8A8_UNORM, .samples = 1, .loadOp = load, .storeOp = store, .initialLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL, .finalLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL },
    { .format = DS, .samples = 1, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .storeOp = VK_ATTACHMENT_STORE_OP_DONT_CARE, .stencilLoadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .finalLayout = VK_IMAGE_LAYOUT_DEPTH_STENCIL_ATTACHMENT_OPTIMAL } };
  VkAttachmentReference c = { 0, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL }, d = { 1, VK_IMAGE_LAYOUT_DEPTH_STENCIL_ATTACHMENT_OPTIMAL };
  VkSubpassDescription sub = { .colorAttachmentCount = 1, .pColorAttachments = &c, .pDepthStencilAttachment = &d };
  VkRenderPassCreateInfo rc = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO, .attachmentCount = 2, .pAttachments = a, .subpassCount = 1, .pSubpasses = &sub };
  VkRenderPass p;
  CHECK(vkCreateRenderPass(device, &rc, 0, &p));
  return p;
}
static void begin_area(VkCommandBuffer c, VkRenderPass pass, VkRect2D area, VkSubpassContents how, float r) {
  VkClearValue clear[2] = { { .color = { .float32 = { r, 0.4f, 0.6f, 0.8f } } }, { .depthStencil = { 1, 0 } } };
  VkRenderPassBeginInfo bi = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO, .renderPass = pass, .framebuffer = one.fb, .renderArea = area, .clearValueCount = 2, .pClearValues = clear };
  vkCmdBeginRenderPass(c, &bi, how);
}
static const VkRect2D WHOLE = { { 0, 0 }, { SIDE, SIDE } };

static void loads(void) {
  static const char *const LOADS[] = { "LOAD", "CLEAR", "DONT_CARE" };
  for (int load = 0; load < 2; load++) for (int store = 0; store < 2; store++) for (int part = 0; part < 2; part++) {
    snprintf(id, sizeof id, "pass.%s.%s.%s", LOADS[load], store ? "DONT_CARE" : "STORE", part ? "part" : "whole");
    if (!started(id)) continue;
    VkCommandBuffer c = vkt_begin();
    begin_area(c, one.pass, WHOLE, VK_SUBPASS_CONTENTS_INLINE, 0.9f);
    vkCmdEndRenderPass(c);
    VkRect2D area = part ? (VkRect2D){ { 4, 8 }, { 17, 13 } } : WHOLE;
    begin_area(c, pass_of(load, store), area, VK_SUBPASS_CONTENTS_INLINE, 0.1f);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, scissored);
    vkCmdSetScissor(c, 0, 1, &area); /* drawing stays inside the render area, as it must */
    quad(c, -1, -1, 0.1f, 0.1f, 0.5f, 0.5f, 0, 1, 0, 1);
    vkCmdEndRenderPass(c);
    vkt_run(c);
    if (store) { /* what a discarded pass leaves is nothing to compare */ printf("case %s done\n", id); continue; }
    report(id, &one, 0);
  }
  if (started("pass.clearAttachments")) {
    VkCommandBuffer c = vkt_begin();
    begin_area(c, one.pass, WHOLE, VK_SUBPASS_CONTENTS_INLINE, 0.2f);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, plain_pipe);
    quad(c, -1, -1, 1, 1, 0.5f, 0.5f, 1, 0, 0, 1);
    VkClearAttachment at[2] = { { VK_IMAGE_ASPECT_COLOR_BIT, 0, { .color = { .float32 = { 0, 1, 0, 1 } } } }, { VK_IMAGE_ASPECT_DEPTH_BIT | VK_IMAGE_ASPECT_STENCIL_BIT, 0, { .depthStencil = { 0.25f, 9 } } } };
    VkClearRect rects[2] = { { { { 2, 2 }, { 9, 7 } }, 0, 1 }, { { { 16, 16 }, { 16, 16 } }, 0, 1 } };
    vkCmdClearAttachments(c, 2, at, 2, rects);
    quad(c, -0.2f, -0.2f, 0.6f, 0.6f, 0.5f, 0.5f, 0, 0, 1, 1);
    vkCmdEndRenderPass(c);
    vkt_run(c);
    report("pass.clearAttachments", &one, 3);
  }
  if (started("secondary")) {
    VkCommandBufferAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO, .commandPool = pool, .level = VK_COMMAND_BUFFER_LEVEL_SECONDARY, .commandBufferCount = 2 };
    VkCommandBuffer s[2], c;
    CHECK(vkAllocateCommandBuffers(device, &ai, s));
    for (int i = 0; i < 2; i++) {
      VkCommandBufferInheritanceInfo in = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_INHERITANCE_INFO, .renderPass = one.pass, .framebuffer = one.fb };
      VkCommandBufferBeginInfo bi = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO, .flags = VK_COMMAND_BUFFER_USAGE_RENDER_PASS_CONTINUE_BIT, .pInheritanceInfo = &in };
      CHECK(vkBeginCommandBuffer(s[i], &bi));
      vkCmdBindPipeline(s[i], VK_PIPELINE_BIND_POINT_GRAPHICS, plain_pipe);
      quad(s[i], -1 + i, -1 + i, 0.3f + i * 0.5f, 0.3f + i * 0.5f, 0.5f, 0.5f, i, 1 - i, 0.5f, 1);
      CHECK(vkEndCommandBuffer(s[i]));
    }
    c = vkt_begin();
    begin_area(c, one.pass, WHOLE, VK_SUBPASS_CONTENTS_SECONDARY_COMMAND_BUFFERS, 0.2f);
    vkCmdExecuteCommands(c, 2, s);
    vkCmdExecuteCommands(c, 1, s);
    vkCmdEndRenderPass(c);
    vkt_run(c);
    report("secondary", &one, 0);
  }
}

struct vertex { float pos[4]; uint8_t col[4]; };
static void draws(void) {
  static const struct vertex verts[] = { { { -1, -1, 0, 1 }, { 255, 0, 0, 255 } }, { { 1, -1, 0, 1 }, { 0, 255, 0, 255 } }, { { -1, 1, 0, 1 }, { 0, 0, 255, 255 } }, { { 1, 1, 0, 1 }, { 255, 255, 0, 255 } } };
  static const float shifts[][2] = { { -0.7f, -0.7f }, { 0, -0.6f }, { 0.5f, -0.2f }, { -0.6f, 0.4f }, { 0.1f, 0.5f } };
  static const uint16_t index[] = { 0, 1, 2, 2, 1, 3 };
  struct buffer vb = vkt_buffer(sizeof verts, VK_BUFFER_USAGE_VERTEX_BUFFER_BIT, HOST, verts), sb = vkt_buffer(sizeof shifts, VK_BUFFER_USAGE_VERTEX_BUFFER_BIT, HOST, shifts),
    ib = vkt_buffer(sizeof index, VK_BUFFER_USAGE_INDEX_BUFFER_BIT, HOST, index);
  VkVertexInputBindingDescription binds[2] = { { 0, sizeof(struct vertex), VK_VERTEX_INPUT_RATE_VERTEX }, { 1, 8, VK_VERTEX_INPUT_RATE_INSTANCE } };
  VkVertexInputAttributeDescription attrs[3] = { { 0, 0, VK_FORMAT_R32G32B32A32_SFLOAT, 0 }, { 1, 0, VK_FORMAT_R8G8B8A8_UNORM, 16 }, { 2, 1, VK_FORMAT_R32G32_SFLOAT, 0 } };
  VkPipelineVertexInputStateCreateInfo vi = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO, .vertexBindingDescriptionCount = 2, .pVertexBindingDescriptions = binds, .vertexAttributeDescriptionCount = 3, .pVertexAttributeDescriptions = attrs };
  VkPipeline p = vkt_pipeline(one.pass, layout, MODULE(in_vert), m_q_frag, 0, &vi, 0, 0, 0);
  struct { uint32_t count, inst, first; int32_t base; uint32_t firstInst; uint32_t pad[3]; } indexed[3] = { { 6, 1, 0, 0, 0, { 0 } }, { 3, 2, 3, 0, 2, { 0 } }, { 6, 1, 0, 0, 4, { 0 } } };
  struct { uint32_t verts, inst, first, firstInst; } direct[3] = { { 3, 1, 0, 0 }, { 3, 2, 1, 1 }, { 3, 1, 0, 3 } };
  struct buffer ii = vkt_buffer(sizeof indexed, VK_BUFFER_USAGE_INDIRECT_BUFFER_BIT, HOST, indexed), di = vkt_buffer(sizeof direct, VK_BUFFER_USAGE_INDIRECT_BUFFER_BIT, HOST, direct);
  static const char *const NAMES[] = { "draw.instanced", "draw.firstInstance", "draw.indexed", "draw.vertexOffset", "draw.indirect", "draw.indirect.count3", "draw.indexedIndirect", "draw.indexedIndirect.count3", "draw.bindOffset" };
  VkPhysicalDeviceFeatures has;
  vkGetPhysicalDeviceFeatures(gpu, &has);
  for (int k = 0; k < 9; k++) {
    if (!started(NAMES[k])) continue;
    VkCommandBuffer c = vkt_begin();
    begin_area(c, one.pass, WHOLE, VK_SUBPASS_CONTENTS_INLINE, 0.2f);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
    VkBuffer b[2] = { vb.b, sb.b };
    VkDeviceSize off[2] = { k == 8 ? sizeof(struct vertex) : 0, k == 8 ? 8 : 0 };
    vkCmdBindVertexBuffers(c, 0, 2, b, off);
    vkCmdBindIndexBuffer(c, ib.b, k == 8 ? 2 : 0, VK_INDEX_TYPE_UINT16);
    VkViewport v = { 0, 0, SIDE, SIDE, 0, 1 };
    vkCmdSetViewport(c, 0, 1, &v); vkCmdSetScissor(c, 0, 1, &WHOLE);
    if (k == 0) vkCmdDraw(c, 3, 4, 0, 0);
    else if (k == 1) vkCmdDraw(c, 3, 2, 1, 3);
    else if (k == 2) vkCmdDrawIndexed(c, 6, 3, 0, 0, 1);
    else if (k == 3) vkCmdDrawIndexed(c, 3, 2, 0, 1, 2);
    else if (k == 4) vkCmdDrawIndirect(c, di.b, 16, 1, 16);
    else if (k == 5) vkCmdDrawIndirect(c, di.b, 0, 3, 16);
    else if (k == 6) vkCmdDrawIndexedIndirect(c, ii.b, 32, 1, 32);
    else if (k == 7) vkCmdDrawIndexedIndirect(c, ii.b, 0, 3, 32);
    else vkCmdDrawIndexed(c, 3, 2, 0, 0, 0);
    vkCmdEndRenderPass(c);
    vkt_run(c);
    report(NAMES[k], &one, 0);
  }
}

static void descriptors(void) {
  VkDescriptorSetLayoutBinding b[3] = { { 0, VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER, 2, VK_SHADER_STAGE_FRAGMENT_BIT, 0 }, { 1, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, VK_SHADER_STAGE_FRAGMENT_BIT, 0 }, { 2, VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER_DYNAMIC, 1, VK_SHADER_STAGE_FRAGMENT_BIT, 0 } };
  VkDescriptorSetLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = 3, .pBindings = b };
  VkDescriptorSetLayout dl;
  CHECK(vkCreateDescriptorSetLayout(device, &lc, 0, &dl));
  VkDescriptorPoolSize sizes[3] = { { VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER, 8 }, { VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 4 }, { VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER_DYNAMIC, 4 } };
  VkDescriptorPoolCreateInfo dp = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 4, .poolSizeCount = 3, .pPoolSizes = sizes };
  VkDescriptorPool pool_d;
  CHECK(vkCreateDescriptorPool(device, &dp, 0, &pool_d));
  VkDescriptorSetLayout both[2] = { dl, dl };
  VkDescriptorSetAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = pool_d, .descriptorSetCount = 2, .pSetLayouts = both };
  VkDescriptorSet set[2];
  CHECK(vkAllocateDescriptorSets(device, &ai, set));
  VkPushConstantRange range = { VK_SHADER_STAGE_VERTEX_BIT | VK_SHADER_STAGE_FRAGMENT_BIT, 0, sizeof(struct push) };
  VkPipelineLayoutCreateInfo pl = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = 1, .pSetLayouts = &dl, .pushConstantRangeCount = 1, .pPushConstantRanges = &range };
  VkPipelineLayout l;
  CHECK(vkCreatePipelineLayout(device, &pl, 0, &l));
  float data[4096] = { 0 };
  float values[6][4] = { { 0.9f, 0.5f, 0.2f, 1 }, { 0.2f, 0.8f, 0.1f, 0 }, { 0.4f, 0.1f, 0.9f, 0 }, { 0.5f, 0.5f, 0.1f, 0 }, { 0.1f, 0.9f, 0.5f, 0 }, { 0.8f, 0.1f, 0.1f, 0 } };
  for (int i = 0; i < 6; i++) memcpy(data + i * 64, values[i], 16); /* 256 bytes apart */
  struct buffer u = vkt_buffer(sizeof data, VK_BUFFER_USAGE_UNIFORM_BUFFER_BIT | VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, HOST, data);
  VkDescriptorBufferInfo ub[2] = { { u.b, 0, 16 }, { u.b, 256, 16 } }, sb = { u.b, 512, 16 }, db = { u.b, 768, 16 };
  VkWriteDescriptorSet w[3] = {
    { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = set[0], .dstBinding = 0, .descriptorCount = 2, .descriptorType = VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER, .pBufferInfo = ub },
    { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = set[0], .dstBinding = 1, .descriptorCount = 1, .descriptorType = VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, .pBufferInfo = &sb },
    { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = set[0], .dstBinding = 2, .descriptorCount = 1, .descriptorType = VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER_DYNAMIC, .pBufferInfo = &db } };
  vkUpdateDescriptorSets(device, 3, w, 0, 0);
  VkCopyDescriptorSet copy[3];
  for (int i = 0; i < 3; i++) copy[i] = (VkCopyDescriptorSet){ .sType = VK_STRUCTURE_TYPE_COPY_DESCRIPTOR_SET, .srcSet = set[0], .srcBinding = i, .dstSet = set[1], .dstBinding = i, .descriptorCount = i == 0 ? 2 : 1 };
  vkUpdateDescriptorSets(device, 0, 0, 3, copy);
  struct state s = plain(); s.fs = MODULE(u_frag);
  VkPipelineLayout keep = layout; layout = l;
  VkPipeline p = pipe_make(&one, &s);
  static const char *const NAMES[] = { "set.written", "set.copied", "set.dynamicOffset", "set.pushBetween", "set.template", "set.updateAfter" };
  for (int k = 0; k < 6 && p; k++) {
    if (!started(NAMES[k])) continue;
    if (k == 4) {
      VkDescriptorUpdateTemplateEntry e[2] = { { 0, 0, 2, VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER, 0, sizeof *ub }, { 1, 0, 1, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, sizeof ub, 0 } };
      VkDescriptorUpdateTemplateCreateInfo tc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_UPDATE_TEMPLATE_CREATE_INFO, .descriptorUpdateEntryCount = 2, .pDescriptorUpdateEntries = e, .templateType = VK_DESCRIPTOR_UPDATE_TEMPLATE_TYPE_DESCRIPTOR_SET, .descriptorSetLayout = dl };
      VkDescriptorUpdateTemplate t;
      CHECK(vkCreateDescriptorUpdateTemplate(device, &tc, 0, &t));
      struct { VkDescriptorBufferInfo u[2], s; } from = { { { u.b, 1024, 16 }, { u.b, 1280, 16 } }, { u.b, 0, 16 } };
      vkUpdateDescriptorSetWithTemplate(device, set[1], t, &from);
    }
    VkCommandBuffer c = vkt_begin();
    begin_area(c, one.pass, WHOLE, VK_SUBPASS_CONTENTS_INLINE, 0.2f);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
    uint32_t dyn = k == 2 ? 512 : 0;
    vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_GRAPHICS, l, 0, 1, &set[k == 1 || k == 4 ? 1 : 0], 1, &dyn);
    quad(c, -1, -1, 0.1f, 0.1f, 0.5f, 0.5f, 1, 1, 1, 1);
    if (k == 2) { dyn = 256; vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_GRAPHICS, l, 0, 1, &set[0], 1, &dyn); }
    quad(c, 0, 0, 1, 1, 0.5f, 0.5f, 0.3f, 1, 0.5f, 1);
    vkCmdEndRenderPass(c);
    /* A host write before the submit is seen by it. */
    if (k == 5) ((float *)u.map)[0] = 0.1f;
    vkt_run(c);
    report(NAMES[k], &one, 0);
  }
  layout = keep;
}

/* Sampled images apart from a sampler the layout holds: the program writes the images alone. */
static void immutable(void) {
  if (!started("set.immutableSampler")) return;
  struct image img[2];
  VkCommandBuffer c = vkt_begin();
  for (int i = 0; i < 2; i++) {
    img[i] = attachment(VK_FORMAT_R8G8B8A8_UNORM, 1, VK_IMAGE_USAGE_SAMPLED_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
    VkClearColorValue v = { .float32 = { i ? 0.9f : 0.1f, 0.6f, i ? 0.2f : 0.8f, 1 } };
    VkImageSubresourceRange all = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 1 };
    vkCmdClearColorImage(c, img[i].i, VK_IMAGE_LAYOUT_GENERAL, &v, 1, &all);
  }
  vkt_run(c);
  VkSamplerCreateInfo sc = { .sType = VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO, .addressModeU = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE };
  VkSampler sampler;
  CHECK(vkCreateSampler(device, &sc, 0, &sampler));
  VkDescriptorSetLayoutBinding b[2] = { { 0, VK_DESCRIPTOR_TYPE_SAMPLER, 1, VK_SHADER_STAGE_FRAGMENT_BIT, &sampler }, { 1, VK_DESCRIPTOR_TYPE_SAMPLED_IMAGE, 2, VK_SHADER_STAGE_FRAGMENT_BIT, 0 } };
  VkDescriptorSetLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = 2, .pBindings = b };
  VkDescriptorSetLayout dl;
  CHECK(vkCreateDescriptorSetLayout(device, &lc, 0, &dl));
  VkDescriptorPoolSize sizes[2] = { { VK_DESCRIPTOR_TYPE_SAMPLER, 1 }, { VK_DESCRIPTOR_TYPE_SAMPLED_IMAGE, 2 } };
  VkDescriptorPoolCreateInfo dp = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 1, .poolSizeCount = 2, .pPoolSizes = sizes };
  VkDescriptorPool pool_d;
  CHECK(vkCreateDescriptorPool(device, &dp, 0, &pool_d));
  VkDescriptorSetAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = pool_d, .descriptorSetCount = 1, .pSetLayouts = &dl };
  VkDescriptorSet set;
  CHECK(vkAllocateDescriptorSets(device, &ai, &set));
  VkDescriptorImageInfo ii[2] = { { 0, img[0].v, VK_IMAGE_LAYOUT_GENERAL }, { 0, img[1].v, VK_IMAGE_LAYOUT_GENERAL } };
  VkWriteDescriptorSet w = { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = set, .dstBinding = 1, .descriptorCount = 2, .descriptorType = VK_DESCRIPTOR_TYPE_SAMPLED_IMAGE, .pImageInfo = ii };
  vkUpdateDescriptorSets(device, 1, &w, 0, 0);
  VkPushConstantRange range = { VK_SHADER_STAGE_VERTEX_BIT | VK_SHADER_STAGE_FRAGMENT_BIT, 0, sizeof(struct push) };
  VkPipelineLayoutCreateInfo pl = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = 1, .pSetLayouts = &dl, .pushConstantRangeCount = 1, .pPushConstantRanges = &range };
  VkPipelineLayout l;
  CHECK(vkCreatePipelineLayout(device, &pl, 0, &l));
  struct state s = plain(); s.fs = MODULE(sep_frag);
  VkPipelineLayout keep = layout; layout = l;
  VkPipeline p = pipe_make(&one, &s);
  c = vkt_begin();
  begin_area(c, one.pass, WHOLE, VK_SUBPASS_CONTENTS_INLINE, 0.2f);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
  vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_GRAPHICS, l, 0, 1, &set, 0, 0);
  quad(c, -0.8f, -0.8f, 0.8f, 0.8f, 0.5f, 0.5f, 0, 0, 0, 1);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  report("set.immutableSampler", &one, 0);
  layout = keep;
}

static void subpasses(void) {
  if (!started("subpass.input")) return;
  struct image a = attachment(VK_FORMAT_R8G8B8A8_UNORM, 1, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_INPUT_ATTACHMENT_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
  struct image o = attachment(VK_FORMAT_R8G8B8A8_UNORM, 1, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
  VkAttachmentDescription d[2] = {
    { .format = a.format, .samples = 1, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .storeOp = VK_ATTACHMENT_STORE_OP_DONT_CARE, .finalLayout = VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL },
    { .format = o.format, .samples = 1, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .storeOp = VK_ATTACHMENT_STORE_OP_STORE, .finalLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL } };
  VkAttachmentReference ra = { 0, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL }, ri = { 0, VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL }, ro = { 1, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL };
  VkSubpassDescription sub[2] = { { .colorAttachmentCount = 1, .pColorAttachments = &ra }, { .inputAttachmentCount = 1, .pInputAttachments = &ri, .colorAttachmentCount = 1, .pColorAttachments = &ro } };
  VkSubpassDependency dep = { 0, 1, VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT, VK_PIPELINE_STAGE_FRAGMENT_SHADER_BIT, VK_ACCESS_COLOR_ATTACHMENT_WRITE_BIT, VK_ACCESS_INPUT_ATTACHMENT_READ_BIT, VK_DEPENDENCY_BY_REGION_BIT };
  VkRenderPassCreateInfo rc = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO, .attachmentCount = 2, .pAttachments = d, .subpassCount = 2, .pSubpasses = sub, .dependencyCount = 1, .pDependencies = &dep };
  VkRenderPass rp;
  CHECK(vkCreateRenderPass(device, &rc, 0, &rp));
  VkImageView views[2] = { a.v, o.v };
  VkFramebufferCreateInfo fc = { .sType = VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO, .renderPass = rp, .attachmentCount = 2, .pAttachments = views, .width = SIDE, .height = SIDE, .layers = 1 };
  VkFramebuffer fb;
  CHECK(vkCreateFramebuffer(device, &fc, 0, &fb));
  VkDescriptorSetLayoutBinding b = { 0, VK_DESCRIPTOR_TYPE_INPUT_ATTACHMENT, 1, VK_SHADER_STAGE_FRAGMENT_BIT, 0 };
  VkDescriptorSetLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = 1, .pBindings = &b };
  VkDescriptorSetLayout dl;
  CHECK(vkCreateDescriptorSetLayout(device, &lc, 0, &dl));
  VkDescriptorPoolSize size = { VK_DESCRIPTOR_TYPE_INPUT_ATTACHMENT, 1 };
  VkDescriptorPoolCreateInfo dp = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 1, .poolSizeCount = 1, .pPoolSizes = &size };
  VkDescriptorPool pool_d;
  CHECK(vkCreateDescriptorPool(device, &dp, 0, &pool_d));
  VkDescriptorSetAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = pool_d, .descriptorSetCount = 1, .pSetLayouts = &dl };
  VkDescriptorSet set;
  CHECK(vkAllocateDescriptorSets(device, &ai, &set));
  VkDescriptorImageInfo ii = { 0, a.v, VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL };
  VkWriteDescriptorSet w = { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = set, .descriptorCount = 1, .descriptorType = VK_DESCRIPTOR_TYPE_INPUT_ATTACHMENT, .pImageInfo = &ii };
  vkUpdateDescriptorSets(device, 1, &w, 0, 0);
  VkPipelineLayoutCreateInfo pl = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = 1, .pSetLayouts = &dl };
  VkPipelineLayout l;
  CHECK(vkCreatePipelineLayout(device, &pl, 0, &l));
  VkPipeline first = vkt_pipeline(rp, layout, m_q_vert, m_q_frag, 0, 0, 0, 0, 0);
  struct target t = one; t.pass = rp;
  struct state s = plain(); s.vs = MODULE(t_vert); s.fs = MODULE(sub_frag);
  VkGraphicsPipelineCreateInfo pc = { .sType = VK_STRUCTURE_TYPE_GRAPHICS_PIPELINE_CREATE_INFO };
  VkPipelineShaderStageCreateInfo st[2] = {
    { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_VERTEX_BIT, .module = s.vs, .pName = "main" },
    { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_FRAGMENT_BIT, .module = s.fs, .pName = "main" } };
  VkPipelineVertexInputStateCreateInfo vi = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO };
  VkPipelineInputAssemblyStateCreateInfo ia = { .sType = VK_STRUCTURE_TYPE_PIPELINE_INPUT_ASSEMBLY_STATE_CREATE_INFO, .topology = VK_PRIMITIVE_TOPOLOGY_TRIANGLE_LIST };
  VkPipelineViewportStateCreateInfo vp = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VIEWPORT_STATE_CREATE_INFO, .viewportCount = 1, .scissorCount = 1, .pViewports = &s.viewport, .pScissors = &s.scissor };
  VkPipelineRasterizationStateCreateInfo rs = { .sType = VK_STRUCTURE_TYPE_PIPELINE_RASTERIZATION_STATE_CREATE_INFO, .lineWidth = 1 };
  VkPipelineMultisampleStateCreateInfo ms = { .sType = VK_STRUCTURE_TYPE_PIPELINE_MULTISAMPLE_STATE_CREATE_INFO, .rasterizationSamples = 1 };
  VkPipelineColorBlendAttachmentState ba = { .colorWriteMask = 0xf };
  VkPipelineColorBlendStateCreateInfo cb = { .sType = VK_STRUCTURE_TYPE_PIPELINE_COLOR_BLEND_STATE_CREATE_INFO, .attachmentCount = 1, .pAttachments = &ba };
  pc.stageCount = 2; pc.pStages = st; pc.pVertexInputState = &vi; pc.pInputAssemblyState = &ia; pc.pViewportState = &vp; pc.pRasterizationState = &rs; pc.pMultisampleState = &ms; pc.pColorBlendState = &cb;
  pc.layout = l; pc.renderPass = rp; pc.subpass = 1;
  VkPipeline second;
  if (vkCreateGraphicsPipelines(device, 0, 1, &pc, 0, &second)) { printf("case subpass.input refused\n"); return; }
  VkCommandBuffer c = vkt_begin();
  VkClearValue clear[2] = { { .color = { .float32 = { 0.2f, 0.4f, 0.6f, 1 } } }, { .color = { .float32 = { 0, 0, 0, 1 } } } };
  VkRenderPassBeginInfo bi = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO, .renderPass = rp, .framebuffer = fb, .renderArea = WHOLE, .clearValueCount = 2, .pClearValues = clear };
  vkCmdBeginRenderPass(c, &bi, VK_SUBPASS_CONTENTS_INLINE);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, first);
  VkViewport v = { 0, 0, SIDE, SIDE, 0, 1 };
  vkCmdSetViewport(c, 0, 1, &v); vkCmdSetScissor(c, 0, 1, &WHOLE);
  quad(c, -1, -1, 0.3f, 0.3f, 0.5f, 0.5f, 1, 0.5f, 0, 1);
  vkCmdNextSubpass(c, VK_SUBPASS_CONTENTS_INLINE);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, second);
  vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_GRAPHICS, l, 0, 1, &set, 0, 0);
  vkCmdDraw(c, 3, 1, 0, 0);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  printf("case subpass.input ");
  grid_of(o.i, VK_IMAGE_ASPECT_COLOR_BIT, 4);
  printf("\n"); fflush(stdout);
}

/* Mip levels made by blits, then each level read; a shadow map drawn and compared. */
static void blits(void) {
  if (!started("mip.blit")) return;
  struct image img;
  VkImageCreateInfo ic = { .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .imageType = VK_IMAGE_TYPE_2D, .format = VK_FORMAT_R8G8B8A8_UNORM, .extent = { SIDE, SIDE, 1 }, .mipLevels = 3, .arrayLayers = 1, .samples = 1,
    .usage = VK_IMAGE_USAGE_TRANSFER_SRC_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT | VK_IMAGE_USAGE_SAMPLED_BIT };
  CHECK(vkCreateImage(device, &ic, 0, &img.i));
  VkMemoryRequirements r;
  vkGetImageMemoryRequirements(device, img.i, &r);
  VkDeviceMemory m;
  VkMemoryAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = r.size, .memoryTypeIndex = vkt_type(r.memoryTypeBits, VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT) };
  CHECK(vkAllocateMemory(device, &ai, 0, &m));
  CHECK(vkBindImageMemory(device, img.i, m, 0));
  VkCommandBuffer c = vkt_begin();
  begin_area(c, one.pass, WHOLE, VK_SUBPASS_CONTENTS_INLINE, 0.2f);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, plain_pipe);
  quad(c, -0.75f, -0.5f, 0.25f, 0.75f, 0.5f, 0.5f, 1, 0, 0.3f, 1);
  vkCmdEndRenderPass(c);
  VkImageBlit whole = { { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, { { 0 }, { SIDE, SIDE, 1 } }, { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, { { 0 }, { SIDE, SIDE, 1 } } };
  vkCmdBlitImage(c, one.color[0], VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL, img.i, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, 1, &whole, VK_FILTER_NEAREST);
  for (int level = 1; level < 3; level++) {
    VkImageBlit b = { { VK_IMAGE_ASPECT_COLOR_BIT, level - 1, 0, 1 }, { { 0 }, { SIDE >> (level - 1), SIDE >> (level - 1), 1 } }, { VK_IMAGE_ASPECT_COLOR_BIT, level, 0, 1 }, { { 0 }, { SIDE >> level, SIDE >> level, 1 } } };
    vkCmdBlitImage(c, img.i, VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL, img.i, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, 1, &b, VK_FILTER_LINEAR);
  }
  /* The last level stretched back over the picture, mirrored. */
  VkImageBlit back = { { VK_IMAGE_ASPECT_COLOR_BIT, 2, 0, 1 }, { { 0 }, { SIDE / 4, SIDE / 4, 1 } }, { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, { { SIDE, 0, 0 }, { 0, SIDE, 1 } } };
  VkImageCreateInfo oc = ic; oc.mipLevels = 1;
  VkImage out;
  CHECK(vkCreateImage(device, &oc, 0, &out));
  vkGetImageMemoryRequirements(device, out, &r);
  ai.allocationSize = r.size;
  CHECK(vkAllocateMemory(device, &ai, 0, &m));
  CHECK(vkBindImageMemory(device, out, m, 0));
  vkCmdBlitImage(c, img.i, VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL, out, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, 1, &back, VK_FILTER_LINEAR);
  vkt_run(c);
  printf("case mip.blit ");
  grid_of(out, VK_IMAGE_ASPECT_COLOR_BIT, 4);
  printf("\n"); fflush(stdout);
}

int main(int argc, char **argv) {
  if (argc > 1) only = argv[1];
  base_setup();
  one = target_make(1, 1);
  (void)four;
  struct state s = plain(); s.ndyn = 0;
  plain_pipe = pipe_make(&one, &s);
  s.dyn[s.ndyn++] = VK_DYNAMIC_STATE_SCISSOR;
  scissored = pipe_make(&one, &s);
  loads();
  draws();
  descriptors();
  immutable();
  subpasses();
  blits();
  printf("end\n");
  return 0;
}
