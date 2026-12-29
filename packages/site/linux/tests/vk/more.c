// What programs ask beyond the plain: arrays of descriptors and copies of them, triangle fans, occlusion
// queries, resolves, a render area smaller than its framebuffer, swizzled views, a depth image read as it
// is, an input attachment, depth bias and stencil masks set by commands, a texel buffer. One picture each.
#include "vkt.h"
#include "more.h"
#include "shaders.h"

#define MODULE(name) vkt_shader(name##_spv, sizeof name##_spv)
#define BIND(c, s) vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_GRAPHICS, (s).pipeline, 0, 1, &(s).set, 0, 0)
#define PIPE(c, p) vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p)

static VkSampler nearest(void) {
  VkSamplerCreateInfo sc = { .sType = VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO };
  VkSampler s;
  CHECK(vkCreateSampler(device, &sc, 0, &s));
  return s;
}
static void write_image(VkDescriptorSet set, uint32_t binding, uint32_t element, VkDescriptorType type, VkSampler sampler, VkImageView view) {
  VkDescriptorImageInfo ii = { sampler, view, VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL };
  VkWriteDescriptorSet w = { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = set, .dstBinding = binding, .dstArrayElement = element,
    .descriptorCount = 1, .descriptorType = type, .pImageInfo = &ii };
  vkUpdateDescriptorSets(device, 1, &w, 0, 0);
}

/* A 4 by 4 picture of four colours, sampled from: `tint` sets it apart. */
static struct image checks(uint32_t tint) {
  uint32_t texels[16];
  for (int i = 0; i < 16; i++) texels[i] = ((i + i / 4) & 1 ? 0xff3060c0u : 0xffe0e0e0u) ^ tint;
  struct buffer staging = vkt_buffer(sizeof texels, VK_BUFFER_USAGE_TRANSFER_SRC_BIT, HOST, texels);
  struct image out = vkt_image(VK_FORMAT_R8G8B8A8_UNORM, 4, 4, 1, VK_IMAGE_USAGE_TRANSFER_DST_BIT | VK_IMAGE_USAGE_SAMPLED_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
  VkCommandBuffer c = vkt_begin();
  vkt_layout(c, out.i, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_UNDEFINED, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL);
  VkBufferImageCopy region = { .imageSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, .imageExtent = { 4, 4, 1 } };
  vkCmdCopyBufferToImage(c, staging.b, out.i, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, 1, &region);
  vkt_layout(c, out.i, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL);
  vkt_run(c);
  return out;
}

static void arrays(void) {
  struct target t = target(0);
  VkDescriptorSetLayoutBinding bindings[2] = {
    { 0, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 3, VK_SHADER_STAGE_FRAGMENT_BIT, 0 },
    { 1, VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER, 2, VK_SHADER_STAGE_FRAGMENT_BIT, 0 } };
  struct set first = set_of(bindings, 2), s = set_of(bindings, 2);
  VkSampler sampler = nearest();
  uint32_t tints[3] = { 0, 0x00ff0000u, 0x0000ff00u };
  for (uint32_t i = 0; i < 3; i++) write_image(first.set, 0, i, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, sampler, checks(tints[i]).v);
  float colors[128] = { 1, 1, 1, 1 };
  colors[64] = 1; colors[65] = 0.5f; colors[66] = 0.25f; colors[67] = 1;
  struct buffer ub = vkt_buffer(sizeof colors, VK_BUFFER_USAGE_UNIFORM_BUFFER_BIT, HOST, colors);
  VkDescriptorBufferInfo bi[2] = { { ub.b, 0, 16 }, { ub.b, 256, 16 } };
  VkWriteDescriptorSet w = { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = first.set, .dstBinding = 1, .descriptorCount = 2,
    .descriptorType = VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER, .pBufferInfo = bi };
  vkUpdateDescriptorSets(device, 1, &w, 0, 0);
  VkCopyDescriptorSet copies[2] = {
    { .sType = VK_STRUCTURE_TYPE_COPY_DESCRIPTOR_SET, .srcSet = first.set, .srcBinding = 0, .dstSet = s.set, .dstBinding = 0, .descriptorCount = 3 },
    { .sType = VK_STRUCTURE_TYPE_COPY_DESCRIPTOR_SET, .srcSet = first.set, .srcBinding = 1, .dstSet = s.set, .dstBinding = 1, .descriptorCount = 2 } };
  vkUpdateDescriptorSets(device, 0, 0, 2, copies);
  VkPipeline p = pipeline_of((struct choice){ .vs = MODULE(more_tile_vert), .fs = MODULE(more_array_frag), .pass = t.pass, .layout = s.pipeline });
  VkCommandBuffer c = vkt_begin();
  begin(c, &t);
  PIPE(c, p);
  BIND(c, s);
  rectangle(c, s.pipeline, -1, -1, 2, 2, 0.5f, 1, 1, 1);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  vkt_picture("more-arrays", t.color.i, SIDE, SIDE);
}

static void fans(void) {
  struct target t = target(0);
  struct set s = set_of(0, 0);
  float points[12][2] = { { -0.5f, 0 }, { -0.5f, -0.8f }, { -0.1f, -0.3f }, { -0.2f, 0.7f }, { -0.8f, 0.7f }, { -0.9f, -0.3f },
                          { 0.5f, 0 }, { 0.5f, -0.8f }, { 0.9f, -0.3f }, { 0.8f, 0.7f }, { 0.2f, 0.7f }, { 0.1f, -0.3f } };
  struct buffer vb = vkt_buffer(sizeof points, VK_BUFFER_USAGE_VERTEX_BUFFER_BIT, HOST, points);
  uint16_t order[8] = { 99, 6, 7, 8, 9, 10, 11, 7 };
  struct buffer staging = vkt_buffer(sizeof order, VK_BUFFER_USAGE_TRANSFER_SRC_BIT, HOST, order);
  struct buffer ib = vkt_buffer(sizeof order, VK_BUFFER_USAGE_INDEX_BUFFER_BIT | VK_BUFFER_USAGE_TRANSFER_DST_BIT, VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT, 0);
  VkCommandBuffer c = vkt_begin();
  VkBufferCopy copy = { 0, 0, sizeof order };
  vkCmdCopyBuffer(c, staging.b, ib.b, 1, &copy);
  vkt_run(c);
  VkPipeline p = pipeline_of((struct choice){ .vs = MODULE(more_fan_vert), .fs = MODULE(more_color_frag), .pass = t.pass, .layout = s.pipeline,
    .topology = VK_PRIMITIVE_TOPOLOGY_TRIANGLE_FAN, .fan_input = 1 });
  c = vkt_begin();
  begin(c, &t);
  PIPE(c, p);
  VkDeviceSize zero = 0;
  vkCmdBindVertexBuffers(c, 0, 1, &vb.b, &zero);
  float green[4] = { 0.2f, 0.8f, 0.2f, 1 }, blue[4] = { 0.2f, 0.4f, 0.9f, 1 };
  vkCmdPushConstants(c, s.pipeline, VK_SHADER_STAGE_ALL_GRAPHICS, 32, 16, green);
  vkCmdDraw(c, 6, 1, 0, 0);
  vkCmdPushConstants(c, s.pipeline, VK_SHADER_STAGE_ALL_GRAPHICS, 32, 16, blue);
  vkCmdBindIndexBuffer(c, ib.b, 2, VK_INDEX_TYPE_UINT16);
  vkCmdDrawIndexed(c, 7, 1, 0, 0, 0);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  vkt_picture("more-fans", t.color.i, SIDE, SIDE);
}

static void queries(void) {
  struct target t = target(VK_FORMAT_D32_SFLOAT);
  struct set s = set_of(0, 0);
  VkPipeline p = pipeline_of((struct choice){ .vs = MODULE(more_tile_vert), .fs = MODULE(more_color_frag), .pass = t.pass, .layout = s.pipeline, .depth = 1 });
  VkQueryPool pool_of;
  VkQueryPoolCreateInfo qc = { .sType = VK_STRUCTURE_TYPE_QUERY_POOL_CREATE_INFO, .queryType = VK_QUERY_TYPE_OCCLUSION, .queryCount = 2 };
  CHECK(vkCreateQueryPool(device, &qc, 0, &pool_of));
  struct buffer out = vkt_buffer(32, VK_BUFFER_USAGE_TRANSFER_DST_BIT, HOST, 0);
  VkCommandBuffer c = vkt_begin();
  vkCmdResetQueryPool(c, pool_of, 0, 2);
  begin(c, &t);
  PIPE(c, p);
  rectangle(c, s.pipeline, -1, -1, 1.2f, 2, 0.2f, 0.9f, 0.1f, 0.1f);
  vkCmdBeginQuery(c, pool_of, 0, 0);
  rectangle(c, s.pipeline, -0.8f, -0.5f, 0.5f, 0.5f, 0.5f, 1, 1, 1);
  vkCmdEndQuery(c, pool_of, 0);
  vkCmdBeginQuery(c, pool_of, 1, 0);
  rectangle(c, s.pipeline, 0.3f, -0.5f, 0.5f, 0.5f, 0.5f, 0.1f, 0.9f, 0.1f);
  vkCmdEndQuery(c, pool_of, 1);
  vkCmdEndRenderPass(c);
  vkCmdCopyQueryPoolResults(c, pool_of, 0, 2, out.b, 0, 8, VK_QUERY_RESULT_WAIT_BIT | VK_QUERY_RESULT_64_BIT);
  vkt_run(c);
  uint64_t got[2] = { 7, 7 };
  CHECK(vkGetQueryPoolResults(device, pool_of, 0, 2, sizeof got, got, 8, VK_QUERY_RESULT_64_BIT | VK_QUERY_RESULT_WAIT_BIT));
  const uint64_t *copied = out.map;
  fprintf(stderr, "queries: hidden %d, seen %d; copied %d %d\n", got[0] != 0, got[1] != 0, copied[0] != 0, copied[1] != 0);
  vkt_picture("more-queries", t.color.i, SIDE, SIDE);
}

static void resolves(void) {
  struct image many = attachment(VK_FORMAT_R8G8B8A8_UNORM, 4, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
  struct target one = target(0);
  VkAttachmentDescription a = { .format = VK_FORMAT_R8G8B8A8_UNORM, .samples = 4, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .storeOp = VK_ATTACHMENT_STORE_OP_STORE,
    .finalLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL };
  VkAttachmentReference color = { 0, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL };
  VkSubpassDescription sub = { .colorAttachmentCount = 1, .pColorAttachments = &color };
  VkRenderPassCreateInfo rc = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO, .attachmentCount = 1, .pAttachments = &a, .subpassCount = 1, .pSubpasses = &sub };
  VkRenderPass pass;
  CHECK(vkCreateRenderPass(device, &rc, 0, &pass));
  VkFramebufferCreateInfo fc = { .sType = VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO, .renderPass = pass, .attachmentCount = 1, .pAttachments = &many.v, .width = SIDE, .height = SIDE, .layers = 1 };
  VkFramebuffer fb;
  CHECK(vkCreateFramebuffer(device, &fc, 0, &fb));
  struct set s = set_of(0, 0);
  VkPipeline p = pipeline_of((struct choice){ .vs = MODULE(more_tile_vert), .fs = MODULE(more_color_frag), .pass = pass, .layout = s.pipeline, .samples = 4 });
  VkCommandBuffer c = vkt_begin();
  begin_in(c, pass, fb, (VkRect2D){ { 0, 0 }, { SIDE, SIDE } }, 0.2f, 0.2f, 0.2f);
  PIPE(c, p);
  /* Edges at half pixels: no sample lies so near one that two rasterisers may round it apart. */
  rectangle(c, s.pipeline, -0.734375f, -0.703125f, 1.09375f, 0.90625f, 0.5f, 0.9f, 0.7f, 0.1f);
  vkCmdEndRenderPass(c);
  VkImageResolve whole = { .srcSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, .dstSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, .extent = { SIDE, SIDE, 1 } };
  vkt_layout(c, one.color.i, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_UNDEFINED, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL);
  vkCmdResolveImage(c, many.i, VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL, one.color.i, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, 1, &whole);
  VkImageResolve part = { .srcSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, .srcOffset = { 4, 4, 0 }, .dstSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 },
    .dstOffset = { 36, 36, 0 }, .extent = { 24, 24, 1 } };
  vkCmdResolveImage(c, many.i, VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL, one.color.i, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, 1, &part);
  vkt_layout(c, one.color.i, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL);
  vkt_run(c);
  vkt_picture("more-resolves", one.color.i, SIDE, SIDE);
}

static void areas(void) {
  struct target t = target(0);
  VkCommandBuffer c = vkt_begin();
  begin_in(c, t.pass, t.fb, (VkRect2D){ { 0, 0 }, { SIDE, SIDE } }, 0.8f, 0.1f, 0.1f);
  vkCmdEndRenderPass(c);
  begin_in(c, t.pass, t.fb, (VkRect2D){ { 8, 16 }, { 40, 24 } }, 0.1f, 0.8f, 0.1f);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  vkt_picture("more-areas", t.color.i, SIDE, SIDE);
}

static void swizzles(void) {
  struct target t = target(0);
  VkDescriptorSetLayoutBinding binding = { 0, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 1, VK_SHADER_STAGE_FRAGMENT_BIT, 0 };
  struct set a = set_of(&binding, 1), b = set_of(&binding, 1);
  struct image source = checks(0x000080ffu);
  VkSampler sampler = nearest();
  VkComponentMapping maps[2] = { { VK_COMPONENT_SWIZZLE_B, VK_COMPONENT_SWIZZLE_R, VK_COMPONENT_SWIZZLE_ONE, VK_COMPONENT_SWIZZLE_ONE },
    { VK_COMPONENT_SWIZZLE_G, VK_COMPONENT_SWIZZLE_ZERO, VK_COMPONENT_SWIZZLE_R, VK_COMPONENT_SWIZZLE_A } };
  struct set *sets[2] = { &a, &b };
  for (int i = 0; i < 2; i++) {
    VkImageViewCreateInfo vc = { .sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO, .image = source.i, .viewType = VK_IMAGE_VIEW_TYPE_2D, .format = source.format,
      .components = maps[i], .subresourceRange = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 1 } };
    VkImageView view;
    CHECK(vkCreateImageView(device, &vc, 0, &view));
    write_image(sets[i]->set, 0, 0, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, sampler, view);
  }
  VkPipeline p = pipeline_of((struct choice){ .vs = MODULE(more_tile_vert), .fs = MODULE(more_sample_frag), .pass = t.pass, .layout = a.pipeline });
  VkCommandBuffer c = vkt_begin();
  begin(c, &t);
  PIPE(c, p);
  BIND(c, a);
  rectangle(c, a.pipeline, -1, -1, 1, 2, 0.5f, 0, 0, 0);
  BIND(c, b);
  rectangle(c, a.pipeline, 0, -1, 1, 2, 0.5f, 0, 0, 0);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  vkt_picture("more-swizzles", t.color.i, SIDE, SIDE);
}

static void depths(void) {
  struct target first = target(VK_FORMAT_D32_SFLOAT), t = target(0);
  struct set none = set_of(0, 0);
  VkPipeline draw = pipeline_of((struct choice){ .vs = MODULE(more_tile_vert), .fs = MODULE(more_color_frag), .pass = first.pass, .layout = none.pipeline, .depth = 1 });
  VkDescriptorSetLayoutBinding binding = { 0, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 1, VK_SHADER_STAGE_FRAGMENT_BIT, 0 };
  struct set s = set_of(&binding, 1);
  write_image(s.set, 0, 0, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, nearest(), first.depth.v);
  VkPipeline show = pipeline_of((struct choice){ .vs = MODULE(more_tile_vert), .fs = MODULE(more_depth_frag), .pass = t.pass, .layout = s.pipeline });
  VkCommandBuffer c = vkt_begin();
  begin(c, &first);
  PIPE(c, draw);
  rectangle(c, none.pipeline, -0.9f, -0.9f, 1.2f, 1.2f, 0.3f, 1, 0, 0);
  rectangle(c, none.pipeline, -0.2f, -0.2f, 1.1f, 1.1f, 0.6f, 0, 1, 0);
  vkCmdEndRenderPass(c);
  begin(c, &t);
  PIPE(c, show);
  BIND(c, s);
  rectangle(c, s.pipeline, -1, -1, 2, 2, 0.5f, 0, 0, 0);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  vkt_picture("more-depth", t.color.i, SIDE, SIDE);
}

static void inputs(void) {
  struct image from = attachment(VK_FORMAT_R8G8B8A8_UNORM, 1, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_INPUT_ATTACHMENT_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
  struct image to = attachment(VK_FORMAT_R8G8B8A8_UNORM, 1, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
  VkAttachmentDescription a[2] = {
    { .format = VK_FORMAT_R8G8B8A8_UNORM, .samples = 1, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .storeOp = VK_ATTACHMENT_STORE_OP_DONT_CARE, .finalLayout = VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL },
    { .format = VK_FORMAT_R8G8B8A8_UNORM, .samples = 1, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .storeOp = VK_ATTACHMENT_STORE_OP_STORE, .finalLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL } };
  VkAttachmentReference out0 = { 0, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL }, in1 = { 0, VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL }, out1 = { 1, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL };
  VkSubpassDescription subs[2] = { { .colorAttachmentCount = 1, .pColorAttachments = &out0 },
    { .inputAttachmentCount = 1, .pInputAttachments = &in1, .colorAttachmentCount = 1, .pColorAttachments = &out1 } };
  VkSubpassDependency dep = { 0, 1, VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT, VK_PIPELINE_STAGE_FRAGMENT_SHADER_BIT, VK_ACCESS_COLOR_ATTACHMENT_WRITE_BIT,
    VK_ACCESS_INPUT_ATTACHMENT_READ_BIT, VK_DEPENDENCY_BY_REGION_BIT };
  VkRenderPassCreateInfo rc = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO, .attachmentCount = 2, .pAttachments = a, .subpassCount = 2, .pSubpasses = subs,
    .dependencyCount = 1, .pDependencies = &dep };
  VkRenderPass pass;
  CHECK(vkCreateRenderPass(device, &rc, 0, &pass));
  VkImageView views[2] = { from.v, to.v };
  VkFramebufferCreateInfo fc = { .sType = VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO, .renderPass = pass, .attachmentCount = 2, .pAttachments = views, .width = SIDE, .height = SIDE, .layers = 1 };
  VkFramebuffer fb;
  CHECK(vkCreateFramebuffer(device, &fc, 0, &fb));
  struct set none = set_of(0, 0);
  VkDescriptorSetLayoutBinding binding = { 0, VK_DESCRIPTOR_TYPE_INPUT_ATTACHMENT, 1, VK_SHADER_STAGE_FRAGMENT_BIT, 0 };
  struct set s = set_of(&binding, 1);
  write_image(s.set, 0, 0, VK_DESCRIPTOR_TYPE_INPUT_ATTACHMENT, 0, from.v);
  VkPipeline draw = pipeline_of((struct choice){ .vs = MODULE(more_tile_vert), .fs = MODULE(more_color_frag), .pass = pass, .layout = none.pipeline });
  VkPipeline read = pipeline_of((struct choice){ .vs = MODULE(more_tile_vert), .fs = MODULE(more_input_frag), .pass = pass, .subpass = 1, .layout = s.pipeline });
  VkCommandBuffer c = vkt_begin();
  begin_in(c, pass, fb, (VkRect2D){ { 0, 0 }, { SIDE, SIDE } }, 0.1f, 0.2f, 0.3f);
  PIPE(c, draw);
  rectangle(c, none.pipeline, -0.5f, -0.5f, 1, 1, 0.5f, 0.9f, 0.5f, 0.1f);
  vkCmdNextSubpass(c, VK_SUBPASS_CONTENTS_INLINE);
  PIPE(c, read);
  BIND(c, s);
  rectangle(c, s.pipeline, -0.9f, -0.9f, 1.8f, 1.8f, 0.5f, 0, 0, 0);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  vkt_picture("more-inputs", to.i, SIDE, SIDE);
}

static void biases(void) {
  struct target t = target(VK_FORMAT_D32_SFLOAT_S8_UINT);
  struct set s = set_of(0, 0);
  struct choice k = { .vs = MODULE(more_tile_vert), .fs = MODULE(more_color_frag), .pass = t.pass, .layout = s.pipeline, .depth = 1 };
  VkPipeline plain = pipeline_of(k);
  k.bias = 1;
  VkPipeline dynamic = pipeline_of(k);
  k.bias = 2; k.constant = -100000;
  VkPipeline fixed = pipeline_of(k);
  k.bias = 0; k.depth = 0; k.stencil = 1;
  VkPipeline mark = pipeline_of(k);
  k.stencil = 2;
  VkPipeline marked = pipeline_of(k);
  VkCommandBuffer c = vkt_begin();
  begin(c, &t);
  PIPE(c, plain);
  rectangle(c, s.pipeline, -1, -1, 2, 1, 0.5f, 0.8f, 0.1f, 0.1f);
  PIPE(c, dynamic);
  vkCmdSetDepthBias(c, -100000, 0, 0);
  rectangle(c, s.pipeline, -0.9f, -0.9f, 0.5f, 0.5f, 0.5f, 0.1f, 0.8f, 0.1f);
  vkCmdSetDepthBias(c, 100000, 0, 0);
  rectangle(c, s.pipeline, -0.2f, -0.9f, 0.5f, 0.5f, 0.5f, 0.1f, 0.1f, 0.8f);
  PIPE(c, fixed);
  rectangle(c, s.pipeline, 0.5f, -0.9f, 0.4f, 0.5f, 0.5f, 0.9f, 0.9f, 0.1f);
  /* The mask keeps the second mark out: only the first place passes the test after. */
  PIPE(c, mark);
  vkCmdSetStencilWriteMask(c, VK_STENCIL_FACE_FRONT_AND_BACK, 0xff);
  rectangle(c, s.pipeline, -0.9f, 0.1f, 0.6f, 0.5f, 0.5f, 0.3f, 0.3f, 0.3f);
  vkCmdSetStencilWriteMask(c, VK_STENCIL_FACE_FRONT_AND_BACK, 0);
  rectangle(c, s.pipeline, 0.2f, 0.1f, 0.6f, 0.5f, 0.5f, 0.3f, 0.3f, 0.3f);
  PIPE(c, marked);
  vkCmdSetStencilWriteMask(c, VK_STENCIL_FACE_FRONT_AND_BACK, 0);
  rectangle(c, s.pipeline, -1, 0, 2, 1, 0.5f, 0.1f, 0.9f, 0.9f);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  vkt_picture("more-biases", t.color.i, SIDE, SIDE);
}

static void texel_buffers(void) {
  struct target t = target(0);
  VkDescriptorSetLayoutBinding binding = { 0, VK_DESCRIPTOR_TYPE_UNIFORM_TEXEL_BUFFER, 1, VK_SHADER_STAGE_FRAGMENT_BIT, 0 };
  struct set s = set_of(&binding, 1);
  uint32_t texels[64];
  for (int i = 0; i < 64; i++) texels[i] = 0xff000000u | (uint32_t)(i * 4) | (uint32_t)((63 - i) * 4) << 8 | (uint32_t)((i % 8) * 32) << 16;
  struct buffer b = vkt_buffer(sizeof texels, VK_BUFFER_USAGE_UNIFORM_TEXEL_BUFFER_BIT, HOST, texels);
  VkBufferViewCreateInfo vc = { .sType = VK_STRUCTURE_TYPE_BUFFER_VIEW_CREATE_INFO, .buffer = b.b, .format = VK_FORMAT_R8G8B8A8_UNORM, .range = VK_WHOLE_SIZE };
  VkBufferView view;
  CHECK(vkCreateBufferView(device, &vc, 0, &view));
  VkWriteDescriptorSet w = { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = s.set, .descriptorCount = 1,
    .descriptorType = VK_DESCRIPTOR_TYPE_UNIFORM_TEXEL_BUFFER, .pTexelBufferView = &view };
  vkUpdateDescriptorSets(device, 1, &w, 0, 0);
  VkPipeline p = pipeline_of((struct choice){ .vs = MODULE(more_tile_vert), .fs = MODULE(more_texel_frag), .pass = t.pass, .layout = s.pipeline });
  VkCommandBuffer c = vkt_begin();
  begin(c, &t);
  PIPE(c, p);
  BIND(c, s);
  rectangle(c, s.pipeline, -1, -1, 2, 2, 0.5f, 0, 0, 0);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  vkt_picture("more-texels", t.color.i, SIDE, SIDE);
}

static void layers(void) {
  struct target t = target(0);
  VkDescriptorSetLayoutBinding bindings[2] = {
    { 0, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 1, VK_SHADER_STAGE_FRAGMENT_BIT, 0 },
    { 1, VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER, 1, VK_SHADER_STAGE_FRAGMENT_BIT, 0 } };
  struct set s = set_of(bindings, 2);
  uint32_t texels[3 * 16];
  static const uint32_t shades[3] = { 0xff2020c0u, 0xff20c020u, 0xffc02020u };
  for (int i = 0; i < 3 * 16; i++) texels[i] = shades[i / 16];
  struct buffer staging = vkt_buffer(sizeof texels, VK_BUFFER_USAGE_TRANSFER_SRC_BIT, HOST, texels);
  struct image image = { .format = VK_FORMAT_R8G8B8A8_UNORM };
  VkImageCreateInfo ic = { .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .imageType = VK_IMAGE_TYPE_2D, .format = image.format, .extent = { 4, 4, 1 },
    .mipLevels = 1, .arrayLayers = 3, .samples = 1, .usage = VK_IMAGE_USAGE_TRANSFER_DST_BIT | VK_IMAGE_USAGE_SAMPLED_BIT };
  CHECK(vkCreateImage(device, &ic, 0, &image.i));
  VkMemoryRequirements r;
  vkGetImageMemoryRequirements(device, image.i, &r);
  VkDeviceMemory m;
  VkMemoryAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = r.size, .memoryTypeIndex = vkt_type(r.memoryTypeBits, VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT) };
  CHECK(vkAllocateMemory(device, &ai, 0, &m));
  CHECK(vkBindImageMemory(device, image.i, m, 0));
  VkImageViewCreateInfo vc = { .sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO, .image = image.i, .viewType = VK_IMAGE_VIEW_TYPE_2D_ARRAY, .format = image.format,
    .subresourceRange = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 3 } };
  CHECK(vkCreateImageView(device, &vc, 0, &image.v));
  VkCommandBuffer c = vkt_begin();
  vkt_layout(c, image.i, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_UNDEFINED, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL);
  VkBufferImageCopy region = { .imageSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 3 }, .imageExtent = { 4, 4, 1 } };
  vkCmdCopyBufferToImage(c, staging.b, image.i, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, 1, &region);
  vkt_layout(c, image.i, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL);
  vkt_run(c);
  write_image(s.set, 0, 0, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, nearest(), image.v);
  float block[5] = { 1, 1, 1, 1, 0.6f };
  struct buffer ub = vkt_buffer(sizeof block, VK_BUFFER_USAGE_UNIFORM_BUFFER_BIT, HOST, block);
  VkDescriptorBufferInfo bi = { ub.b, 0, VK_WHOLE_SIZE };
  VkWriteDescriptorSet w = { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = s.set, .dstBinding = 1, .descriptorCount = 1,
    .descriptorType = VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER, .pBufferInfo = &bi };
  vkUpdateDescriptorSets(device, 1, &w, 0, 0);
  VkPipeline p = pipeline_of((struct choice){ .vs = MODULE(more_tile_vert), .fs = MODULE(more_layer_frag), .pass = t.pass, .layout = s.pipeline });
  c = vkt_begin();
  begin(c, &t);
  PIPE(c, p);
  BIND(c, s);
  rectangle(c, s.pipeline, -1, -1, 2, 2, 0.5f, 0, 0, 0);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  vkt_picture("more-layers", t.color.i, SIDE, SIDE);
}

int main(int argc, char **argv) {
  vkt_open(0, 0);
  /* A loader asks each of the two look-ups for the other. */
  fprintf(stderr, "look-ups: %d %d\n", vkGetInstanceProcAddr(instance, "vkGetDeviceProcAddr") != 0, vkGetDeviceProcAddr(device, "vkGetDeviceProcAddr") != 0);
  static const struct { const char *name; void (*run)(void); } all[] = {
    { "arrays", arrays }, { "fans", fans }, { "queries", queries }, { "resolves", resolves }, { "areas", areas }, { "swizzles", swizzles },
    { "depths", depths }, { "inputs", inputs }, { "biases", biases }, { "texels", texel_buffers }, { "layers", layers } };
  for (size_t i = 0; i < sizeof all / sizeof *all; i++)
    if (argc < 2 || !strcmp(argv[1], all[i].name)) all[i].run();
  vkDeviceWaitIdle(device);
  fprintf(stderr, "done\n");
  return 0;
}
