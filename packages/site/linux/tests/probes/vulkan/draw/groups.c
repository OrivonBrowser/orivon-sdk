// Subgroup operations: what groups.comp answers, worked out again here from who was in which subgroup, since cards have
// subgroups of different sizes. One line an operation, `right` where every invocation has the answer the specification gives.
#include "lib.h"
#include <math.h>

static const char *names[] = { "size", "id", "broadcastFirst", "value", "add", "mul", "min", "max", "and", "or", "xor", "minFloat", "maxFloat",
  "inclusiveAdd", "inclusiveMul", "inclusiveMin", "inclusiveMax", "inclusiveAnd", "inclusiveOr", "inclusiveXor", "inclusiveMinFloat", "inclusiveMaxFloat",
  "exclusiveAdd", "exclusiveMul", "exclusiveMin", "exclusiveMax", "exclusiveAnd", "exclusiveOr", "exclusiveXor", "exclusiveMinFloat", "exclusiveMaxFloat",
  "exclusiveMin3.x", "exclusiveMin3.y", "exclusiveMin3.z", "all", "any", "allEqual", "allEqual.same", "allEqual.vec", "allEqual.bool", "elect",
  "ballot", "ballot.rest", "inverseBallot", "ballotBitExtract", "ballotBitCount", "ballotInclusiveBitCount", "ballotExclusiveBitCount", "ballotFindLSB", "ballotFindMSB",
  "broadcast", "broadcastFirst.bool", "shuffle", "shuffleXor", "shuffleUp", "shuffleDown", "logicalAnd", "logicalOr", "logicalXor", "inclusiveLogicalXor", "exclusiveLogicalOr",
  "eqMask", "geMask", "gtMask", "leMask", "ltMask", "quadBroadcast", "quadSwapHorizontal", "quadSwapVertical", "quadSwapDiagonal", "barrier", "builtins" };
#define WORDS 80
static uint32_t value(uint32_t me) { return (me * 2654435761u) >> 3; }
static uint32_t bits(float f) { uint32_t u; memcpy(&u, &f, 4); return u; }

/* A reduction over the members before `end`: which 0 add, 1 mul, 2 min, 3 max, 4 and, 5 or, 6 xor, 7 min and 8 max of floats. */
static uint32_t reduce(int which, const int *who, uint32_t end) {
  uint32_t r = which == 1 ? 1 : which == 2 ? 0x7fffffff : which == 3 ? 0x80000000u : which == 4 ? ~0u : 0;
  float f = which == 7 ? INFINITY : -INFINITY;
  for (uint32_t k = 0; k < end; k++) {
    if (who[k] < 0) continue;
    uint32_t u = value((uint32_t)who[k]); int32_t i = (int32_t)u - 0x10000000; float x = (float)i * 0.25f;
    switch (which) {
      case 0: r += u; break; case 1: r *= u | 1; break;
      case 2: if (i < (int32_t)r) r = (uint32_t)i; break; case 3: if (i > (int32_t)r) r = (uint32_t)i; break;
      case 4: r &= u; break; case 5: r |= u; break; case 6: r ^= u; break;
      case 7: f = fminf(f, x); break; default: f = fmaxf(f, x);
    }
  }
  return which < 7 ? r : bits(f);
}
static uint32_t low(uint32_t n) { return n >= 32 ? ~0u : (1u << n) - 1; }

int main(int argc, char **argv) {
  only = argc > 1 ? argv[1] : 0;
  base_setup();
  VkPhysicalDeviceSubgroupProperties sp = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_SUBGROUP_PROPERTIES };
  VkPhysicalDeviceProperties2 p2 = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_PROPERTIES_2, .pNext = &sp };
  vkGetPhysicalDeviceProperties2(gpu, &p2);
  fprintf(stderr, "subgroups of %u, stages %x, operations %x\n", sp.subgroupSize, sp.supportedStages, sp.supportedOperations);
  printf("case groups.offered %d\n", (sp.supportedStages & VK_SHADER_STAGE_COMPUTE_BIT) && (sp.supportedOperations & 0xbf) == 0xbf);
  VkDescriptorSetLayoutBinding b = { 0, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, VK_SHADER_STAGE_COMPUTE_BIT, 0 };
  VkDescriptorSetLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = 1, .pBindings = &b };
  VkDescriptorSetLayout sl; CHECK(vkCreateDescriptorSetLayout(device, &lc, 0, &sl));
  VkPushConstantRange range = { VK_SHADER_STAGE_COMPUTE_BIT, 0, 4 };
  VkPipelineLayoutCreateInfo pl = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = 1, .pSetLayouts = &sl, .pushConstantRangeCount = 1, .pPushConstantRanges = &range };
  VkPipelineLayout l; CHECK(vkCreatePipelineLayout(device, &pl, 0, &l));
  VkComputePipelineCreateInfo cp = { .sType = VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO, .layout = l,
    .stage = { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_COMPUTE_BIT, .module = MODULE(groups_comp), .pName = "main" } };
  VkPipeline pipeline; CHECK(vkCreateComputePipelines(device, 0, 1, &cp, 0, &pipeline));
  VkDescriptorPoolSize size = { VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1 };
  VkDescriptorPoolCreateInfo pc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 1, .poolSizeCount = 1, .pPoolSizes = &size };
  VkDescriptorPool dp; CHECK(vkCreateDescriptorPool(device, &pc, 0, &dp));
  VkDescriptorSetAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = dp, .descriptorSetCount = 1, .pSetLayouts = &sl };
  VkDescriptorSet set; CHECK(vkAllocateDescriptorSets(device, &ai, &set));
  struct buffer out = vkt_buffer((64 * WORDS + 64) * 4, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, HOST, 0);
  VkDescriptorBufferInfo bi = { out.b, 0, VK_WHOLE_SIZE };
  VkWriteDescriptorSet w = { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = set, .descriptorCount = 1, .descriptorType = VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, .pBufferInfo = &bi };
  vkUpdateDescriptorSets(device, 1, &w, 0, 0);

  for (uint32_t some = 0; some < 2; some++) {
    memset(out.map, 0xee, (64 * WORDS + 64) * 4);
    VkCommandBuffer c = vkt_begin();
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_COMPUTE, pipeline);
    vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_COMPUTE, l, 0, 1, &set, 0, 0);
    vkCmdPushConstants(c, l, VK_SHADER_STAGE_COMPUTE_BIT, 0, 4, &some);
    vkCmdDispatch(c, 1, 1, 1);
    vkt_run(c);
    const uint32_t *o = out.map;
    int wrong[COUNT(names)]; uint32_t got[COUNT(names)], want[COUNT(names)];
    for (uint32_t k = 0; k < COUNT(names); k++) wrong[k] = 0;
    for (uint32_t me = 0; me < 64; me++) {
      const uint32_t *r = o + me * WORDS;
      if (some && me % 3 == 1) continue;
      uint32_t id = r[1], n = r[0], ballot = 0, first = ~0u;
      int who[128]; for (int k = 0; k < 128; k++) who[k] = -1;
      for (uint32_t k = 0; k < 64; k++) if (o[k * WORDS] != 0xffffffffu && o[k * WORDS + 2] == r[2]) who[o[k * WORDS + 1] & 127] = (int)k;
      int same = 1, odds = 1, any = 0;
      for (uint32_t k = 0; k < 128; k++) if (who[k] >= 0) {
        if (first == ~0u) first = k;
        uint32_t v = value((uint32_t)who[k]);
        if (v & 1) { if (k < 32) ballot |= 1u << k; any = 1; } else odds = 0;
        if (v != value((uint32_t)who[first])) same = 0;
      }
      uint32_t e[COUNT(names)], v = value(me), at = 0; char known[COUNT(names)]; memset(known, 1, sizeof known);
#define WANT(x) e[at++] = (x)
#define PERHAPS(whose, x) do { uint32_t k_ = (whose); if (k_ > 127 || who[k_] < 0) { known[at] = 0; e[at++] = 0; } else { uint32_t t = value((uint32_t)who[k_]); (void)t; e[at++] = (x); } } while (0)
      WANT(n); WANT(id); WANT((uint32_t)who[first]); WANT(v);
      for (int k = 0; k < 9; k++) WANT(reduce(k, who, 128));
      for (int k = 0; k < 9; k++) WANT(reduce(k, who, id + 1));
      for (int k = 0; k < 9; k++) WANT(reduce(k, who, id));
      uint32_t m[3] = { ~0u, ~0u, ~0u };
      for (uint32_t k = 0; k < id; k++) if (who[k] >= 0) { uint32_t t = value((uint32_t)who[k]), each[3] = { t, t ^ 0xffff, t >> 4 }; for (int j = 0; j < 3; j++) if (each[j] < m[j]) m[j] = each[j]; }
      WANT(m[0]); WANT(m[1]); WANT(m[2]);
      WANT((uint32_t)odds); WANT((uint32_t)any); WANT((uint32_t)same); WANT(1); WANT(1); WANT((uint32_t)(odds || !any)); WANT(id == first);
      WANT(ballot); if (n > 32) known[at - 1] = 0;
      WANT(0); if (n > 32) known[at - 1] = 0;
      WANT(v & 1); WANT((ballot >> 1) & 1);
      int narrow = n <= 32; uint32_t from = at;
      WANT((uint32_t)__builtin_popcount(ballot)); WANT((uint32_t)__builtin_popcount(ballot & low(id + 1))); WANT((uint32_t)__builtin_popcount(ballot & low(id)));
      WANT(ballot ? (uint32_t)__builtin_ctz(ballot) : 0); if (!ballot) known[at - 1] = 0;
      WANT(ballot ? 31 - (uint32_t)__builtin_clz(ballot) : 0); if (!ballot) known[at - 1] = 0;
      if (!narrow) memset(known + from, 0, 5);
      PERHAPS(2, t); WANT(value((uint32_t)who[first]) & 1); PERHAPS(id ^ 1, t); PERHAPS(id ^ 2, t); PERHAPS(id - 1, t); PERHAPS(id + 1, t);
      WANT((uint32_t)odds); WANT((uint32_t)any); WANT(reduce(6, who, 128) & 1); WANT(reduce(6, who, id + 1) & 1); WANT(reduce(5, who, id) & 1);
      from = at;
      WANT(id < 32 ? 1u << id : 0); WANT(low(n) & ~low(id)); WANT(low(n) & ~low(id + 1)); WANT(low(id + 1)); WANT(low(id));
      uint32_t q = id & ~3u; from = at;
      PERHAPS(q + 3, t); PERHAPS(id ^ 1, t); PERHAPS(id ^ 2, t); PERHAPS(id ^ 3, t);
      if (some) memset(known + from, 0, 4);
      WANT(value((uint32_t)who[first])); WANT(7);
      for (uint32_t k = 0; k < COUNT(names); k++) if (known[k] && e[k] != r[k]) { if (!wrong[k]++) { got[k] = r[k]; want[k] = e[k]; } }
    }
    for (uint32_t k = 0; k < COUNT(names); k++) {
      if (wrong[k]) printf("case groups.%s.%s %d wrong, the first %x for %x\n", some ? "some" : "all", names[k], wrong[k], got[k], want[k]);
      else printf("case groups.%s.%s right\n", some ? "some" : "all", names[k]);
    }
  }
  printf("done\n");
  return 0;
}
