// What the two stages and the attachments of a pipeline may say otherwise about one value: interpolation, components,
// signedness; what an output holds that nothing is stored to; tests before the shader; and a shader of no code.
#include "lib.h"

static struct target t;
static struct buffer counter;
static VkDescriptorSet set;

/* The usual layout, with one descriptor the fragment shader reaches. */
static void with(VkDescriptorType type, const VkDescriptorBufferInfo *buffer, const VkDescriptorImageInfo *image) {
  VkDescriptorSetLayoutBinding b = { 0, type, 1, VK_SHADER_STAGE_FRAGMENT_BIT, 0 };
  VkDescriptorSetLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = 1, .pBindings = &b };
  VkDescriptorSetLayout sl; CHECK(vkCreateDescriptorSetLayout(device, &lc, 0, &sl));
  VkPushConstantRange range = { VK_SHADER_STAGE_VERTEX_BIT | VK_SHADER_STAGE_FRAGMENT_BIT, 0, sizeof(struct push) };
  VkPipelineLayoutCreateInfo pl = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = 1, .pSetLayouts = &sl, .pushConstantRangeCount = 1, .pPushConstantRanges = &range };
  CHECK(vkCreatePipelineLayout(device, &pl, 0, &layout));
  VkDescriptorPoolSize size = { type, 1 };
  VkDescriptorPoolCreateInfo pc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 1, .poolSizeCount = 1, .pPoolSizes = &size };
  VkDescriptorPool dp; CHECK(vkCreateDescriptorPool(device, &pc, 0, &dp));
  VkDescriptorSetAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = dp, .descriptorSetCount = 1, .pSetLayouts = &sl };
  CHECK(vkAllocateDescriptorSets(device, &ai, &set));
  VkWriteDescriptorSet w = { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = set, .descriptorCount = 1, .descriptorType = type, .pBufferInfo = buffer, .pImageInfo = image };
  vkUpdateDescriptorSets(device, 1, &w, 0, 0);
}

/* One rectangle, of a depth from z0 to z1. */
static int draw(struct target *into, struct state *s, float z0, float z1) {
  VkPipeline p = pipe_make(into, s);
  if (!p) return 0;
  VkCommandBuffer c = vkt_begin();
  begin_pass(c, into, 0.5f, 0);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
  if (set) vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_GRAPHICS, layout, 0, 1, &set, 0, 0);
  quad(c, -1, -1, 1, 1, z0, z1, 0, 0, 1, 1);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  return 1;
}

int main(int argc, char **argv) {
  only = argc > 1 ? argv[1] : 0;
  base_setup();
  t = target_make(1, 1);
  static const char *how[] = { "smooth", "flat", "noperspective", "centroid" };
  VkShaderModule v[] = { MODULE(pair0_vert), MODULE(pair1_vert), MODULE(pair2_vert), MODULE(pair3_vert) };
  VkShaderModule f[] = { MODULE(pair0_frag), MODULE(pair1_frag), MODULE(pair2_frag), MODULE(pair3_frag) };
  char id[80];
  for (int i = 0; i < 16; i++) {
    snprintf(id, sizeof id, "pairs.interpolation.%s-read-%s", how[i / 4], how[i % 4]);
    if (!started(id)) continue;
    struct state s = plain(); s.vs = v[i / 4]; s.fs = f[i % 4];
    if (draw(&t, &s, 0, 0)) report(id, &t, 0);
  }
  if (started("pairs.components")) {
    struct state s = plain(); s.vs = MODULE(share_vert); s.fs = MODULE(share_frag);
    if (draw(&t, &s, 0, 0)) report("pairs.components", &t, 0);
  }
  if (started("pairs.output.kept")) {
    struct state s = plain(); s.fs = MODULE(kept_spvasm); s.test = s.write = 1;
    if (draw(&t, &s, 0, 0)) report("pairs.output.kept", &t, 1);
  }
  for (int i = 0; i < 3; i++) {
    static const char *names[] = { "pairs.output.one", "pairs.output.two", "pairs.output.three" };
    if (!started(names[i])) continue;
    struct state s = plain(); s.fs = i == 0 ? MODULE(short1_frag) : i == 1 ? MODULE(short2_frag) : MODULE(short3_frag);
    s.mask = (2u << i) - 1;
    if (draw(&t, &s, 0, 0)) report(names[i], &t, 0);
  }
  for (int i = 0; i < 4; i++) {
    static const char *names[] = { "pairs.sign.int-to-int", "pairs.sign.uint-to-int", "pairs.sign.int-to-uint", "pairs.sign.uint-to-uint" };
    if (!started(names[i])) continue;
    color_format = i < 2 ? VK_FORMAT_R8G8B8A8_SINT : VK_FORMAT_R8G8B8A8_UINT;
    struct target whole = target_make(1, 1);
    color_format = VK_FORMAT_R8G8B8A8_UNORM;
    struct state s = plain(); s.fs = i % 2 ? MODULE(sign1_frag) : MODULE(sign0_frag);
    if (draw(&whole, &s, 0, 0)) report(names[i], &whole, 0);
  }
  for (int i = 0; i < 2; i++) {
    const char *name = i ? "pairs.image.other-numbers" : "pairs.image.other-format";
    if (!started(name)) continue;
    VkPipelineLayout usual = layout;
    struct image im = vkt_image(i ? VK_FORMAT_R32G32B32A32_SFLOAT : VK_FORMAT_R16G16B16A16_UINT, SIDE, SIDE, 1, VK_IMAGE_USAGE_STORAGE_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
    VkCommandBuffer c = vkt_begin();
    vkt_layout(c, im.i, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_UNDEFINED, VK_IMAGE_LAYOUT_GENERAL);
    VkClearColorValue four = { .uint32 = { 32, 64, 128, 255 } };
    VkImageSubresourceRange all = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 1 };
    vkCmdClearColorImage(c, im.i, VK_IMAGE_LAYOUT_GENERAL, &four, 1, &all);
    vkt_run(c);
    VkDescriptorImageInfo ii = { 0, im.v, VK_IMAGE_LAYOUT_GENERAL };
    with(VK_DESCRIPTOR_TYPE_STORAGE_IMAGE, 0, &ii);
    struct state s = plain(); s.fs = MODULE(other_frag);
    int drawn = draw(&t, &s, 0, 0);
    if (!i && drawn) report(name, &t, 0);
    /* Numbers of another kind read as anything: what comes after them is drawn. */
    layout = usual; set = 0; s = plain();
    if (i && draw(&t, &s, 0, 0)) report(name, &t, 0);
  }
  counter = vkt_buffer(256, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, HOST, 0);
  VkDescriptorBufferInfo bi = { counter.b, 0, VK_WHOLE_SIZE };
  with(VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, &bi, 0);
  for (int i = 0; i < 12; i++) {
    static const char *names[] = { "stores", "discard", "depth" };
    static const char *tests[] = { "depth", "stencil" };
    snprintf(id, sizeof id, "pairs.%s.%s.%s", i % 2 ? "early" : "late", names[i / 2 % 3], tests[i / 6]);
    if (!started(id)) continue;
    struct state s = plain();
    switch (i % 6) {
      case 0: s.fs = MODULE(early00_frag); break; case 1: s.fs = MODULE(early10_frag); break;
      case 2: s.fs = MODULE(early01_frag); break; case 3: s.fs = MODULE(early11_frag); break;
      case 4: s.fs = MODULE(early02_frag); break; default: s.fs = MODULE(early12_frag); break;
    }
    /* Against the 0.5 the pass clears to, the left half passes; every other column has a stencil of 0. */
    if (i < 6) { s.test = s.write = 1; s.compare = VK_COMPARE_OP_LESS; }
    else { s.stencil = 1; s.front.compareOp = s.back.compareOp = VK_COMPARE_OP_EQUAL; s.front.passOp = s.back.passOp = VK_STENCIL_OP_INCREMENT_AND_CLAMP; s.front.failOp = s.back.failOp = VK_STENCIL_OP_INVERT; }
    *(uint32_t *)counter.map = 0;
    if (!draw(&t, &s, 0, 1)) continue;
    /* The edge of the two halves may be shaded twice or not at all: a count is told by its hundreds. */
    printf("case %s.count %u\n", id, (*(uint32_t *)counter.map + 32) / 100);
    report(id, &t, 3);
  }
  if (started("pairs.early.stores.half")) {
    /* The left half is given a stencil of 1, and what stores is kept to a stencil of 0, twice over the same place. */
    struct state mark = plain(), s = plain();
    mark.stencil = s.stencil = 1;
    mark.front.passOp = mark.back.passOp = VK_STENCIL_OP_INCREMENT_AND_CLAMP;
    s.fs = MODULE(early10_frag); s.front.compareOp = s.back.compareOp = VK_COMPARE_OP_EQUAL; s.front.passOp = s.back.passOp = VK_STENCIL_OP_INCREMENT_AND_CLAMP;
    VkPipeline a = pipe_make(&t, &mark), b = pipe_make(&t, &s);
    *(uint32_t *)counter.map = 0;
    VkCommandBuffer c = vkt_begin();
    begin_pass(c, &t, 0.5f, 0);
    vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_GRAPHICS, layout, 0, 1, &set, 0, 0);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, a);
    quad(c, -1, -1, 0, 1, 0, 0, 0, 0, 1, 1);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, b);
    quad(c, -1, -1, 1, 1, 0, 0, 0, 0, 1, 1); quad(c, -1, -1, 1, 1, 0, 0, 0, 0, 1, 1);
    vkCmdEndRenderPass(c);
    vkt_run(c);
    printf("case pairs.early.stores.half.count %u\n", *(uint32_t *)counter.map);
    report("pairs.early.stores.half", &t, 3);
  }
  if (started("pairs.shader.empty")) {
    VkShaderModuleCreateInfo c = { .sType = VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO };
    VkShaderModule m = 0;
    VkResult r = vkCreateShaderModule(device, &c, 0, &m);
    fprintf(stderr, "a shader of no code: %d\n", r); /* a program's error: any answer, and the device lives on */
    struct state s = plain();
    if (draw(&t, &s, 0, 0)) report("pairs.shader.empty", &t, 0);
  }
  printf("done\n");
  return 0;
}
