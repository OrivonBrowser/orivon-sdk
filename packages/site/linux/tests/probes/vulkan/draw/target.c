// What is drawn into: a mip level, an array layer, a cube face, a slice of a 3D image, a depth image that is sampled
// after (a shadow map) or while it is tested against, and queries around the draws.
#include "lib.h"

struct img { VkImage i; VkImageView v; };
static struct img make(VkImageType type, VkImageViewType view, VkFormat format, uint32_t depth, uint32_t layers, uint32_t mips, VkImageCreateFlags flags, VkImageUsageFlags usage, uint32_t base_mip, uint32_t base_layer) {
  struct img out;
  VkImageCreateInfo ic = { .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .flags = flags, .imageType = type, .format = format, .extent = { SIDE << base_mip, SIDE << base_mip, depth }, .mipLevels = mips, .arrayLayers = layers, .samples = 1, .usage = usage };
  CHECK(vkCreateImage(device, &ic, 0, &out.i));
  VkMemoryRequirements r;
  vkGetImageMemoryRequirements(device, out.i, &r);
  VkDeviceMemory m;
  VkMemoryAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = r.size, .memoryTypeIndex = vkt_type(r.memoryTypeBits, VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT) };
  CHECK(vkAllocateMemory(device, &ai, 0, &m));
  CHECK(vkBindImageMemory(device, out.i, m, 0));
  VkImageViewCreateInfo vc = { .sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO, .image = out.i, .viewType = view, .format = format,
    .subresourceRange = { format == VK_FORMAT_D32_SFLOAT ? VK_IMAGE_ASPECT_DEPTH_BIT : VK_IMAGE_ASPECT_COLOR_BIT, base_mip, 1, base_layer, 1 } };
  CHECK(vkCreateImageView(device, &vc, 0, &out.v));
  return out;
}
/* A pass over one colour, one depth, or both. */
static VkRenderPass pass_one(VkFormat color, VkFormat depth, VkImageLayout depth_layout, VkAttachmentLoadOp depth_load, VkImageLayout final) {
  VkAttachmentDescription a[2];
  uint32_t n = 0;
  VkAttachmentReference cref = { 0, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL }, dref = { 0, depth_layout };
  if (color) a[n++] = (VkAttachmentDescription){ .format = color, .samples = 1, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .storeOp = VK_ATTACHMENT_STORE_OP_STORE, .finalLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL };
  if (depth) {
    dref.attachment = n;
    a[n++] = (VkAttachmentDescription){ .format = depth, .samples = 1, .loadOp = depth_load, .storeOp = VK_ATTACHMENT_STORE_OP_STORE,
      .initialLayout = depth_load == VK_ATTACHMENT_LOAD_OP_LOAD ? final : VK_IMAGE_LAYOUT_UNDEFINED, .finalLayout = final };
  }
  VkSubpassDescription sub = { .colorAttachmentCount = color ? 1 : 0, .pColorAttachments = &cref, .pDepthStencilAttachment = depth ? &dref : 0 };
  VkRenderPassCreateInfo rc = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO, .attachmentCount = n, .pAttachments = a, .subpassCount = 1, .pSubpasses = &sub };
  VkRenderPass p;
  CHECK(vkCreateRenderPass(device, &rc, 0, &p));
  return p;
}
static VkFramebuffer frame_of(VkRenderPass pass, uint32_t n, const VkImageView *views) {
  VkFramebufferCreateInfo fc = { .sType = VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO, .renderPass = pass, .attachmentCount = n, .pAttachments = views, .width = SIDE, .height = SIDE, .layers = 1 };
  VkFramebuffer f;
  CHECK(vkCreateFramebuffer(device, &fc, 0, &f));
  return f;
}
static void enter(VkCommandBuffer c, VkRenderPass pass, VkFramebuffer fb, int depth_only) {
  VkClearValue clear[2] = { { .color = { .float32 = { 0.2f, 0.4f, 0.6f, 1 } } }, { .depthStencil = { 1, 0 } } };
  if (depth_only) clear[0].depthStencil = (VkClearDepthStencilValue){ 1, 0 };
  VkRenderPassBeginInfo bi = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO, .renderPass = pass, .framebuffer = fb, .renderArea = { { 0, 0 }, { SIDE, SIDE } }, .clearValueCount = 2, .pClearValues = clear };
  vkCmdBeginRenderPass(c, &bi, VK_SUBPASS_CONTENTS_INLINE);
}
static VkPipeline pipe_for(VkRenderPass pass, struct state s, VkPipelineLayout l, uint32_t ncolor) {
  struct target t = { .pass = pass };
  s.ncolor = ncolor;
  VkPipelineLayout keep = layout;
  layout = l;
  VkPipeline p = pipe_make(&t, &s);
  layout = keep;
  return p;
}
static void read_at(const char *name, VkImage image, uint32_t mip, uint32_t layer, int32_t z) {
  struct buffer out = vkt_buffer(SIDE * SIDE * 4, VK_BUFFER_USAGE_TRANSFER_DST_BIT, HOST, 0);
  VkCommandBuffer c = vkt_begin();
  VkBufferImageCopy region = { .imageSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, mip, layer, 1 }, .imageOffset = { 0, 0, z }, .imageExtent = { SIDE, SIDE, 1 } };
  vkCmdCopyImageToBuffer(c, image, VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL, out.b, 1, &region);
  vkt_run(c);
  const uint8_t *p = out.map;
  printf("case %s ", name);
  for (uint32_t y = 1; y < SIDE; y += 4) for (uint32_t x = 2; x < SIDE; x += 4) for (int k = 0; k < 4; k++) printf("%02x", p[(y * SIDE + x) * 4 + k]);
  printf("\n"); fflush(stdout);
}

static void into(void) {
  static const struct { const char *name; VkImageType type; uint32_t depth, layers, mips; VkImageCreateFlags flags; uint32_t mip, layer; int32_t z; } T[] = {
    { "target.mip1", VK_IMAGE_TYPE_2D, 1, 1, 3, 0, 1, 0, 0 },
    { "target.layer2", VK_IMAGE_TYPE_2D, 1, 4, 1, 0, 0, 2, 0 },
    { "target.cubeFace3", VK_IMAGE_TYPE_2D, 1, 6, 1, VK_IMAGE_CREATE_CUBE_COMPATIBLE_BIT, 0, 3, 0 },
    { "target.slice3d", VK_IMAGE_TYPE_3D, 4, 1, 1, VK_IMAGE_CREATE_2D_ARRAY_COMPATIBLE_BIT, 0, 0, 2 } };
  VkRenderPass pass = pass_one(VK_FORMAT_R8G8B8A8_UNORM, 0, 0, 0, 0);
  for (int k = 0; k < 4; k++) {
    if (!started(T[k].name)) continue;
    struct img a = make(T[k].type, VK_IMAGE_VIEW_TYPE_2D, VK_FORMAT_R8G8B8A8_UNORM, T[k].depth, T[k].layers, T[k].mips, T[k].flags, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT,
      T[k].mip, T[k].type == VK_IMAGE_TYPE_3D ? (uint32_t)T[k].z : T[k].layer);
    VkFramebuffer fb = frame_of(pass, 1, &a.v);
    VkPipeline p = pipe_for(pass, plain(), layout, 1);
    VkCommandBuffer c = vkt_begin();
    enter(c, pass, fb, 0);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
    quad(c, -0.75f, -0.5f, 0.25f, 0.75f, 0.5f, 0.5f, 1, 0.5f, 0, 1);
    vkCmdEndRenderPass(c);
    vkt_run(c);
    read_at(T[k].name, a.i, T[k].mip, T[k].layer, T[k].z);
  }
}

/* A set of one combined image sampler, and the layout with it and the push constants. */
static VkPipelineLayout sampling(VkImageView view, VkImageLayout in, int compare, VkDescriptorSet *set) {
  VkDescriptorSetLayoutBinding b = { 0, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 1, VK_SHADER_STAGE_FRAGMENT_BIT, 0 };
  VkDescriptorSetLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = 1, .pBindings = &b };
  VkDescriptorSetLayout dl;
  CHECK(vkCreateDescriptorSetLayout(device, &lc, 0, &dl));
  VkDescriptorPoolSize size = { VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 1 };
  VkDescriptorPoolCreateInfo dp = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 1, .poolSizeCount = 1, .pPoolSizes = &size };
  VkDescriptorPool pool_d;
  CHECK(vkCreateDescriptorPool(device, &dp, 0, &pool_d));
  VkDescriptorSetAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = pool_d, .descriptorSetCount = 1, .pSetLayouts = &dl };
  CHECK(vkAllocateDescriptorSets(device, &ai, set));
  VkSamplerCreateInfo sc = { .sType = VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO, .addressModeU = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE, .addressModeV = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE, .compareEnable = compare, .compareOp = VK_COMPARE_OP_LESS };
  VkSampler s;
  CHECK(vkCreateSampler(device, &sc, 0, &s));
  VkDescriptorImageInfo ii = { s, view, in };
  VkWriteDescriptorSet w = { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = *set, .descriptorCount = 1, .descriptorType = VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, .pImageInfo = &ii };
  vkUpdateDescriptorSets(device, 1, &w, 0, 0);
  VkPushConstantRange range = { VK_SHADER_STAGE_VERTEX_BIT | VK_SHADER_STAGE_FRAGMENT_BIT, 0, sizeof(struct push) };
  VkPipelineLayoutCreateInfo pl = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = 1, .pSetLayouts = &dl, .pushConstantRangeCount = 1, .pPushConstantRanges = &range };
  VkPipelineLayout l;
  CHECK(vkCreatePipelineLayout(device, &pl, 0, &l));
  return l;
}
static void depths(void) {
  struct img d = make(VK_IMAGE_TYPE_2D, VK_IMAGE_VIEW_TYPE_2D, VK_FORMAT_D32_SFLOAT, 1, 1, 1, 0, VK_IMAGE_USAGE_DEPTH_STENCIL_ATTACHMENT_BIT | VK_IMAGE_USAGE_SAMPLED_BIT, 0, 0);
  struct img o = make(VK_IMAGE_TYPE_2D, VK_IMAGE_VIEW_TYPE_2D, VK_FORMAT_R8G8B8A8_UNORM, 1, 1, 1, 0, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT, 0, 0);
  VkRenderPass shadow = pass_one(0, VK_FORMAT_D32_SFLOAT, VK_IMAGE_LAYOUT_DEPTH_STENCIL_ATTACHMENT_OPTIMAL, VK_ATTACHMENT_LOAD_OP_CLEAR, VK_IMAGE_LAYOUT_DEPTH_STENCIL_READ_ONLY_OPTIMAL);
  VkFramebuffer sfb = frame_of(shadow, 1, &d.v);
  struct state s = plain(); s.test = s.write = 1; s.compare = VK_COMPARE_OP_LESS; s.fs = 0;
  VkPipeline caster = pipe_for(shadow, s, layout, 0);
  /* The comparing one first: a submit the other loses the device with would take it too. */
  for (int k = 1; k >= 0; k--) {
    const char *name = k ? "shadow.compare" : "depth.testedAndSampled";
    if (!started(name)) continue;
    VkRenderPass pass = k ? pass_one(VK_FORMAT_R8G8B8A8_UNORM, 0, 0, 0, 0)
      : pass_one(VK_FORMAT_R8G8B8A8_UNORM, VK_FORMAT_D32_SFLOAT, VK_IMAGE_LAYOUT_DEPTH_STENCIL_READ_ONLY_OPTIMAL, VK_ATTACHMENT_LOAD_OP_LOAD, VK_IMAGE_LAYOUT_DEPTH_STENCIL_READ_ONLY_OPTIMAL);
    VkImageView views[2] = { o.v, d.v };
    VkFramebuffer fb = frame_of(pass, k ? 1 : 2, views);
    VkDescriptorSet set;
    VkPipelineLayout l = sampling(d.v, VK_IMAGE_LAYOUT_DEPTH_STENCIL_READ_ONLY_OPTIMAL, k, &set);
    struct state u = plain();
    if (k) u.vs = MODULE(t_vert), u.fs = MODULE(sh_frag);
    else u.fs = MODULE(dp_frag), u.test = 1, u.compare = VK_COMPARE_OP_LESS;
    VkPipeline p = pipe_for(pass, u, l, 1);
    VkCommandBuffer c = vkt_begin();
    enter(c, shadow, sfb, 1);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, caster);
    quad(c, -0.6f, -0.6f, 0.4f, 0.4f, 0.3f, 0.3f, 1, 1, 1, 1);
    quad(c, -0.1f, -0.1f, 0.9f, 0.9f, 0.7f, 0.7f, 1, 1, 1, 1);
    vkCmdEndRenderPass(c);
    enter(c, pass, fb, 0);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
    vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_GRAPHICS, l, 0, 1, &set, 0, 0);
    if (k) vkCmdDraw(c, 3, 1, 0, 0);
    else {
      struct push q = { { -1, -1, 1, 1 }, { 1, 0, 0.5f, 1 }, { 0.5f, 0.5f, 0, 0 } };
      vkCmdPushConstants(c, l, VK_SHADER_STAGE_VERTEX_BIT | VK_SHADER_STAGE_FRAGMENT_BIT, 0, sizeof q, &q);
      vkCmdDraw(c, 6, 1, 0, 0);
    }
    vkCmdEndRenderPass(c);
    vkt_run(c);
    read_at(name, o.i, 0, 0, 0);
  }
}

static void queries(void) {
  if (!started("query.occlusion")) return;
  struct target t = target_make(1, 1);
  struct state s = plain(); s.test = s.write = 1; s.compare = VK_COMPARE_OP_LESS;
  VkPipeline p = pipe_make(&t, &s);
  VkQueryPoolCreateInfo qc = { .sType = VK_STRUCTURE_TYPE_QUERY_POOL_CREATE_INFO, .queryType = VK_QUERY_TYPE_OCCLUSION, .queryCount = 4 };
  VkQueryPool q;
  CHECK(vkCreateQueryPool(device, &qc, 0, &q));
  struct buffer got = vkt_buffer(64, VK_BUFFER_USAGE_TRANSFER_DST_BIT, HOST, 0);
  VkCommandBuffer c = vkt_begin();
  vkCmdResetQueryPool(c, q, 0, 4);
  begin_pass(c, &t, 1, 0);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
  float z[4] = { 0.5f, 0.8f, 0.2f, 0.9f };
  for (int i = 0; i < 4; i++) {
    vkCmdBeginQuery(c, q, i, 0);
    if (i < 3) quad(c, -0.5f, -0.5f, 0.5f, 0.5f, z[i], z[i], 0, 1, 0, 1);
    vkCmdEndQuery(c, q, i);
  }
  vkCmdEndRenderPass(c);
  vkCmdCopyQueryPoolResults(c, q, 0, 4, got.b, 0, 8, VK_QUERY_RESULT_WAIT_BIT);
  vkt_run(c);
  uint32_t r[8] = { 0 };
  VkResult res = vkGetQueryPoolResults(device, q, 0, 4, sizeof r, r, 8, VK_QUERY_RESULT_64_BIT | VK_QUERY_RESULT_WAIT_BIT);
  uint32_t *b = got.map;
  printf("case query.occlusion result=%d got=%d%d%d%d copied=%d%d%d%d\n", res, !!r[0], !!r[2], !!r[4], !!r[6], !!b[0], !!b[2], !!b[4], !!b[6]);
  fflush(stdout);
}

int main(int argc, char **argv) {
  if (argc > 1) only = argv[1];
  base_setup();
  into();
  queries();
  depths();
  printf("end\n");
  return 0;
}
