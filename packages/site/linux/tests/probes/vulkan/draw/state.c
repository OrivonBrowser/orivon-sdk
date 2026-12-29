// Every value of every fixed state of a graphics pipeline, one case each.
#include "lib.h"

static const char *const FACTORS[] = { "ZERO", "ONE", "SRC_COLOR", "ONE_MINUS_SRC_COLOR", "DST_COLOR", "ONE_MINUS_DST_COLOR", "SRC_ALPHA", "ONE_MINUS_SRC_ALPHA", "DST_ALPHA",
  "ONE_MINUS_DST_ALPHA", "CONSTANT_COLOR", "ONE_MINUS_CONSTANT_COLOR", "CONSTANT_ALPHA", "ONE_MINUS_CONSTANT_ALPHA", "SRC_ALPHA_SATURATE", "SRC1_COLOR", "ONE_MINUS_SRC1_COLOR", "SRC1_ALPHA", "ONE_MINUS_SRC1_ALPHA" };
static const char *const OPS[] = { "ADD", "SUBTRACT", "REVERSE_SUBTRACT", "MIN", "MAX" };
static const char *const COMPARES[] = { "NEVER", "LESS", "EQUAL", "LESS_OR_EQUAL", "GREATER", "NOT_EQUAL", "GREATER_OR_EQUAL", "ALWAYS" };
static const char *const STENCILS[] = { "KEEP", "ZERO", "REPLACE", "INCREMENT_AND_CLAMP", "DECREMENT_AND_CLAMP", "INVERT", "INCREMENT_AND_WRAP", "DECREMENT_AND_WRAP" };
static const char *const TOPOLOGIES[] = { "POINT_LIST", "LINE_LIST", "LINE_STRIP", "TRIANGLE_LIST", "TRIANGLE_STRIP", "TRIANGLE_FAN" };

static struct target one, four, many;
static char id[96];

/* The usual scene: two overlapping translucent quads at different depths, one of them turned the other way round. */
static void scene(VkCommandBuffer c) {
  quad(c, -0.9f, -0.9f, 0.3f, 0.3f, 0.6f, 0.6f, 0.9f, 0.5f, 0.2f, 0.7f);
  quad(c, -0.3f, -0.3f, 0.9f, 0.9f, 0.3f, 0.3f, 0.1f, 0.8f, 0.6f, 0.4f);
  quad(c, 0.9f, -0.9f, 0.1f, -0.1f, 0.2f, 0.9f, 0.7f, 0.1f, 0.9f, 0.55f); /* mirrored: a back face */
}
static void run(const char *name, const struct state *s, const struct target *t, int what, float zclear, uint32_t sclear, int dynamic) {
  if (!started(name)) return;
  VkPipeline p = pipe_make(t, s);
  if (!p) { printf("case %s refused\n", name); return; }
  VkCommandBuffer c = vkt_begin();
  begin_pass(c, t, zclear, sclear);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
  VkViewport v = s->viewport;
  VkRect2D sc = s->scissor;
  for (uint32_t i = 0; i < s->ndyn; i++) switch (s->dyn[i]) {
    case VK_DYNAMIC_STATE_VIEWPORT: vkCmdSetViewport(c, 0, 1, &v); break;
    case VK_DYNAMIC_STATE_SCISSOR: vkCmdSetScissor(c, 0, 1, &sc); break;
    case VK_DYNAMIC_STATE_BLEND_CONSTANTS: { float k[4] = { 0.25f, 0.5f, 0.75f, 0.5f }; vkCmdSetBlendConstants(c, k); break; }
    case VK_DYNAMIC_STATE_STENCIL_REFERENCE: vkCmdSetStencilReference(c, VK_STENCIL_FACE_FRONT_AND_BACK, 0x5a); break;
    case VK_DYNAMIC_STATE_STENCIL_COMPARE_MASK: vkCmdSetStencilCompareMask(c, VK_STENCIL_FACE_FRONT_AND_BACK, 0x0f); break;
    case VK_DYNAMIC_STATE_STENCIL_WRITE_MASK: vkCmdSetStencilWriteMask(c, VK_STENCIL_FACE_FRONT_AND_BACK, 0xf0); break;
    case VK_DYNAMIC_STATE_DEPTH_BIAS: vkCmdSetDepthBias(c, dynamic ? 200000.f : 0, 0, 2); break;
    case VK_DYNAMIC_STATE_LINE_WIDTH: vkCmdSetLineWidth(c, 1); break;
    default: break;
  }
  scene(c);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  report(name, t, what);
  vkDestroyPipeline(device, p, 0);
}
#define RUN(t, what) run(id, &s, &t, what, 0.5f, 0x55, 0)
#define DYN(d) s.dyn[s.ndyn++] = VK_DYNAMIC_STATE_##d

static void blends(void) {
  for (int f = 0; f < 19; f++) for (int side = 0; side < 4; side++) {
    static const char *const SIDES[] = { "srcColor", "dstColor", "srcAlpha", "dstAlpha" };
    struct state s = plain();
    s.blend = 1; s.src = s.srca = VK_BLEND_FACTOR_ONE; s.dst = s.dsta = VK_BLEND_FACTOR_ZERO;
    *(side == 0 ? &s.src : side == 1 ? &s.dst : side == 2 ? &s.srca : &s.dsta) = f;
    float k[4] = { 0.25f, 0.5f, 0.75f, 0.5f };
    memcpy(s.constants, k, 16);
    if (f >= 15) s.fs = MODULE(dual_frag); /* dualSrcBlend: a feature of its own */
    snprintf(id, sizeof id, "blend.%s.%s", SIDES[side], FACTORS[f]);
    RUN(one, 0);
  }
  for (int o = 0; o < 5; o++) for (int alpha = 0; alpha < 2; alpha++) {
    struct state s = plain();
    s.blend = 1; s.src = s.srca = VK_BLEND_FACTOR_SRC_ALPHA; s.dst = s.dsta = VK_BLEND_FACTOR_ONE_MINUS_SRC_ALPHA;
    *(alpha ? &s.opa : &s.op) = o;
    snprintf(id, sizeof id, "blendop.%s.%s", alpha ? "alpha" : "color", OPS[o]);
    RUN(one, 0);
  }
  for (uint32_t m = 0; m < 16; m++) { struct state s = plain(); s.mask = m; snprintf(id, sizeof id, "writemask.%u", m); RUN(one, 0); }
  { struct state s = plain(); s.blend = 1; s.src = VK_BLEND_FACTOR_CONSTANT_COLOR; s.dst = VK_BLEND_FACTOR_ONE_MINUS_CONSTANT_COLOR; s.srca = VK_BLEND_FACTOR_CONSTANT_ALPHA; DYN(BLEND_CONSTANTS); snprintf(id, sizeof id, "dynamic.BLEND_CONSTANTS"); RUN(one, 0); }
}
static void depths(void) {
  for (int o = 0; o < 8; o++) {
    struct state s = plain(); s.test = 1; s.write = 1; s.compare = o; snprintf(id, sizeof id, "depth.compare.%s", COMPARES[o]); RUN(one, 1);
    s.write = 0; snprintf(id, sizeof id, "depth.nowrite.%s", COMPARES[o]); RUN(one, 1);
  }
  { struct state s = plain(); s.test = 0; s.write = 1; s.compare = VK_COMPARE_OP_NEVER; snprintf(id, sizeof id, "depth.testoff"); RUN(one, 1); }
  for (int face = 0; face < 2; face++) for (int slot = 0; slot < 3; slot++) for (int o = 0; o < 8; o++) {
    static const char *const SLOTS[] = { "fail", "pass", "depthFail" };
    struct state s = plain(); s.stencil = 1; s.test = 1; s.compare = VK_COMPARE_OP_LESS;
    VkStencilOpState f = { 0, 0, 0, VK_COMPARE_OP_ALWAYS, 0xff, 0xff, 0x2a };
    if (slot == 0) { f.compareOp = VK_COMPARE_OP_NEVER; f.failOp = o; }
    if (slot == 1) f.passOp = o;
    if (slot == 2) f.depthFailOp = o, s.compare = VK_COMPARE_OP_NEVER;
    s.front = s.back = f;
    if (face) s.front = (VkStencilOpState){ 0, 0, 0, VK_COMPARE_OP_ALWAYS, 0xff, 0xff, 0 };
    else s.back = (VkStencilOpState){ 0, 0, 0, VK_COMPARE_OP_ALWAYS, 0xff, 0xff, 0 };
    snprintf(id, sizeof id, "stencil.%s.%s.%s", face ? "back" : "front", SLOTS[slot], STENCILS[o]);
    run(id, &s, &one, 2, 0.5f, 0x55, 0);
  }
  for (int o = 0; o < 8; o++) {
    struct state s = plain(); s.stencil = 1;
    s.front = s.back = (VkStencilOpState){ 0, VK_STENCIL_OP_INVERT, 0, o, 0xff, 0xff, 0x55 };
    snprintf(id, sizeof id, "stencil.compare.%s", COMPARES[o]); RUN(one, 2);
    s.front.reference = s.back.reference = 0x56; snprintf(id, sizeof id, "stencil.compare.over.%s", COMPARES[o]); RUN(one, 2);
  }
  { struct state s = plain(); s.stencil = 1; s.front = s.back = (VkStencilOpState){ 0, VK_STENCIL_OP_REPLACE, 0, VK_COMPARE_OP_EQUAL, 0x0f, 0xf0, 0x25 }; snprintf(id, sizeof id, "stencil.masks"); RUN(one, 2);
    DYN(STENCIL_COMPARE_MASK); DYN(STENCIL_WRITE_MASK); DYN(STENCIL_REFERENCE); snprintf(id, sizeof id, "dynamic.STENCIL_ALL"); RUN(one, 2); }
  { struct state s = plain(); s.stencil = 1; s.front = (VkStencilOpState){ 0, VK_STENCIL_OP_REPLACE, 0, VK_COMPARE_OP_ALWAYS, 0xff, 0x0f, 0x11 }; s.back = (VkStencilOpState){ 0, VK_STENCIL_OP_REPLACE, 0, VK_COMPARE_OP_ALWAYS, 0xff, 0xf0, 0x22 }; snprintf(id, sizeof id, "stencil.faces.differ"); RUN(one, 2); }
}
static void raster(void) {
  for (int cull = 0; cull < 4; cull++) for (int face = 0; face < 2; face++) {
    struct state s = plain(); s.cull = cull; s.face = face;
    snprintf(id, sizeof id, "cull.%d.%s", cull, face ? "CLOCKWISE" : "COUNTER_CLOCKWISE"); RUN(one, 0);
  }
  struct { const char *name; float bias, slope, clamp; } biases[] = { { "constant", 100000, 0, 0 }, { "negative", -100000, 0, 0 }, { "slope", 0, 8, 0 }, { "clamp", 1000000, 0, 0.05f }, { "negclamp", -1000000, 0, -0.05f }, { "fraction", 0.5f, 0, 0 } };
  for (int i = 0; i < 6; i++) {
    struct state s = plain(); s.test = s.write = 1; s.compare = VK_COMPARE_OP_LESS; s.bias_on = 1; s.bias = biases[i].bias; s.slope = biases[i].slope; s.bias_clamp = biases[i].clamp;
    snprintf(id, sizeof id, "bias.%s", biases[i].name); RUN(one, 1);
  }
  { struct state s = plain(); s.test = s.write = 1; s.compare = VK_COMPARE_OP_LESS; s.bias_on = 1; s.bias = 1; DYN(DEPTH_BIAS); snprintf(id, sizeof id, "dynamic.DEPTH_BIAS"); run(id, &s, &one, 1, 0.5f, 0, 1); }
  { struct state s = plain(); s.test = s.write = 1; s.compare = VK_COMPARE_OP_LESS; s.bias_on = 0; s.bias = 500000; snprintf(id, sizeof id, "bias.disabled"); RUN(one, 1); }
  { struct state s = plain(); s.test = s.write = 1; s.clamp = 0; s.viewport.minDepth = 0.25f; s.viewport.maxDepth = 0.75f; snprintf(id, sizeof id, "viewport.depthrange"); RUN(one, 1); }
  { struct state s = plain(); s.test = s.write = 1; s.viewport.minDepth = 1; s.viewport.maxDepth = 0; snprintf(id, sizeof id, "viewport.reversed"); RUN(one, 1); }
  { struct state s = plain(); s.test = s.write = 1; s.clamp = 1; s.viewport.minDepth = 0.25f; s.viewport.maxDepth = 0.75f; snprintf(id, sizeof id, "depthclamp"); RUN(one, 1); }
  { struct state s = plain(); s.viewport = (VkViewport){ 0, SIDE, SIDE, -(float)SIDE, 0, 1 }; snprintf(id, sizeof id, "viewport.negative"); RUN(one, 0); s.cull = VK_CULL_MODE_BACK_BIT; snprintf(id, sizeof id, "viewport.negative.cull"); RUN(one, 0); }
  { struct state s = plain(); s.viewport = (VkViewport){ 6, 3, 17, 23, 0, 1 }; snprintf(id, sizeof id, "viewport.part"); RUN(one, 0); }
  { struct state s = plain(); s.viewport = (VkViewport){ -10, -10, 60, 60, 0, 1 }; snprintf(id, sizeof id, "viewport.outside"); RUN(one, 0); }
  { struct state s = plain(); s.scissor = (VkRect2D){ { 5, 7 }, { 13, 11 } }; snprintf(id, sizeof id, "scissor.part"); RUN(one, 0); }
  { struct state s = plain(); s.scissor = (VkRect2D){ { 0, 0 }, { 0, 0 } }; snprintf(id, sizeof id, "scissor.empty"); RUN(one, 0); }
  { struct state s = plain(); s.scissor = (VkRect2D){ { 20, 20 }, { 2000, 2000 } }; snprintf(id, sizeof id, "scissor.past"); RUN(one, 0); }
  { struct state s = plain(); s.discard = 1; snprintf(id, sizeof id, "rasterizerdiscard"); RUN(one, 0); s.test = s.write = 1; snprintf(id, sizeof id, "rasterizerdiscard.depth"); RUN(one, 1); }
  { struct state s = plain(); s.fs = 0; s.test = s.write = 1; s.compare = VK_COMPARE_OP_LESS; snprintf(id, sizeof id, "nofragment.colorpass"); RUN(one, 1); }
}
static void samples(void) {
  { struct state s = plain(); s.samples = 4; snprintf(id, sizeof id, "samples.4"); RUN(four, 0); }
  { struct state s = plain(); s.samples = 4; s.sample_mask = 0x5; snprintf(id, sizeof id, "samplemask.5"); RUN(four, 0); }
  { struct state s = plain(); s.samples = 4; s.sample_mask = 0; snprintf(id, sizeof id, "samplemask.0"); RUN(four, 0); }
  { struct state s = plain(); s.samples = 4; s.coverage = 1; snprintf(id, sizeof id, "alphatocoverage"); RUN(four, 0); }
  { struct state s = plain(); s.ncolor = 4; s.fs = MODULE(mrt_frag); snprintf(id, sizeof id, "mrt.4"); RUN(many, 0); }
  { struct state s = plain(); s.ncolor = 4; s.fs = MODULE(mrt_frag); s.blend = 1; s.src = s.srca = VK_BLEND_FACTOR_SRC_ALPHA; s.dst = s.dsta = VK_BLEND_FACTOR_ONE; snprintf(id, sizeof id, "mrt.4.blend"); RUN(many, 0); }
  { struct state s = plain(); s.fs = MODULE(depth_frag); s.test = s.write = 1; s.compare = VK_COMPARE_OP_LESS; snprintf(id, sizeof id, "fragdepth.discard"); RUN(one, 1); }
}
static void topologies(void) {
  static const uint16_t i16[] = { 0, 1, 2, 3, 4, 5, 0xffff, 8, 9, 10, 11, 0xffff, 12, 13, 14, 15 };
  static const uint32_t i32[] = { 0, 1, 2, 3, 4, 5, ~0u, 8, 9, 10, 11, ~0u, 12, 13, 14, 15 };
  struct buffer b16 = vkt_buffer(sizeof i16, VK_BUFFER_USAGE_INDEX_BUFFER_BIT, HOST, i16), b32 = vkt_buffer(sizeof i32, VK_BUFFER_USAGE_INDEX_BUFFER_BIT, HOST, i32);
  for (int t = 0; t < 6; t++) for (int mode = 0; mode < 5; mode++) {
    static const char *const MODES[] = { "plain", "indexed16", "indexed32", "restart16", "restart32" };
    int restart = mode >= 3;
    if (restart && t != VK_PRIMITIVE_TOPOLOGY_LINE_STRIP && t != VK_PRIMITIVE_TOPOLOGY_TRIANGLE_STRIP && t != VK_PRIMITIVE_TOPOLOGY_TRIANGLE_FAN) continue;
    snprintf(id, sizeof id, "topology.%s.%s", TOPOLOGIES[t], MODES[mode]);
    if (!started(id)) continue;
    struct state s = plain(); s.topology = t; s.restart = restart; s.vs = t == 0 ? MODULE(points_vert) : MODULE(strip_vert); /* a point list must write PointSize */
    VkPipeline p = pipe_make(&one, &s);
    if (!p) { printf("case %s refused\n", id); continue; }
    VkCommandBuffer c = vkt_begin();
    begin_pass(c, &one, 1, 0);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
    struct push push = { .color = { 1, 0.5f, 0, 1 } };
    vkCmdPushConstants(c, layout, VK_SHADER_STAGE_VERTEX_BIT | VK_SHADER_STAGE_FRAGMENT_BIT, 0, sizeof push, &push);
    int wide = mode == 2 || mode == 4;
    if (mode == 0) vkCmdDraw(c, 16, 1, 0, 0);
    else {
      vkCmdBindIndexBuffer(c, wide ? b32.b : b16.b, 0, wide ? VK_INDEX_TYPE_UINT32 : VK_INDEX_TYPE_UINT16);
      if (restart) vkCmdDrawIndexed(c, 16, 1, 0, 0, 0);
      else vkCmdDrawIndexed(c, 6, 1, 0, 0, 0), vkCmdDrawIndexed(c, 4, 1, 7, 0, 0), vkCmdDrawIndexed(c, 4, 1, 12, 0, 0);
    }
    vkCmdEndRenderPass(c);
    vkt_run(c);
    report(id, &one, 0);
    vkDestroyPipeline(device, p, 0);
  }
}
static void habits(void) {
  /* A cache, a derivative, and a pipeline destroyed while its commands wait. */
  VkPipelineCacheCreateInfo cc = { .sType = VK_STRUCTURE_TYPE_PIPELINE_CACHE_CREATE_INFO };
  VkPipelineCache cache, other;
  CHECK(vkCreatePipelineCache(device, &cc, 0, &cache));
  struct state s = plain(); s.cache = cache; s.flags = VK_PIPELINE_CREATE_ALLOW_DERIVATIVES_BIT;
  VkPipeline base = pipe_make(&one, &s);
  size_t size = 0;
  CHECK(vkGetPipelineCacheData(device, cache, &size, 0));
  void *data = malloc(size + 1);
  CHECK(vkGetPipelineCacheData(device, cache, &size, data));
  cc.initialDataSize = size; cc.pInitialData = data;
  CHECK(vkCreatePipelineCache(device, &cc, 0, &other));
  CHECK(vkMergePipelineCaches(device, cache, 1, &other));
  s.cache = other; s.base = base; s.flags = VK_PIPELINE_CREATE_DERIVATIVE_BIT;
  snprintf(id, sizeof id, "cache.derivative"); RUN(one, 0);
  if (started("earlydestroy")) {
    struct state e = plain();
    VkPipeline p = pipe_make(&one, &e);
    VkCommandBuffer c = vkt_begin();
    begin_pass(c, &one, 1, 0);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
    scene(c);
    vkCmdEndRenderPass(c);
    vkt_run(c);
    vkDestroyPipeline(device, p, 0);
    report("earlydestroy", &one, 0);
  }
}

int main(int argc, char **argv) {
  if (argc > 1) only = argv[1];
  base_setup();
  one = target_make(1, 1);
  four = target_make(1, 4);
  many = target_make(4, 1);
  blends();
  depths();
  raster();
  samples();
  topologies();
  habits();
  printf("end\n");
  return 0;
}
