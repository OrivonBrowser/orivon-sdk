/* One storage buffer read through one binding or stage and written through another, in one draw and across the draws of
 * one pass. WebGPU counts a whole pass as one use of a buffer; Vulkan counts bytes. */
#include "lib.h"

static VkDescriptorSet set;
static struct buffer data;
static struct target t;
static VkPipeline with(VkShaderModule vs, VkShaderModule fs) {
  struct state s = plain();
  s.vs = vs, s.fs = fs;
  return pipe_make(&t, &s);
}

/* Draws the pipelines one after another in one pass, then says the picture and the words written. */
static void run(const char *id, uint32_t n, const VkPipeline *p) {
  if (!started(id)) return;
  uint32_t *word = data.map;
  memset(word, 0, 4096);
  word[0] = 10, word[1] = 20, word[2] = 30;
  for (uint32_t i = 0; i < n; i++) if (!p[i]) { printf("case %s no-pipeline\n", id); return; }
  VkCommandBuffer c = vkt_begin();
  begin_pass(c, &t, 1, 0);
  for (uint32_t i = 0; i < n; i++) {
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p[i]);
    vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_GRAPHICS, layout, 0, 1, &set, 0, 0);
    quad(c, -1, -1, 1, 1, 0, 0, 1, 0, 0, 1);
  }
  vkCmdEndRenderPass(c);
  vkt_run(c);
  printf("case %s wrote %u %u ", id, word[64], word[64 + SIDE - 1]);
  grid_of(t.color[0], VK_IMAGE_ASPECT_COLOR_BIT, 4);
  printf("\n");
  fflush(stdout);
}

/* A query begun before the pass and ended after it counts what the pass drew. */
static void around(VkPipeline p) {
  if (!started("query.around-pass")) return;
  VkQueryPoolCreateInfo qi = { .sType = VK_STRUCTURE_TYPE_QUERY_POOL_CREATE_INFO, .queryType = VK_QUERY_TYPE_OCCLUSION, .queryCount = 1 };
  VkQueryPool q;
  CHECK(vkCreateQueryPool(device, &qi, 0, &q));
  VkCommandBuffer c = vkt_begin();
  vkCmdResetQueryPool(c, q, 0, 1);
  vkCmdBeginQuery(c, q, 0, 0);
  begin_pass(c, &t, 1, 0);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
  vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_GRAPHICS, layout, 0, 1, &set, 0, 0);
  quad(c, -1, -1, 1, 1, 0, 0, 1, 0, 0, 1);
  vkCmdEndRenderPass(c);
  vkCmdEndQuery(c, q, 0);
  vkt_run(c);
  uint32_t got = 0;
  VkResult r = vkGetQueryPoolResults(device, q, 0, 1, sizeof got, &got, 4, VK_QUERY_RESULT_WAIT_BIT);
  printf("case query.around-pass result %d passed %d\n", r, got != 0);
  vkDestroyQueryPool(device, q, 0);
}

int main(int argc, char **argv) {
  only = argc > 1 ? argv[1] : 0;
  base_setup();
  data = vkt_buffer(4096, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, HOST, 0);
  VkDescriptorSetLayoutBinding b[2] = { { 0, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, VK_SHADER_STAGE_VERTEX_BIT | VK_SHADER_STAGE_FRAGMENT_BIT, 0 },
    { 1, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, VK_SHADER_STAGE_FRAGMENT_BIT, 0 } };
  VkDescriptorSetLayoutCreateInfo li = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = 2, .pBindings = b };
  VkDescriptorSetLayout sl;
  CHECK(vkCreateDescriptorSetLayout(device, &li, 0, &sl));
  VkPushConstantRange range = { VK_SHADER_STAGE_VERTEX_BIT | VK_SHADER_STAGE_FRAGMENT_BIT, 0, sizeof(struct push) };
  VkPipelineLayoutCreateInfo pl = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = 1, .pSetLayouts = &sl, .pushConstantRangeCount = 1, .pPushConstantRanges = &range };
  CHECK(vkCreatePipelineLayout(device, &pl, 0, &layout));
  VkDescriptorPoolSize ps = { VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 2 };
  VkDescriptorPoolCreateInfo di = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 1, .poolSizeCount = 1, .pPoolSizes = &ps };
  VkDescriptorPool pool;
  CHECK(vkCreateDescriptorPool(device, &di, 0, &pool));
  VkDescriptorSetAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = pool, .descriptorSetCount = 1, .pSetLayouts = &sl };
  CHECK(vkAllocateDescriptorSets(device, &ai, &set));
  VkDescriptorBufferInfo whole = { data.b, 0, VK_WHOLE_SIZE };
  for (uint32_t i = 0; i < 2; i++) {
    VkWriteDescriptorSet w = { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = set, .dstBinding = i, .descriptorCount = 1, .descriptorType = VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, .pBufferInfo = &whole };
    vkUpdateDescriptorSets(device, 1, &w, 0, 0);
  }
  t = target_make(1, 1);
  VkShaderModule q = MODULE(q_vert), v = MODULE(tu_v_vert);
  VkPipeline reads = with(q, MODULE(tu_r_frag)), loose = with(q, MODULE(tu_n_frag)), writes = with(q, MODULE(tu_w_frag)), both = with(q, MODULE(tu_rw_frag));
  VkPipeline vertex = with(v, MODULE(q_frag)), vertex_loose = with(v, MODULE(tu_n_frag)), vertex_writes = with(v, MODULE(tu_w_frag));
  run("twouse.pass.read-then-loose", 2, (VkPipeline[]){ vertex, loose });
  run("twouse.draw.vertex-reads-loose-reads", 1, &vertex_loose);
  run("twouse.draw.one-reads-one-writes", 1, &both);
  run("twouse.draw.vertex-reads-fragment-writes", 1, &vertex_writes);
  run("twouse.pass.read-then-write", 2, (VkPipeline[]){ reads, writes });
  run("twouse.pass.write-then-read", 2, (VkPipeline[]){ writes, reads });
  run("twouse.after", 1, &reads);
  around(reads);
  printf("end\n");
  return 0;
}
